'use client';

import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { geodeticToCartesian } from '@/lib/utils/coordinates';
import {
  THOR7_GEO_ALT_KM,
  THOR7_LAT_DEG,
  THOR7_LON_DEG,
  THOR7_RELAY_TELEPORT_NAME,
  TROLLSAT_STATION_NAME,
} from '@/lib/config';
import { getActiveReceivingGateways } from '@/lib/satellites/satellite-store';

/** Same icosahedron radius as `GpsSatellites` for consistent on-screen marker size. */
const THOR7_MARKER_RADIUS = 0.015;
const THOR7_MARKER_DETAIL = 1;
/** Light blue — matches HUD legend swatch */
const THOR7_COLOR = new THREE.Color('#9ee5ff');
const THOR7_COLOR_DIM = new THREE.Color('#6ab8d9');
const THOR7_COLOR_BRIGHT = new THREE.Color('#c5f0ff');

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const ARC_SEGMENTS = 48;
const DIM = 0.12;
const BRIGHT = 0.62;
const PARTICLE_COUNT = 14;
const FLOW_SPEED = 0.5;

const _flow = new THREE.Vector3();

function fillChord(ax: number, ay: number, az: number, bx: number, by: number, bz: number, out: Float32Array) {
  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const t = i / ARC_SEGMENTS;
    const j = i * 3;
    out[j] = ax + (bx - ax) * t;
    out[j + 1] = ay + (by - ay) * t;
    out[j + 2] = az + (bz - az) * t;
  }
}

function chordLen(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

type ChordBundle = {
  lineA: THREE.Line;
  lineB: THREE.Line;
  lenA: number;
  lenB: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  flowA: THREE.Points;
  flowB: THREE.Points;
  phasesA: Float32Array;
  phasesB: Float32Array;
  flowMaterial: THREE.PointsMaterial;
  flowTexture: THREE.CanvasTexture;
  marker: THREE.Mesh;
};

function createFlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(200, 240, 255, 1)');
  g.addColorStop(0.35, 'rgba(140, 210, 245, 0.55)');
  g.addColorStop(1, 'rgba(100, 180, 220, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildBundle(): ChordBundle {
  const trollGs = GROUND_STATIONS.find((g) => g.name === TROLLSAT_STATION_NAME);
  const tromsoGs = GROUND_STATIONS.find((g) => g.name === THOR7_RELAY_TELEPORT_NAME);
  if (!trollGs || !tromsoGs) {
    throw new Error('TrollSat or Tromsø missing from ground station list');
  }

  const t = geodeticToCartesian(degToRad(trollGs.lat), degToRad(trollGs.lon), 0, 1);
  const tx = t.x * 1.004;
  const ty = t.y * 1.004;
  const tz = t.z * 1.004;

  const thor = geodeticToCartesian(degToRad(THOR7_LAT_DEG), degToRad(THOR7_LON_DEG), THOR7_GEO_ALT_KM, 1);

  const tr = geodeticToCartesian(degToRad(tromsoGs.lat), degToRad(tromsoGs.lon), 0, 1);
  const rx = tr.x * 1.004;
  const ry = tr.y * 1.004;
  const rz = tr.z * 1.004;

  const lineMat = () =>
    new THREE.LineBasicMaterial({
      color: THOR7_COLOR_DIM.clone(),
      transparent: true,
      opacity: DIM,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

  const arrA = new Float32Array((ARC_SEGMENTS + 1) * 3);
  const arrB = new Float32Array((ARC_SEGMENTS + 1) * 3);
  fillChord(tx, ty, tz, thor.x, thor.y, thor.z, arrA);
  fillChord(thor.x, thor.y, thor.z, rx, ry, rz, arrB);

  const geoA = new THREE.BufferGeometry();
  geoA.setAttribute('position', new THREE.BufferAttribute(arrA, 3));
  const geoB = new THREE.BufferGeometry();
  geoB.setAttribute('position', new THREE.BufferAttribute(arrB, 3));

  const lineA = new THREE.Line(geoA, lineMat());
  const lineB = new THREE.Line(geoB, lineMat());
  lineA.renderOrder = 5;
  lineB.renderOrder = 5;

  const flowTexture = createFlowTexture();
  const flowMaterial = new THREE.PointsMaterial({
    color: THOR7_COLOR_BRIGHT.clone(),
    map: flowTexture,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    size: 0.009,
    sizeAttenuation: true,
    toneMapped: false,
  });
  flowMaterial.alphaTest = 0.06;

  const pposA = new Float32Array(PARTICLE_COUNT * 3);
  const pgeoA = new THREE.BufferGeometry();
  pgeoA.setAttribute('position', new THREE.BufferAttribute(pposA, 3));
  const flowA = new THREE.Points(pgeoA, flowMaterial);
  flowA.visible = false;
  flowA.frustumCulled = false;
  flowA.renderOrder = 7;

  const pposB = new Float32Array(PARTICLE_COUNT * 3);
  const pgeoB = new THREE.BufferGeometry();
  pgeoB.setAttribute('position', new THREE.BufferAttribute(pposB, 3));
  const flowB = new THREE.Points(pgeoB, flowMaterial);
  flowB.visible = false;
  flowB.frustumCulled = false;
  flowB.renderOrder = 7;

  const markerGeo = new THREE.IcosahedronGeometry(THOR7_MARKER_RADIUS, THOR7_MARKER_DETAIL);
  const markerMat = new THREE.MeshBasicMaterial({
    color: THOR7_COLOR.clone(),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const marker = new THREE.Mesh(markerGeo, markerMat);
  marker.position.set(thor.x, thor.y, thor.z);
  marker.renderOrder = 6;
  marker.userData.label = 'Thor-7 (GEO)';

  const lenA = chordLen(tx, ty, tz, thor.x, thor.y, thor.z);
  const lenB = chordLen(thor.x, thor.y, thor.z, rx, ry, rz);

  return {
    lineA,
    lineB,
    lenA,
    lenB,
    ax: tx,
    ay: ty,
    az: tz,
    bx: thor.x,
    by: thor.y,
    bz: thor.z,
    cx: rx,
    cy: ry,
    cz: rz,
    flowA,
    flowB,
    phasesA: Float32Array.from({ length: PARTICLE_COUNT }, (_, i) => (i * 0.11) % 1),
    phasesB: Float32Array.from({ length: PARTICLE_COUNT }, (_, i) => (i * 0.11 + 0.37) % 1),
    flowMaterial,
    flowTexture,
    marker,
  };
}

function disposeBundle(b: ChordBundle) {
  b.flowTexture.dispose();
  b.flowMaterial.dispose();
  b.lineA.geometry.dispose();
  (b.lineA.material as THREE.Material).dispose();
  b.lineB.geometry.dispose();
  (b.lineB.material as THREE.Material).dispose();
  b.flowA.geometry.dispose();
  b.flowB.geometry.dispose();
  b.marker.geometry.dispose();
  (b.marker.material as THREE.Material).dispose();
}

/** TrollSat → Thor-7 (GEO) → Tromsø — shown when TrollSat has an active feeder. Tromsø → Kongsberg fiber is unchanged. */
export default function Thor7Backhaul() {
  const bundle = useMemo(() => buildBundle(), []);
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;

  useEffect(() => {
    const b = bundle;
    return () => disposeBundle(b);
  }, [bundle]);

  const pulseRef = useRef(0);

  useFrame((_, delta) => {
    const b = bundleRef.current;
    const active = getActiveReceivingGateways().has(TROLLSAT_STATION_NAME);
    pulseRef.current += delta * 2.2;
    const pulse = 0.82 + 0.18 * Math.sin(pulseRef.current);

    const matA = b.lineA.material as THREE.LineBasicMaterial;
    const matB = b.lineB.material as THREE.LineBasicMaterial;
    const op = active ? BRIGHT : DIM;
    matA.opacity = op * pulse;
    matB.opacity = op * pulse;
    matA.color.copy(active ? THOR7_COLOR_BRIGHT : THOR7_COLOR_DIM);
    matB.color.copy(active ? THOR7_COLOR_BRIGHT : THOR7_COLOR_DIM);
    b.flowMaterial.color.copy(active ? THOR7_COLOR_BRIGHT : THOR7_COLOR_DIM);

    const mMat = b.marker.material as THREE.MeshBasicMaterial;
    mMat.color.copy(THOR7_COLOR);
    mMat.opacity = active ? 0.88 * pulse : 0.42;

    const updateFlow = (
      pts: THREE.Points,
      phases: Float32Array,
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      chordLength: number,
    ) => {
      if (!active) {
        pts.visible = false;
        return;
      }
      pts.visible = true;
      const scale = 1 / Math.max(chordLength, 0.08);
      const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let p = 0; p < PARTICLE_COUNT; p++) {
        phases[p] = (phases[p] + delta * FLOW_SPEED * scale) % 1;
        let t = phases[p]!;
        if (t < 0) t += 1;
        _flow.set(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
        const j = p * 3;
        arr[j] = _flow.x;
        arr[j + 1] = _flow.y;
        arr[j + 2] = _flow.z;
      }
      posAttr.needsUpdate = true;
    };

    updateFlow(b.flowA, b.phasesA, b.ax, b.ay, b.az, b.bx, b.by, b.bz, b.lenA);
    updateFlow(b.flowB, b.phasesB, b.bx, b.by, b.bz, b.cx, b.cy, b.cz, b.lenB);
  });

  return (
    <group>
      <primitive object={bundle.lineA} />
      <primitive object={bundle.lineB} />
      <primitive object={bundle.flowA} />
      <primitive object={bundle.flowB} />
      <primitive object={bundle.marker} />
    </group>
  );
}
