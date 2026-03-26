'use client';

import { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '@/stores/app-store';
import { useTelemetryStore } from '@/stores/telemetry-store';
import { maritimeDemoFollowRef } from '@/lib/demo/maritime-follow-ref';
import { getSatrecs, getSatelliteCount, getSatelliteName } from '@/lib/satellites/satellite-store';
import { propagateCartesian } from '@/lib/satellites/propagator';
import {
  createDemoFleet,
  advanceDemoFleet,
  shipSurfacePosition,
  isShipInArvakerFootprint,
  formatLatLonDeg,
  estimateSogAndCourseDeg,
  type DemoShip,
} from '@/lib/demo/ais-ships';
import { ARVAKER_SWATH_GLOBE_UNITS } from '@/lib/config';
import { getSimulationNowMs, getSimulationScale } from '@/lib/sim-time';

const SWATH_WIDTH = ARVAKER_SWATH_GLOBE_UNITS;
const MAX_ARVAKER_SATS = 10;
const FLEET_SIZE = 520;
const SHIP_SCALE = 0.0045;
const AIS_COLOR = new THREE.Color('#33ddaa');
const DARK_DETECTED_COLOR = new THREE.Color('#7f1d1d');
const DARK_TRACK_COLOR = new THREE.Color('#dc2626');
const TRAIL_SAMPLE_MS = 1000;
const TRAIL_MAX = 3000;
const LINE_ALT = 1.0055;
const PICK_DISTANCE_PX = 14;

type Sample = { t: number; x: number; y: number; z: number; lat: number; lon: number };

interface TrailState {
  samples: Sample[];
  vectorLogged: boolean;
  lastSampleMs: number;
  exitConeMs: number | null;
}

function greatCircleDistanceNm(lat0: number, lon0: number, lat1: number, lon1: number): number {
  const dLat = lat1 - lat0;
  const dLon = lon1 - lon0;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat0) * Math.cos(lat1) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  const earthRadiusNm = 3440.065;
  return earthRadiusNm * c;
}

function trailDistanceNm(samples: Sample[]): number {
  if (samples.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < samples.length; i++) {
    total += greatCircleDistanceNm(
      samples[i - 1].lat,
      samples[i - 1].lon,
      samples[i].lat,
      samples[i].lon
    );
  }
  return total;
}

/** Tooltip copy: whole minutes and hours (not decimal hours). */
function formatTrackDurationMs(ms: number): string {
  if (ms <= 0) return '0 min';
  const totalMin = Math.floor(ms / 60_000);
  if (totalMin < 1) return '< 1 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

function elevateOnGlobe(p: { x: number; y: number; z: number }, k: number) {
  const l = Math.hypot(p.x, p.y, p.z);
  if (l < 1e-8) return { x: p.x, y: p.y, z: p.z };
  return { x: (p.x / l) * k, y: (p.y / l) * k, z: (p.z / l) * k };
}

function upsertTrackLine(
  id: string,
  samples: Sample[],
  lineById: Map<string, THREE.Line>,
  root: THREE.Group,
  material: THREE.LineBasicMaterial
) {
  if (samples.length < 2) {
    const existing = lineById.get(id);
    if (existing) {
      root.remove(existing);
      existing.geometry.dispose();
      lineById.delete(id);
    }
    return;
  }

  const positions = new Float32Array(samples.length * 3);
  for (let i = 0; i < samples.length; i++) {
    const e = elevateOnGlobe(samples[i], LINE_ALT);
    positions[i * 3] = e.x;
    positions[i * 3 + 1] = e.y;
    positions[i * 3 + 2] = e.z;
  }

  let line = lineById.get(id);
  if (!line) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    line = new THREE.Line(geo, material);
    line.frustumCulled = false;
    lineById.set(id, line);
    root.add(line);
    return;
  }

  const geo = line.geometry;
  const attr = geo.getAttribute('position') as THREE.BufferAttribute;
  if (!attr || attr.array.length !== positions.length) {
    geo.dispose();
    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    line.geometry = nextGeo;
  } else {
    (attr.array as Float32Array).set(positions);
    attr.needsUpdate = true;
  }
  geo.setDrawRange(0, samples.length);
}

export default function DemoMaritimeLayer() {
  const followMaritimeDetections = useAppStore((s) => s.followMaritimeDetections);
  const hideAisVessels = useAppStore((s) => s.hideAisVessels);
  const { camera, gl } = useThree();
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const linesGroupRef = useRef<THREE.Group>(null);
  const shipsRef = useRef<DemoShip[] | null>(null);
  const inConeRef = useRef<Set<string>>(new Set());
  const trailsRef = useRef(new Map<string, TrailState>());
  const lineByIdRef = useRef(new Map<string, THREE.Line>());
  const darkDetectedRef = useRef<Set<string>>(new Set());
  const matrixRef = useRef(new THREE.Matrix4());
  const lastRealTickRef = useRef(0);
  const quatRef = useRef(new THREE.Quaternion());
  const scaleRef = useRef(new THREE.Vector3(1, 1, 1));
  const posRef = useRef(new THREE.Vector3());

  const mouseX = useRef(0);
  const mouseY = useRef(0);
  const needsPick = useRef(false);
  const lastPickMs = useRef(0);
  const projectedRef = useRef(new THREE.Vector3());
  const pickRectRef = useRef<DOMRect | null>(null);

  const geometry = useMemo(() => new THREE.SphereGeometry(SHIP_SCALE, 8, 8), []);
  const shipMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        toneMapped: false,
      }),
    []
  );
  const trackMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: DARK_TRACK_COLOR,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  if (!shipsRef.current) {
    shipsRef.current = createDemoFleet(FLEET_SIZE);
  }

  const darkShipIds = useMemo(() => {
    const ships = shipsRef.current ?? [];
    const set = new Set<string>();
    for (let i = 0; i < ships.length; i++) {
      if (i % 5 === 0) set.add(ships[i].id);
    }
    return set;
  }, []);

  useEffect(() => {
    const canvas = gl.domElement;
    const onMove = (e: MouseEvent) => {
      const now = performance.now();
      if (now - lastPickMs.current < 90) return;
      lastPickMs.current = now;
      mouseX.current = e.clientX;
      mouseY.current = e.clientY;
      pickRectRef.current = canvas.getBoundingClientRect();
      needsPick.current = true;
    };
    const onLeave = () => {
      needsPick.current = false;
      window.dispatchEvent(new CustomEvent('vessel-tooltip', { detail: null }));
    };
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseleave', onLeave);
    return () => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mouseleave', onLeave);
    };
  }, [gl]);

  useFrame((state) => {
    const mesh = meshRef.current;
    const linesRoot = linesGroupRef.current;
    const ships = shipsRef.current;
    if (!mesh || !ships || !linesRoot) return;

    const nowMs = getSimulationNowMs();
    const realNowSec = state.clock.elapsedTime;
    const dtReal = lastRealTickRef.current === 0 ? 0 : Math.min(0.1, realNowSec - lastRealTickRef.current);
    lastRealTickRef.current = realNowSec;
    const dt = dtReal * getSimulationScale();
    if (dt > 0) advanceDemoFleet(ships, dt);

    const count = getSatelliteCount();
    const satrecs = getSatrecs();
    const numSats = Math.min(count, MAX_ARVAKER_SATS, satrecs.length);
    const date = new Date(nowMs);

    const satPositions: { x: number; y: number; z: number; satIdx: number }[] = [];
    for (let s = 0; s < numSats; s++) {
      const p = propagateCartesian(satrecs[s], date);
      if (p && !(p.x === 0 && p.y === 0 && p.z === 0)) satPositions.push({ x: p.x, y: p.y, z: p.z, satIdx: s });
    }

    const inConeNow = new Set<string>();
    const prevInCone = inConeRef.current;
    let fx = 0,
      fy = 0,
      fz = 0;
    let nFollow = 0;

    const trails = trailsRef.current;
    const lineById = lineByIdRef.current;
    const detectedDark = darkDetectedRef.current;

    for (let i = 0; i < ships.length; i++) {
      const ship = ships[i];
      const pos = shipSurfacePosition(ship);
      const isDark = darkShipIds.has(ship.id);
      let underCone = false;
      let detectingSatIdx: number | null = null;
      for (const sp of satPositions) {
        if (isShipInArvakerFootprint(sp, pos, SWATH_WIDTH)) {
          underCone = true;
          detectingSatIdx = sp.satIdx;
          break;
        }
      }

      if (underCone) {
        inConeNow.add(ship.id);

        if (!prevInCone.has(ship.id) && isDark) {
          detectedDark.add(ship.id);
          const satLabel =
            detectingSatIdx !== null ? getSatelliteName(detectingSatIdx) : 'unknown spacecraft';
          useTelemetryStore.getState().addEvent({
            timestamp: nowMs,
            message: `ARVAKER: Dark vessel detected (${satLabel}) at ${formatLatLonDeg(ship.latRad, ship.lonRad)} — no AIS correlation`,
            type: 'warning',
          });
        }

        if (isDark) {
          let tr = trails.get(ship.id);
          if (!tr) {
            tr = {
              samples: [],
              vectorLogged: false,
              lastSampleMs: 0,
              exitConeMs: null,
            };
            trails.set(ship.id, tr);
          }
          tr.exitConeMs = null;

          if (nowMs - tr.lastSampleMs >= TRAIL_SAMPLE_MS || tr.samples.length === 0) {
            tr.lastSampleMs = nowMs;
            tr.samples.push({
              t: nowMs,
              x: pos.x,
              y: pos.y,
              z: pos.z,
              lat: ship.latRad,
              lon: ship.lonRad,
            });
            if (tr.samples.length > TRAIL_MAX) tr.samples.splice(0, tr.samples.length - TRAIL_MAX);
          }

          if (!tr.vectorLogged && tr.samples.length >= 2) {
            const a = tr.samples[0];
            const b = tr.samples[tr.samples.length - 1];
            const est = estimateSogAndCourseDeg(a.lat, a.lon, a.t, b.lat, b.lon, b.t);
            if (est && b.t - a.t >= 2000) {
              tr.vectorLogged = true;
              const trackSatLabel =
                detectingSatIdx !== null ? getSatelliteName(detectingSatIdx) : 'unknown spacecraft';
              useTelemetryStore.getState().addEvent({
                timestamp: nowMs,
                message: `ARVAKER: Dark track from radar centroid (${trackSatLabel}) — ~${est.sogKn.toFixed(0)} kn, course ${est.courseDeg.toFixed(0)}°`,
                type: 'info',
              });
            }
          }
        }

        if (isDark && detectedDark.has(ship.id)) {
          fx += pos.x;
          fy += pos.y;
          fz += pos.z;
          nFollow++;
        }
      } else {
        const tr = trails.get(ship.id);
        if (tr && tr.samples.length > 0 && tr.exitConeMs === null) {
          tr.exitConeMs = nowMs;
        }
      }

      const visible = isDark ? detectedDark.has(ship.id) : !hideAisVessels;
      const c = isDark ? DARK_DETECTED_COLOR : AIS_COLOR;
      mesh.setColorAt(i, c);
      if (visible) {
        scaleRef.current.set(1, 1, 1);
      } else {
        scaleRef.current.set(0, 0, 0);
      }
      posRef.current.set(pos.x, pos.y, pos.z);
      matrixRef.current.compose(posRef.current, quatRef.current, scaleRef.current);
      mesh.setMatrixAt(i, matrixRef.current);
    }

    for (const [id, tr] of trails.entries()) {
      const keep = darkShipIds.has(id) && detectedDark.has(id);
      if (keep && tr.samples.length >= 2) {
        upsertTrackLine(id, tr.samples, lineById, linesRoot, trackMaterial);
      } else {
        upsertTrackLine(id, [], lineById, linesRoot, trackMaterial);
      }
    }

    inConeRef.current = inConeNow;

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    maritimeDemoFollowRef.current =
      followMaritimeDetections && nFollow > 0
        ? { x: fx / nFollow, y: fy / nFollow, z: fz / nFollow }
        : null;

    if (needsPick.current) {
      needsPick.current = false;
      const rect = pickRectRef.current ?? gl.domElement.getBoundingClientRect();
      const mx = mouseX.current - rect.left;
      const my = mouseY.current - rect.top;
      let bestIdx = -1;
      let bestDistSq = PICK_DISTANCE_PX * PICK_DISTANCE_PX;

      for (let i = 0; i < ships.length; i++) {
        const ship = ships[i];
        const isDark = darkShipIds.has(ship.id);
        const visible = isDark ? detectedDark.has(ship.id) : !hideAisVessels;
        if (!visible) continue;

        const pos = shipSurfacePosition(ship);
        projectedRef.current.set(pos.x, pos.y, pos.z).project(camera);
        if (projectedRef.current.z > 1) continue;

        const sx = ((projectedRef.current.x + 1) / 2) * rect.width;
        const sy = ((-projectedRef.current.y + 1) / 2) * rect.height;
        const dx = sx - mx;
        const dy = sy - my;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        const ship = ships[bestIdx];
        const isDark = darkShipIds.has(ship.id);
        const tr = trails.get(ship.id);
        const first = tr?.samples[0] ?? null;
        const last = tr?.samples[tr.samples.length - 1] ?? null;
        const trackMs = first && last ? Math.max(0, last.t - first.t) : 0;
        const est =
          first && last
            ? estimateSogAndCourseDeg(first.lat, first.lon, first.t, last.lat, last.lon, last.t)
            : null;
        const pos = shipSurfacePosition(ship);
        projectedRef.current.set(pos.x, pos.y, pos.z).project(camera);
        window.dispatchEvent(
          new CustomEvent('vessel-tooltip', {
            detail: {
              type: isDark ? 'dark' : 'ais',
              name: ship.name,
              mmsi: ship.mmsi,
              position: formatLatLonDeg(ship.latRad, ship.lonRad),
              speedKn: est ? est.sogKn.toFixed(1) : ship.speedKnots.toFixed(1),
              courseDeg: est ? est.courseDeg.toFixed(0) : ((ship.hdgRad * 180) / Math.PI).toFixed(0),
              trackNm: trailDistanceNm(tr?.samples ?? []).toFixed(1),
              trackDuration: formatTrackDurationMs(trackMs),
              x: ((projectedRef.current.x + 1) / 2) * rect.width + rect.left,
              y: ((-projectedRef.current.y + 1) / 2) * rect.height + rect.top,
            },
          })
        );
      } else {
        window.dispatchEvent(new CustomEvent('vessel-tooltip', { detail: null }));
      }
    }
  });

  return (
    <group>
      <group ref={linesGroupRef} />
      <instancedMesh
        ref={meshRef}
        args={[geometry, shipMaterial, FLEET_SIZE]}
        frustumCulled={false}
      />
    </group>
  );
}
