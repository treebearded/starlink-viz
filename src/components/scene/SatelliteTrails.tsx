'use client';

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSatrecs, getSatelliteCount } from '@/lib/satellites/satellite-store';
import { propagateCartesian } from '@/lib/satellites/propagator';
import { getSimulationNowMs } from '@/lib/sim-time';

/** Number of points per trail line */
const TRAIL_POINTS = 100;
/** How far back the trail extends (seconds) */
const TRAIL_DURATION_S = 15 * 60; // 15 minutes
/** How often trail positions are recomputed */
const TRAIL_UPDATE_MS = 2000;
/** Max satellites to draw trails for */
const MAX_TRAIL_SATS = 10;

const HEAD_COLOR = new THREE.Color('#00bbff');
const TAIL_COLOR = new THREE.Color('#001a2e');

export default function SatelliteTrails() {
  const lastUpdateRef = useRef(0);

  const trailLines = useMemo(() => {
    return Array.from({ length: MAX_TRAIL_SATS }, () => {
      const positions = new Float32Array(TRAIL_POINTS * 3);
      const colors = new Float32Array(TRAIL_POINTS * 3);

      // Pre-compute vertex colors: fade from dim tail to bright head
      for (let i = 0; i < TRAIL_POINTS; i++) {
        const t = Math.pow(i / (TRAIL_POINTS - 1), 1.5);
        colors[i * 3] = TAIL_COLOR.r + (HEAD_COLOR.r - TAIL_COLOR.r) * t;
        colors[i * 3 + 1] = TAIL_COLOR.g + (HEAD_COLOR.g - TAIL_COLOR.g) * t;
        colors[i * 3 + 2] = TAIL_COLOR.b + (HEAD_COLOR.b - TAIL_COLOR.b) * t;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const line = new THREE.Line(geo, mat);
      line.visible = false;
      return line;
    });
  }, []);

  useFrame(() => {
    

    const satrecs = getSatrecs();
    const count = getSatelliteCount();
    if (count === 0 || satrecs.length === 0) return;

    const currentMs = getSimulationNowMs();
    const numTrails = Math.min(count, MAX_TRAIL_SATS);

    for (let s = 0; s < numTrails; s++) {
      const line = trailLines[s];
      const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;

      let hasValid = false;

      for (let i = 0; i < TRAIL_POINTS; i++) {
        // i=0 is oldest (tail), i=TRAIL_POINTS-1 is newest (head)
        const t = i / (TRAIL_POINTS - 1);
        const timeOffsetMs = -(1 - t) * TRAIL_DURATION_S * 1000;
        const date = new Date(currentMs + timeOffsetMs);

        const pos = propagateCartesian(satrecs[s], date);
        if (pos) {
          arr[i * 3] = pos.x;
          arr[i * 3 + 1] = pos.y;
          arr[i * 3 + 2] = pos.z;
          hasValid = true;
        } else {
          arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = 0;
        }
      }

      posAttr.needsUpdate = true;
      line.visible = hasValid;
    }

    // Hide unused trail lines
    for (let s = numTrails; s < MAX_TRAIL_SATS; s++) {
      trailLines[s].visible = false;
    }
  });

  return (
    <group>
      {trailLines.map((line, i) => (
        <primitive key={`trail-${i}`} object={line} />
      ))}
    </group>
  );
}
