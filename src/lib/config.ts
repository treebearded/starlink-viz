/**
 * Shared configuration for KDA satellite tracker.
 * Kongsberg coordinates: mission control + fiber backhaul terminus on the globe.
 */

/** Kongsberg, Norway — surface reference for mission control / network visualization */
export const DISH_LAT_DEG = parseFloat(process.env.NEXT_PUBLIC_DISH_LAT ?? '59.6689');
export const DISH_LON_DEG = parseFloat(process.env.NEXT_PUBLIC_DISH_LON ?? '9.6517');

/** Max electronic beam steering angle from boresight (degrees) */
export const MAX_STEERING_DEG = 25;

/** Minimum satellite elevation for tracking (degrees) */
export const MIN_ELEVATION_DEG = 10;

/** Earth mean radius in km */
export const EARTH_RADIUS_KM = 6371;

/** Operational altitude band (km) — KDA N3X constellation in SSO ~500-600 km */
export const MIN_OPERATIONAL_ALT_KM = 400;
export const MAX_OPERATIONAL_ALT_KM = 700;

/**
 * Single altitude band for KDA SSO satellites.
 * The N3X constellation (ARVAKER 1/2/3) operates in sun-synchronous orbit.
 */
export const SHELL_ALT_BANDS: { minInc: number; maxInc: number; minAlt: number; maxAlt: number }[] = [
  { minInc: 0, maxInc: 180, minAlt: 400, maxAlt: 700 },  // SSO — covers all KDA satellites
];

/** Minimum ground station elevation for satellite visibility (degrees) */
export const MIN_GS_ELEVATION_DEG = 5;

/** ARVAKER scanner cone base radius in globe units (must match `ScannerSwath` mesh) */
export const ARVAKER_SWATH_GLOBE_UNITS = 0.06;

/** Check if a satellite is at operational altitude */
export function isOperationalAltitude(_inclination: number, altitudeKm: number): boolean {
  return altitudeKm >= MIN_OPERATIONAL_ALT_KM && altitudeKm <= MAX_OPERATIONAL_ALT_KM;
}
