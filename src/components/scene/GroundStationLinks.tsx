'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getPositionsArray, getSatelliteCount, getSatelliteName } from '@/lib/satellites/satellite-store';
import { useTelemetryStore } from '@/stores/telemetry-store';
import { geodeticToCartesian } from '@/lib/utils/coordinates';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { MIN_GS_ELEVATION_DEG } from '@/lib/config';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const MIN_SIN_EL = Math.sin(degToRad(MIN_GS_ELEVATION_DEG));

/** Pre-computed GS positions and surface normals (for elevation checks) */
const gsData = GROUND_STATIONS
  .map((gs, i) => ({ gs, i }))
  .filter(({ gs }) => gs.status !== 'planned')
  .map(({ gs }) => {
    const { x, y, z } = geodeticToCartesian(degToRad(gs.lat), degToRad(gs.lon), 0, 1);
    const pos = new THREE.Vector3(x, y, z);
    const normal = pos.clone().normalize();
    return { name: gs.name, pos, normal };
  });

/** Max simultaneous visible links (3 sats × ~3 visible GS each) */
const MAX_LINKS = 20;

const LINK_COLOR = new THREE.Color('#ff9933');

export default function GroundStationLinks() {
  const prevLinksRef = useRef<Set<string>>(new Set());

  const linkLines = useMemo(() => {
    return Array.from({ length: MAX_LINKS }, () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: LINK_COLOR,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      return line;
    });
  }, []);

  useFrame(() => {
    const positions = getPositionsArray();
    const count = getSatelliteCount();
    if (!positions || count === 0) return;

    // Subtle pulse to indicate active data links
    const pulse = 0.25 + 0.12 * Math.sin(performance.now() * 0.003);

    let linkIdx = 0;
    const currentLinks = new Set<string>();

    for (let s = 0; s < count && linkIdx < MAX_LINKS; s++) {
      const pi = s * 3;
      const sx = positions[pi], sy = positions[pi + 1], sz = positions[pi + 2];
      if (sx === 0 && sy === 0 && sz === 0) continue;

      for (const gs of gsData) {
        if (linkIdx >= MAX_LINKS) break;

        // Direction from GS to satellite
        const dx = sx - gs.pos.x;
        const dy = sy - gs.pos.y;
        const dz = sz - gs.pos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 0.001) continue;

        // Elevation: sin(el) = dot(direction, GS surface normal)
        const sinEl = (dx * gs.normal.x + dy * gs.normal.y + dz * gs.normal.z) / dist;
        if (sinEl <= MIN_SIN_EL) continue;

        // Track this link for AOS/LOS detection
        const linkKey = `${s}-${gs.name}`;
        currentLinks.add(linkKey);

        // Satellite is visible from this ground station — draw link
        const line = linkLines[linkIdx];
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;

        arr[0] = gs.pos.x; arr[1] = gs.pos.y; arr[2] = gs.pos.z;
        arr[3] = sx;        arr[4] = sy;        arr[5] = sz;

        posAttr.needsUpdate = true;
        (line.material as THREE.LineBasicMaterial).opacity = pulse;
        line.visible = true;
        linkIdx++;
      }
    }

    // AOS/LOS event detection
    const addEvent = useTelemetryStore.getState().addEvent;
    const prev = prevLinksRef.current;

    const recordConnect = useTelemetryStore.getState().recordSimulatedGatewayConnect;

    // AOS: links that are new (in current but not in previous)
    for (const key of currentLinks) {
      if (!prev.has(key)) {
        const sep = key.indexOf('-');
        const satIdx = sep >= 0 ? parseInt(key.slice(0, sep), 10) : NaN;
        const gsName = sep >= 0 ? key.slice(sep + 1) : key;
        const satName = Number.isFinite(satIdx) ? getSatelliteName(satIdx) : '?';
        addEvent({ timestamp: Date.now(), message: `AOS: ${satName} ↔ ${gsName}`, type: 'success' });
        recordConnect();
      }
    }

    // LOS: links that disappeared (in previous but not in current)
    for (const key of prev) {
      if (!currentLinks.has(key)) {
        const sep = key.indexOf('-');
        const satIdx = sep >= 0 ? parseInt(key.slice(0, sep), 10) : NaN;
        const gsName = sep >= 0 ? key.slice(sep + 1) : key;
        const satName = Number.isFinite(satIdx) ? getSatelliteName(satIdx) : '?';
        addEvent({ timestamp: Date.now(), message: `LOS: ${satName} ↔ ${gsName}`, type: 'warning' });
      }
    }

    prevLinksRef.current = currentLinks;

    // Hide unused links
    for (let i = linkIdx; i < MAX_LINKS; i++) {
      linkLines[i].visible = false;
    }
  });

  return (
    <group>
      {linkLines.map((line, i) => (
        <primitive key={`gs-link-${i}`} object={line} />
      ))}
    </group>
  );
}
