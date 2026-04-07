'use client';

import { useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '@/stores/app-store';
import { useTelemetryStore } from '@/stores/telemetry-store';
import {
  getPositionsArray,
  getSatelliteCount,
  getSatelliteName,
  setConnectedGroundStation,
  setActiveReceivingGateways,
} from '@/lib/satellites/satellite-store';
import { collectActiveReceivingGatewayNames } from '@/lib/satellites/operational-gateways';
import { geodeticToCartesian } from '@/lib/utils/coordinates';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { computeAzElFromGroundStation } from '@/lib/utils/dish-frame';
import { computeFeederRTTWithTrollGeoRelay } from '@/lib/utils/geometric-latency';
import {
  MIN_GS_ELEVATION_DEG,
  MIN_OPERATIONAL_ALT_KM,
  MAX_OPERATIONAL_ALT_KM,
  EARTH_RADIUS_KM,
  THOR7_RELAY_TELEPORT_NAME,
} from '@/lib/config';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const MIN_SIN_EL = Math.sin(degToRad(MIN_GS_ELEVATION_DEG));

type OpGs = { name: string; pos: THREE.Vector3 };

const operationalGroundStations: OpGs[] = GROUND_STATIONS.filter((gs) => gs.status !== 'planned').map((gs) => {
  const { x, y, z } = geodeticToCartesian(degToRad(gs.lat), degToRad(gs.lon), 0, 1);
  return { name: gs.name, pos: new THREE.Vector3(x, y, z) };
});

const tromsoRelayStation = operationalGroundStations.find((g) => g.name === THOR7_RELAY_TELEPORT_NAME);
const tromsoRelayPos = tromsoRelayStation
  ? { x: tromsoRelayStation.pos.x, y: tromsoRelayStation.pos.y, z: tromsoRelayStation.pos.z }
  : null;

const _satPos = new THREE.Vector3();

let lastOpGsRouteIdx = -1;
let lastComputedLatencyMs = 0;

function pickBestVisibleGateway(satX: number, satY: number, satZ: number): { routeIdx: number; sinEl: number } | null {
  let bestIdx = -1;
  let bestSin = -1;
  for (let r = 0; r < operationalGroundStations.length; r++) {
    const g = operationalGroundStations[r];
    const dx = satX - g.pos.x;
    const dy = satY - g.pos.y;
    const dz = satZ - g.pos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 1e-6) continue;
    const sinEl = (dx * g.pos.x + dy * g.pos.y + dz * g.pos.z) / dist;
    if (sinEl <= MIN_SIN_EL) continue;
    if (sinEl > bestSin) {
      bestSin = sinEl;
      bestIdx = r;
    }
  }
  if (bestIdx < 0) return null;
  return { routeIdx: bestIdx, sinEl: bestSin };
}

function sinElAtGateway(satX: number, satY: number, satZ: number, g: OpGs): number {
  const dx = satX - g.pos.x;
  const dy = satY - g.pos.y;
  const dz = satZ - g.pos.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 1e-6) return -1;
  return (dx * g.pos.x + dy * g.pos.y + dz * g.pos.z) / dist;
}

function resolveGatewayPosition(satX: number, satY: number, satZ: number): THREE.Vector3 | null {
  const best = pickBestVisibleGateway(satX, satY, satZ);
  if (!best) {
    lastOpGsRouteIdx = -1;
    setConnectedGroundStation(null);
    return null;
  }

  if (lastOpGsRouteIdx >= 0 && lastOpGsRouteIdx < operationalGroundStations.length) {
    const prevGs = operationalGroundStations[lastOpGsRouteIdx];
    const prevSin = sinElAtGateway(satX, satY, satZ, prevGs);
    if (prevSin > MIN_SIN_EL && best.sinEl <= prevSin * 1.05) {
      setConnectedGroundStation(prevGs.name);
      return prevGs.pos;
    }
  }

  if (best.routeIdx !== lastOpGsRouteIdx) {
    const prevName = lastOpGsRouteIdx >= 0 ? operationalGroundStations[lastOpGsRouteIdx]?.name : null;
    lastOpGsRouteIdx = best.routeIdx;
    const newName = operationalGroundStations[best.routeIdx].name;
    const tel = useTelemetryStore.getState();
    const gsPick = operationalGroundStations[best.routeIdx];
    const newLats = computeFeederRTTWithTrollGeoRelay(
      { x: satX, y: satY, z: satZ },
      gsPick.pos,
      gsPick.name,
      tromsoRelayPos,
    );
    if (prevName) {
      const delta = newLats - lastComputedLatencyMs;
      const sign = delta >= 0 ? '+' : '';
      lastComputedLatencyMs = newLats;
      tel.addEvent({
        timestamp: Date.now(),
        message: `Gateway switch: ${prevName} \u2192 ${newName} (${sign}${Math.round(delta)}ms)`,
        type: 'warning',
      });
    } else {
      lastComputedLatencyMs = newLats;
      tel.addEvent({
        timestamp: Date.now(),
        message: `Gateway link: ${newName}`,
        type: 'success',
      });
    }
  }

  const chosen = operationalGroundStations[lastOpGsRouteIdx];
  setConnectedGroundStation(chosen.name);
  return chosen.pos;
}

function findBestServingSatellite(currentIdx: number | null): { index: number | null; az: number; el: number } {
  const positions = getPositionsArray();
  const count = getSatelliteCount();
  if (!positions || count === 0) return { index: null, az: 0, el: 0 };

  let bestIdx = -1;
  let bestSin = -1;
  let bestAz = 0;
  let bestEl = 0;

  let currentSin = -1;
  let currentAz = 0;
  let currentEl = 0;
  let currentOk = false;

  for (let i = 0; i < count; i++) {
    const pi = i * 3;
    const x = positions[pi];
    const y = positions[pi + 1];
    const z = positions[pi + 2];
    if (x === 0 && y === 0 && z === 0) continue;

    const posLen = Math.sqrt(x * x + y * y + z * z);
    const altKm = (posLen - 1) * EARTH_RADIUS_KM;
    if (altKm < MIN_OPERATIONAL_ALT_KM || altKm > MAX_OPERATIONAL_ALT_KM) continue;

    const vis = pickBestVisibleGateway(x, y, z);
    if (!vis) continue;

    const g = operationalGroundStations[vis.routeIdx];
    const { az, el } = computeAzElFromGroundStation(g.pos.x, g.pos.y, g.pos.z, x, y, z);

    if (i === currentIdx) {
      currentOk = true;
      currentSin = vis.sinEl;
      currentAz = az;
      currentEl = el;
    }

    if (vis.sinEl > bestSin + 1e-8) {
      bestSin = vis.sinEl;
      bestIdx = i;
      bestAz = az;
      bestEl = el;
    }
  }

  if (currentIdx !== null && currentOk && currentSin >= bestSin * 0.92) {
    return { index: currentIdx, az: currentAz, el: currentEl };
  }

  if (bestIdx >= 0) return { index: bestIdx, az: bestAz, el: bestEl };
  return { index: null, az: 0, el: 0 };
}

/**
 * Logic-only: picks the highlighted ARVAKER pass, active KSAT gateway, telemetry angles,
 * and geometric RTT — without drawing a dedicated beam (that was the old Starlink user-link visual).
 */
export default function ConnectionBeam() {
  const connectedSatelliteIndex = useAppStore((s) => s.connectedSatelliteIndex);
  const setConnectedSatellite = useAppStore((s) => s.setConnectedSatellite);

  useEffect(() => {
    lastOpGsRouteIdx = -1;
  }, [connectedSatelliteIndex]);

  const prevConnectedRef = useRef<number | null>(null);

  useEffect(() => {
    lastOpGsRouteIdx = -1;
    lastComputedLatencyMs = 0;
    return () => {
      lastOpGsRouteIdx = -1;
      lastComputedLatencyMs = 0;
    };
  }, []);

  useEffect(() => {
    if (
      prevConnectedRef.current !== null &&
      connectedSatelliteIndex !== null &&
      prevConnectedRef.current !== connectedSatelliteIndex
    ) {
      const prevName = getSatelliteName(prevConnectedRef.current);
      const newName = getSatelliteName(connectedSatelliteIndex);
      const positions = getPositionsArray();
      let latencyStr = '';
      if (positions && lastOpGsRouteIdx >= 0 && lastOpGsRouteIdx < operationalGroundStations.length) {
        const pi = connectedSatelliteIndex * 3;
        const newSatPos = new THREE.Vector3(positions[pi], positions[pi + 1], positions[pi + 2]);
        const gsMeta = operationalGroundStations[lastOpGsRouteIdx];
        const newLatency = computeFeederRTTWithTrollGeoRelay(
          newSatPos,
          gsMeta.pos,
          gsMeta.name,
          tromsoRelayPos,
        );
        const delta = newLatency - lastComputedLatencyMs;
        const sign = delta >= 0 ? '+' : '';
        lastComputedLatencyMs = newLatency;
        latencyStr = `, ${sign}${Math.round(delta)}ms`;
      }

      const pi2 = connectedSatelliteIndex * 3;
      let az = 0;
      let el = 0;
      if (positions) {
        const sx = positions[pi2];
        const sy = positions[pi2 + 1];
        const sz = positions[pi2 + 2];
        const vis = pickBestVisibleGateway(sx, sy, sz);
        if (vis) {
          const g = operationalGroundStations[vis.routeIdx].pos;
          const angles = computeAzElFromGroundStation(g.x, g.y, g.z, sx, sy, sz);
          az = angles.az;
          el = angles.el;
        }
      }

      useTelemetryStore.getState().addEvent({
        timestamp: Date.now(),
        message: `Handoff: ${prevName} \u2192 ${newName} (az ${az.toFixed(1)}\u00B0, el ${el.toFixed(1)}\u00B0${latencyStr})`,
        type: 'success',
      });
    }
    prevConnectedRef.current = connectedSatelliteIndex;
  }, [connectedSatelliteIndex]);

  const lastSelectionRef = useRef(0);
  const lastLatencyRef = useRef(0);
  const lastAzRef = useRef(0);
  const lastElRef = useRef(0);

  useFrame(() => {
    const positions = getPositionsArray();
    const count = getSatelliteCount();
    if (positions && count > 0) {
      setActiveReceivingGateways(collectActiveReceivingGatewayNames(positions, count));
    } else {
      setActiveReceivingGateways(new Set());
    }

    if (!positions) return;

    const now = performance.now();

    if (now - lastSelectionRef.current > 500) {
      lastSelectionRef.current = now;
      const idx = useAppStore.getState().connectedSatelliteIndex;
      const result = findBestServingSatellite(idx);
      if (result.index !== null) {
        if (result.index !== idx) {
          setConnectedSatellite(result.index);
        }
        const azRounded = Math.round(result.az * 100) / 100;
        const elRounded = Math.round(result.el * 100) / 100;
        if (azRounded !== lastAzRef.current || elRounded !== lastElRef.current) {
          lastAzRef.current = azRounded;
          lastElRef.current = elRounded;
          const store = useTelemetryStore.getState();
          if (store.dishStatus) {
            store.updateStatus({
              ...store.dishStatus,
              azimuth: azRounded,
              elevation: elRounded,
            });
          }
        }
      }
    }

    const currentIdx = useAppStore.getState().connectedSatelliteIndex;
    if (currentIdx === null) {
      setConnectedGroundStation(null);
      return;
    }

    const pi = currentIdx * 3;
    _satPos.set(positions[pi], positions[pi + 1], positions[pi + 2]);
    if (_satPos.x === 0 && _satPos.y === 0 && _satPos.z === 0) return;

    const gsVec = resolveGatewayPosition(_satPos.x, _satPos.y, _satPos.z);
    if (!gsVec) return;

    if (now - lastLatencyRef.current > 1000) {
      lastLatencyRef.current = now;
      const gsChosen = operationalGroundStations[lastOpGsRouteIdx];
      if (!gsChosen) return;
      const geoLatency = computeFeederRTTWithTrollGeoRelay(
        _satPos,
        gsVec,
        gsChosen.name,
        tromsoRelayPos,
      );
      lastComputedLatencyMs = geoLatency;
      const store = useTelemetryStore.getState();
      store.setGeometricLatency(geoLatency);
      if (useAppStore.getState().demoMode && store.dishStatus) {
        store.updateStatus({
          ...store.dishStatus,
          ping: Math.round(geoLatency * 100) / 100,
        });
      }
    }
  });

  return null;
}
