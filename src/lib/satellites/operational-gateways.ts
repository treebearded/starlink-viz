/**
 * Operational KSAT sites and helpers for “who receives” from a spacecraft.
 */

import { geodeticToCartesian } from '../utils/coordinates';
import { GROUND_STATIONS } from './ground-stations';
import {
  MIN_GS_ELEVATION_DEG,
  EARTH_RADIUS_KM,
  MIN_OPERATIONAL_ALT_KM,
  MAX_OPERATIONAL_ALT_KM,
} from '../config';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const MIN_SIN_EL = Math.sin(degToRad(MIN_GS_ELEVATION_DEG));

export type OpGateway = { name: string; x: number; y: number; z: number };

export const OPERATIONAL_GATEWAYS: OpGateway[] = GROUND_STATIONS.filter((gs) => gs.status !== 'planned').map((gs) => {
  const { x, y, z } = geodeticToCartesian(degToRad(gs.lat), degToRad(gs.lon), 0, 1);
  return { name: gs.name, x, y, z };
});

/** Closest slant-range gateway with line-of-sight (same rule as downlink beams). */
export function closestVisibleOperationalGateway(sx: number, sy: number, sz: number): OpGateway | null {
  let best: OpGateway | null = null;
  let bestDist = Infinity;
  for (const g of OPERATIONAL_GATEWAYS) {
    const dx = sx - g.x;
    const dy = sy - g.y;
    const dz = sz - g.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 1e-8) continue;
    const sinEl = (dx * g.x + dy * g.y + dz * g.z) / dist;
    if (sinEl <= MIN_SIN_EL) continue;
    if (dist < bestDist) {
      bestDist = dist;
      best = g;
    }
  }
  return best;
}

/** All gateways that are the downlink site for at least one operational satellite. */
export function collectActiveReceivingGatewayNames(positions: Float32Array, satelliteCount: number): Set<string> {
  const active = new Set<string>();
  for (let satIdx = 0; satIdx < satelliteCount; satIdx++) {
    const pi = satIdx * 3;
    const sx = positions[pi];
    const sy = positions[pi + 1];
    const sz = positions[pi + 2];
    if (sx === 0 && sy === 0 && sz === 0) continue;
    const posLen = Math.sqrt(sx * sx + sy * sy + sz * sz);
    const altKm = (posLen - 1) * EARTH_RADIUS_KM;
    if (altKm < MIN_OPERATIONAL_ALT_KM || altKm > MAX_OPERATIONAL_ALT_KM) continue;
    const g = closestVisibleOperationalGateway(sx, sy, sz);
    if (g) active.add(g.name);
  }
  return active;
}
