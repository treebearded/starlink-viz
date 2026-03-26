'use client';

import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getPositionsArray, getSatelliteCount } from '@/lib/satellites/satellite-store';
import { EARTH_RADIUS_KM, MIN_OPERATIONAL_ALT_KM, MAX_OPERATIONAL_ALT_KM } from '@/lib/config';
import {
  closestVisibleOperationalGateway,
  OPERATIONAL_GATEWAYS,
} from '@/lib/satellites/operational-gateways';

/** Max simultaneous downlink beams (safety cap if catalog grows). */
const MAX_BEAMS = 96;
const BEAM_SEGMENTS = 48;
const BEAM_VERTS = BEAM_SEGMENTS + 1;
const PARTICLES_PER_BEAM = 18;
const CURVE_LIFT = 1.18;
const FLOW_SPEED = 0.42;

const _mid = new THREE.Vector3();
const _sat = new THREE.Vector3();
const _gs = new THREE.Vector3();
const _outFlow = new THREE.Vector3();

function setBezierControl(start: THREE.Vector3, end: THREE.Vector3, lift: number, controlOut: THREE.Vector3) {
  _mid.addVectors(start, end).multiplyScalar(0.5);
  const midDist = _mid.length();
  controlOut.copy(_mid).normalize().multiplyScalar(Math.max(midDist * lift, lift));
}

function writeBeamLinePositions(
  start: THREE.Vector3,
  end: THREE.Vector3,
  control: THREE.Vector3,
  out: Float32Array,
  segments: number
) {
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const omt = 1 - t;
    const omt2 = omt * omt;
    const t2 = t * t;
    const twoOmtT = 2 * omt * t;
    const idx = i * 3;
    out[idx] = omt2 * start.x + twoOmtT * control.x + t2 * end.x;
    out[idx + 1] = omt2 * start.y + twoOmtT * control.y + t2 * end.y;
    out[idx + 2] = omt2 * start.z + twoOmtT * control.z + t2 * end.z;
  }
}

function bezierPoint(start: THREE.Vector3, end: THREE.Vector3, control: THREE.Vector3, t: number, out: THREE.Vector3) {
  const omt = 1 - t;
  const omt2 = omt * omt;
  const t2 = t * t;
  const twoOmtT = 2 * omt * t;
  out.set(
    omt2 * start.x + twoOmtT * control.x + t2 * end.x,
    omt2 * start.y + twoOmtT * control.y + t2 * end.y,
    omt2 * start.z + twoOmtT * control.z + t2 * end.z
  );
}

function createFlowPointTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 235, 200, 1)');
  g.addColorStop(0.25, 'rgba(255, 190, 120, 0.75)');
  g.addColorStop(0.55, 'rgba(255, 160, 80, 0.35)');
  g.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export default function SatelliteDownlinkBeams() {
  const lines = useMemo(() => {
    return Array.from({ length: MAX_BEAMS }, () => {
      const posArray = new Float32Array(BEAM_VERTS * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color('#ff9944'),
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      line.renderOrder = 18;
      return line;
    });
  }, []);

  const { flowPoints, flowGeometry, flowMaterial, particlePhases } = useMemo(() => {
    const total = MAX_BEAMS * PARTICLES_PER_BEAM;
    const pos = new Float32Array(total * 3);
    const phases = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      phases[i] = (i * 0.137) % 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color('#ffcc88'),
      map: createFlowPointTexture(),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      size: 0.009,
      sizeAttenuation: true,
      toneMapped: false,
    });
    mat.alphaTest = 0.08;
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false;
    pts.renderOrder = 19;
    return { flowPoints: pts, flowGeometry: geo, flowMaterial: mat, particlePhases: phases };
  }, []);

  const controlScratch = useRef<THREE.Vector3[]>(
    Array.from({ length: MAX_BEAMS }, () => new THREE.Vector3())
  );

  useEffect(() => {
    return () => {
      flowMaterial.map?.dispose();
      flowMaterial.dispose();
      lines.forEach((line) => {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      });
    };
  }, [lines, flowMaterial]);

  useFrame((_, delta) => {
    const positions = getPositionsArray();
    const count = getSatelliteCount();
    if (!positions || count === 0 || OPERATIONAL_GATEWAYS.length === 0) {
      for (const line of lines) line.visible = false;
      flowPoints.visible = false;
      return;
    }

    let slot = 0;
    for (let satIdx = 0; satIdx < count && slot < MAX_BEAMS; satIdx++) {
      const pi = satIdx * 3;
      const sx = positions[pi];
      const sy = positions[pi + 1];
      const sz = positions[pi + 2];
      if (sx === 0 && sy === 0 && sz === 0) continue;

      const posLen = Math.sqrt(sx * sx + sy * sy + sz * sz);
      const altKm = (posLen - 1) * EARTH_RADIUS_KM;
      if (altKm < MIN_OPERATIONAL_ALT_KM || altKm > MAX_OPERATIONAL_ALT_KM) continue;

      const gw = closestVisibleOperationalGateway(sx, sy, sz);
      if (!gw) continue;

      _sat.set(sx, sy, sz);
      _gs.set(gw.x, gw.y, gw.z);
      const ctrl = controlScratch.current[slot]!;
      setBezierControl(_sat, _gs, CURVE_LIFT, ctrl);

      const line = lines[slot]!;
      const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      writeBeamLinePositions(_sat, _gs, ctrl, posAttr.array as Float32Array, BEAM_SEGMENTS);
      posAttr.needsUpdate = true;
      line.visible = true;
      const pulse = 0.28 + 0.12 * Math.sin(performance.now() * 0.0027 + slot);
      (line.material as THREE.LineBasicMaterial).opacity = pulse;

      const flowArr = (flowGeometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
      const base = slot * PARTICLES_PER_BEAM;
      for (let p = 0; p < PARTICLES_PER_BEAM; p++) {
        const gidx = base + p;
        particlePhases[gidx] = (particlePhases[gidx] + delta * FLOW_SPEED) % 1;
        let t = particlePhases[gidx];
        if (t < 0) t += 1;
        bezierPoint(_sat, _gs, ctrl, t, _outFlow);
        const pj = gidx * 3;
        flowArr[pj] = _outFlow.x;
        flowArr[pj + 1] = _outFlow.y;
        flowArr[pj + 2] = _outFlow.z;
      }

      slot++;
    }

    const flowAttr = flowGeometry.getAttribute('position') as THREE.BufferAttribute;
    const flowArrAll = flowAttr.array as Float32Array;
    for (let s = slot; s < MAX_BEAMS; s++) {
      lines[s]!.visible = false;
      const base = s * PARTICLES_PER_BEAM;
      for (let p = 0; p < PARTICLES_PER_BEAM; p++) {
        const gidx = base + p;
        const pj = gidx * 3;
        flowArrAll[pj + 2] = 1e9;
      }
    }

    flowAttr.needsUpdate = true;
    flowPoints.visible = slot > 0;
  });

  return (
    <group>
      {lines.map((line, i) => (
        <primitive key={`dl-beam-${i}`} object={line} />
      ))}
      <primitive object={flowPoints} />
    </group>
  );
}
