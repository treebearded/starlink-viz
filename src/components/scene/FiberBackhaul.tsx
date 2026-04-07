'use client';

import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { geodeticToCartesian } from '@/lib/utils/coordinates';
import { DISH_LAT_DEG, DISH_LON_DEG, TROLLSAT_STATION_NAME } from '@/lib/config';
import { getActiveReceivingGateways } from '@/lib/satellites/satellite-store';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const ARC_SEGMENTS = 40;
const RADIUS = 1.004;
const FIBER_DIM = 0.14;
const FIBER_BRIGHT = 0.55;

const PARTICLE_COUNT = 20;
/** scales d(phase)/dt so linear speed along arc ≈ constant (phase rate ∝ 1/ω). */
const FLOW_SPEED = 0.38;
const MIN_OMEGA = 0.045;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _p = new THREE.Vector3();
const _outFlow = new THREE.Vector3();

type ArcParams = {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  omega: number;
  sinOm: number;
};

type FiberBundle = {
  lines: THREE.Line[];
  arcByGsName: Map<string, ArcParams>;
  flowEmitters: THREE.Points[];
  flowPhases: Float32Array[];
  flowMaterial: THREE.PointsMaterial;
  flowTexture: THREE.CanvasTexture;
};

function fillGreatCircleArc(ax: number, ay: number, az: number, bx: number, by: number, bz: number, out: Float32Array) {
  _a.set(ax, ay, az).normalize();
  _b.set(bx, by, bz).normalize();
  const cosOm = Math.max(-1, Math.min(1, _a.dot(_b)));
  const omega = Math.acos(cosOm);
  const sinOm = Math.sin(omega);

  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const t = i / ARC_SEGMENTS;
    let w0: number;
    let w1: number;
    if (sinOm < 1e-5) {
      w0 = 1 - t;
      w1 = t;
    } else {
      w0 = Math.sin((1 - t) * omega) / sinOm;
      w1 = Math.sin(t * omega) / sinOm;
    }
    _p.copy(_a).multiplyScalar(w0);
    _p.addScaledVector(_b, w1);
    _p.normalize().multiplyScalar(RADIUS);
    const j = i * 3;
    out[j] = _p.x;
    out[j + 1] = _p.y;
    out[j + 2] = _p.z;
  }
}

function fiberPointAt(arc: ArcParams, t: number, r: number, out: THREE.Vector3) {
  const { ax, ay, az, bx, by, bz, omega, sinOm } = arc;
  let w0: number;
  let w1: number;
  if (sinOm < 1e-5) {
    w0 = 1 - t;
    w1 = t;
  } else {
    w0 = Math.sin((1 - t) * omega) / sinOm;
    w1 = Math.sin(t * omega) / sinOm;
  }
  out.set(ax * w0 + bx * w1, ay * w0 + by * w1, az * w0 + bz * w1);
  out.normalize().multiplyScalar(r);
}

function createFiberFlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(200, 255, 245, 1)');
  g.addColorStop(0.25, 'rgba(120, 230, 210, 0.75)');
  g.addColorStop(0.55, 'rgba(80, 200, 180, 0.38)');
  g.addColorStop(1, 'rgba(60, 180, 160, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildFiberBundle(kongsberg: { x: number; y: number; z: number }): FiberBundle {
  const flowTexture = createFiberFlowTexture();
  const flowMaterial = new THREE.PointsMaterial({
    color: new THREE.Color('#aaeedd'),
    map: flowTexture,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    size: 0.008,
    sizeAttenuation: true,
    toneMapped: false,
  });
  flowMaterial.alphaTest = 0.08;

  const list: THREE.Line[] = [];
  const map = new Map<string, ArcParams>();
  const flowEmitters: THREE.Points[] = [];
  const flowPhases: Float32Array[] = [];
  const op = GROUND_STATIONS.filter(
    (gs) => gs.status !== 'planned' && gs.name !== TROLLSAT_STATION_NAME,
  );

  for (let idx = 0; idx < op.length; idx++) {
    const gs = op[idx]!;
    const { x, y, z } = geodeticToCartesian(degToRad(gs.lat), degToRad(gs.lon), 0, 1);
    const arr = new Float32Array((ARC_SEGMENTS + 1) * 3);
    fillGreatCircleArc(x, y, z, kongsberg.x, kongsberg.y, kongsberg.z, arr);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#66ccb3'),
      transparent: true,
      opacity: FIBER_DIM,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.userData.gsName = gs.name;
    line.renderOrder = 5;
    list.push(line);

    _a.set(x, y, z).normalize();
    _b.set(kongsberg.x, kongsberg.y, kongsberg.z).normalize();
    const cosOm = Math.max(-1, Math.min(1, _a.dot(_b)));
    const omega = Math.acos(cosOm);
    const sinOm = Math.sin(omega);
    map.set(gs.name, {
      ax: _a.x,
      ay: _a.y,
      az: _a.z,
      bx: _b.x,
      by: _b.y,
      bz: _b.z,
      omega,
      sinOm,
    });

    const ppos = new Float32Array(PARTICLE_COUNT * 3);
    const pgeo = new THREE.BufferGeometry();
    pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
    const pts = new THREE.Points(pgeo, flowMaterial);
    pts.visible = false;
    pts.frustumCulled = false;
    pts.renderOrder = 7;
    flowEmitters.push(pts);
    flowPhases.push(
      Float32Array.from({ length: PARTICLE_COUNT }, (_, i) => ((i * 0.157 + idx * 0.07) % 1))
    );
  }

  return { lines: list, arcByGsName: map, flowEmitters, flowPhases, flowMaterial, flowTexture };
}

function disposeFiberBundle(b: FiberBundle) {
  b.flowTexture.dispose();
  b.flowMaterial.dispose();
  for (const line of b.lines) {
    line.geometry.dispose();
    (line.material as THREE.Material).dispose();
  }
  for (const pts of b.flowEmitters) {
    pts.geometry.dispose();
  }
}

/** Great-circle fiber arcs: gateway → Kongsberg for sites with fiber backhaul (excludes TrollSat — see Thor7Backhaul). */
export default function FiberBackhaul() {
  const kongsberg = useMemo(() => {
    const { x, y, z } = geodeticToCartesian(degToRad(DISH_LAT_DEG), degToRad(DISH_LON_DEG), 0, 1);
    return { x, y, z };
  }, []);

  const bundle = useMemo(() => buildFiberBundle(kongsberg), [kongsberg.x, kongsberg.y, kongsberg.z]);
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;

  useEffect(() => {
    const b = bundle;
    return () => disposeFiberBundle(b);
  }, [bundle]);

  const flowRef = useRef(0);

  useFrame((_, delta) => {
    const { lines, arcByGsName, flowEmitters, flowPhases } = bundleRef.current;
    flowRef.current += delta * 0.22;
    const active = getActiveReceivingGateways();
    const pulse = 0.85 + 0.15 * Math.sin(flowRef.current * 2.4);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const name = line.userData.gsName as string;
      const isActive = active.has(name);
      const mat = line.material as THREE.LineBasicMaterial;
      mat.opacity = (isActive ? FIBER_BRIGHT : FIBER_DIM) * pulse;
      mat.color.setHex(isActive ? 0x99eedd : 0x66ccb3);

      const pts = flowEmitters[i]!;
      const arc = arcByGsName.get(name);
      if (!isActive || !arc) {
        pts.visible = false;
        continue;
      }

      pts.visible = true;
      const omegaScale = 1 / Math.max(arc.omega, MIN_OMEGA);
      const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const phases = flowPhases[i]!;
      for (let p = 0; p < PARTICLE_COUNT; p++) {
        phases[p] = (phases[p] + delta * FLOW_SPEED * omegaScale) % 1;
        let t = phases[p]!;
        if (t < 0) t += 1;
        fiberPointAt(arc, t, RADIUS, _outFlow);
        const j = p * 3;
        arr[j] = _outFlow.x;
        arr[j + 1] = _outFlow.y;
        arr[j + 2] = _outFlow.z;
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {bundle.lines.map((line, i) => (
        <primitive key={`fiber-${line.userData.gsName}-${i}`} object={line} />
      ))}
      {bundle.flowEmitters.map((pts, i) => (
        <primitive key={`fiber-flow-${i}`} object={pts} />
      ))}
    </group>
  );
}
