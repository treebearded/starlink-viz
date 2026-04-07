import {
  EARTH_RADIUS_KM,
  THOR7_GEO_ALT_KM,
  THOR7_LAT_DEG,
  THOR7_LON_DEG,
  TROLLSAT_STATION_NAME,
} from '../config';
import { geodeticToCartesian } from './coordinates';

export const SPEED_OF_LIGHT_KM_S = 299792.458;

/** Base end-to-end processing RTT (ms) — modem + ground network */
const BASE_PROCESSING_RTT_MS = 8;

/** Compute the speed-of-light one-way distance (km) between two unit-sphere positions */
function distKm(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) * EARTH_RADIUS_KM;
}

/**
 * Compute round-trip latency (ms) from dish → satellite → gateway using speed of light.
 * All positions are in the unit-sphere coordinate system (scaled by EARTH_RADIUS_KM).
 */
export function computeGeometricLatency(
  dishPos: { x: number; y: number; z: number },
  satPos: { x: number; y: number; z: number },
  gatewayPos: { x: number; y: number; z: number },
): number {
  const dist1 = distKm(dishPos, satPos);
  const dist2 = distKm(satPos, gatewayPos);

  // Round-trip: dish → sat → gateway → sat → dish
  const rttMs = (dist1 + dist2) * 2 / SPEED_OF_LIGHT_KM_S * 1000;

  return rttMs + BASE_PROCESSING_RTT_MS;
}

/**
 * Bent-pipe RTT (ms): satellite → gateway → satellite (speed of light) plus base processing.
 * Use when there is no user terminal—only the space–ground feeder link matters.
 */
export function computeSatGatewayRTTMs(
  satPos: { x: number; y: number; z: number },
  gatewayPos: { x: number; y: number; z: number },
): number {
  const dist = distKm(satPos, gatewayPos);
  const rttMs = (2 * dist) / SPEED_OF_LIGHT_KM_S * 1000;
  return rttMs + BASE_PROCESSING_RTT_MS;
}

const DEG = Math.PI / 180;

/**
 * Extra RTT (ms) for TrollSat → Thor-7 → Tromsø RF legs (round-trip, speed of light + small hub delay).
 */
export function computeThor7RelayExtraRTTMs(
  trollSurface: { x: number; y: number; z: number },
  tromsoSurface: { x: number; y: number; z: number },
): number {
  const thor = geodeticToCartesian(THOR7_LAT_DEG * DEG, THOR7_LON_DEG * DEG, THOR7_GEO_ALT_KM, 1);
  const d1 = distKm(trollSurface, thor);
  const d2 = distKm(thor, tromsoSurface);
  const oneWayMs = ((d1 + d2) / SPEED_OF_LIGHT_KM_S) * 1000;
  return 2 * oneWayMs + 12;
}

/** Feeder RTT including Thor-7 GEO relay when the visible gateway is TrollSat. */
export function computeFeederRTTWithTrollGeoRelay(
  satPos: { x: number; y: number; z: number },
  gatewayPos: { x: number; y: number; z: number },
  gatewayName: string,
  tromsoPos: { x: number; y: number; z: number } | null,
): number {
  let ms = computeSatGatewayRTTMs(satPos, gatewayPos);
  if (gatewayName === TROLLSAT_STATION_NAME && tromsoPos) {
    ms += computeThor7RelayExtraRTTMs(gatewayPos, tromsoPos);
  }
  return ms;
}
