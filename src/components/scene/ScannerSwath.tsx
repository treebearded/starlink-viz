'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSatrecs, getSatelliteCount, getPositionsArray } from '@/lib/satellites/satellite-store';
import { propagateCartesian } from '@/lib/satellites/propagator';
import { ARVAKER_SWATH_GLOBE_UNITS } from '@/lib/config';
import { getSimulationNowMs } from '@/lib/sim-time';

const MAX_SATS = 10;
const TRAIL_POINTS = 100;
const TRAIL_DURATION_S = 15 * 60; // 15 mins
const TRAIL_UPDATE_MS = 2000;
const SWATH_WIDTH = ARVAKER_SWATH_GLOBE_UNITS;

const CONE_COLOR = new THREE.Color('#00bbff');

export default function ScannerSwath() {
  const lastTrailUpdateRef = useRef(0);

  // 1. Cone meshes (1 per sat)
  const coneGeo = useMemo(() => {
    // A cone looking down Z axis
    const geo = new THREE.ConeGeometry(SWATH_WIDTH, 1, 32);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 0.5);
    return geo;
  }, []);

  const coneMat = useMemo(() => {
    return new THREE.MeshBasicMaterial({
      color: CONE_COLOR,
      transparent: true,
      opacity: 0.4, // Light beam effect
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }, []);

  const coneMeshes = useMemo(() => {
    return Array.from({ length: MAX_SATS }, () => {
      const mesh = new THREE.Mesh(coneGeo, coneMat);
      mesh.visible = false;
      return mesh;
    });
  }, [coneGeo, coneMat]);

  // 2. Swath meshes (1 per sat)
  const swathMeshes = useMemo(() => {
    return Array.from({ length: MAX_SATS }, () => {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(TRAIL_POINTS * 3 * 3);
      const col = new Float32Array(TRAIL_POINTS * 3 * 4); // RGBA
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4));

      const indices = [];
      for (let i = 0; i < TRAIL_POINTS - 1; i++) {
        const v0 = i * 3;
        const v1 = i * 3 + 1;
        const v2 = i * 3 + 2;
        const v3 = (i + 1) * 3;
        const v4 = (i + 1) * 3 + 1;
        const v5 = (i + 1) * 3 + 2;
        
        // Left quad
        indices.push(v0, v1, v3);
        indices.push(v1, v4, v3);
        // Right quad
        indices.push(v1, v2, v4);
        indices.push(v2, v5, v4);
      }
      geo.setIndex(indices);

      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      return mesh;
    });
  }, []);

  useFrame(() => {
    const count = getSatelliteCount();
    const positions = getPositionsArray();
    const satrecs = getSatrecs();
    if (!positions || count === 0 || satrecs.length === 0) return;

    const numSats = Math.min(count, MAX_SATS);

    // Update Cones smoothly
    const nowMs = getSimulationNowMs();
    for (let s = 0; s < numSats; s++) {
      const mesh = coneMeshes[s];
      // Propagate every frame instead of using batched 'positions' array
      const satPos = propagateCartesian(satrecs[s], new Date(nowMs));
      
      if (!satPos || (satPos.x === 0 && satPos.y === 0 && satPos.z === 0)) {
        mesh.visible = false;
        continue;
      }
      
      mesh.visible = true;
      const dist = Math.sqrt(satPos.x*satPos.x + satPos.y*satPos.y + satPos.z*satPos.z);
      const height = dist - 1.0;
      
      mesh.position.set(satPos.x, satPos.y, satPos.z);
      mesh.scale.set(1, 1, height);
      mesh.lookAt(0, 0, 0);
    }
    
    for (let s = numSats; s < MAX_SATS; s++) {
      coneMeshes[s].visible = false;
    }

    // Update Swaths periodically
    const currentMs = getSimulationNowMs();

      for (let s = 0; s < numSats; s++) {
        const mesh = swathMeshes[s];
        const geo = mesh.geometry as THREE.BufferGeometry;
        const posArr = (geo.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const colArr = (geo.getAttribute('color') as THREE.BufferAttribute).array as Float32Array;

        let hasValid = false;

        for (let i = 0; i < TRAIL_POINTS; i++) {
          const t = i / (TRAIL_POINTS - 1);
          const timeOffsetMs = -(1 - t) * TRAIL_DURATION_S * 1000;
          const date = new Date(currentMs + timeOffsetMs);
          const pos = propagateCartesian(satrecs[s], date);
          
          if (pos) {
            const dateNext = new Date(currentMs + timeOffsetMs + 10000);
            const posNext = propagateCartesian(satrecs[s], dateNext);
            
            if (posNext) {
              const P = new THREE.Vector3(pos.x, pos.y, pos.z).normalize().multiplyScalar(1.002);
              const PNext = new THREE.Vector3(posNext.x, posNext.y, posNext.z).normalize().multiplyScalar(1.002);
              
              const D = new THREE.Vector3().subVectors(PNext, P).normalize();
              const C = new THREE.Vector3().crossVectors(P, D).normalize();
              
              const left = new THREE.Vector3().addVectors(P, C.clone().multiplyScalar(SWATH_WIDTH)).normalize().multiplyScalar(1.002);
              const right = new THREE.Vector3().subVectors(P, C.clone().multiplyScalar(SWATH_WIDTH)).normalize().multiplyScalar(1.002);
              const center = P.clone();
              
              const vIdx = i * 3;
              posArr[vIdx * 3] = left.x; posArr[vIdx * 3 + 1] = left.y; posArr[vIdx * 3 + 2] = left.z;
              posArr[(vIdx + 1) * 3] = center.x; posArr[(vIdx + 1) * 3 + 1] = center.y; posArr[(vIdx + 1) * 3 + 2] = center.z;
              posArr[(vIdx + 2) * 3] = right.x; posArr[(vIdx + 2) * 3 + 1] = right.y; posArr[(vIdx + 2) * 3 + 2] = right.z;
              
              // Fade alpha: t=0 is old (invisible), t=1 is new (opaque)
              const alpha = Math.pow(t, 2.0) * 0.35;
              
              for (let k = 0; k < 3; k++) {
                colArr[(vIdx + k) * 4] = CONE_COLOR.r;
                colArr[(vIdx + k) * 4 + 1] = CONE_COLOR.g;
                colArr[(vIdx + k) * 4 + 2] = CONE_COLOR.b;
                colArr[(vIdx + k) * 4 + 3] = alpha;
              }

              hasValid = true;
            } else {
              const vIdx = i * 3;
              for (let k = 0; k < 3; k++) {
                posArr[(vIdx + k) * 3] = 0; posArr[(vIdx + k) * 3 + 1] = 0; posArr[(vIdx + k) * 3 + 2] = 0;
                colArr[(vIdx + k) * 4 + 3] = 0;
              }
            }
          } else {
            const vIdx = i * 3;
            for (let k = 0; k < 3; k++) {
              posArr[(vIdx + k) * 3] = 0; posArr[(vIdx + k) * 3 + 1] = 0; posArr[(vIdx + k) * 3 + 2] = 0;
              colArr[(vIdx + k) * 4 + 3] = 0;
            }
          }
        }

        (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
        mesh.visible = hasValid;
      }

      for (let s = numSats; s < MAX_SATS; s++) {
        swathMeshes[s].visible = false;
      }
  });

  return (
    <group>
      {coneMeshes.map((mesh, i) => <primitive key={`cone-${i}`} object={mesh} />)}
      {swathMeshes.map((mesh, i) => <primitive key={`swath-${i}`} object={mesh} />)}
    </group>
  );
}
