/**
 * Synthetic AIS-like vessel fleet for demo mode (ocean traffic, not real AIS).
 */

import { geodeticToCartesian } from '@/lib/utils/coordinates';

export interface DemoShip {
  id: string;
  mmsi: string;
  name: string;
  latRad: number;
  lonRad: number;
  /** Heading from north, radians */
  hdgRad: number;
  /** Approximate knots for dead reckoning */
  speedKnots: number;
}

type LonBox = { lat0: number; lat1: number; lon0: number; lon1: number };

/** High-latitude sea boxes (degrees). ~45% of new spawns use these. */
const ARCTIC_OCEAN_REGIONS: LonBox[] = [
  { lat0: 62, lat1: 72, lon0: -12, lon1: 8 }, // Norwegian / Greenland seas
  { lat0: 70, lat1: 80, lon0: -8, lon1: 38 }, // Barents / west Kara approaches
  { lat0: 68, lat1: 76, lon0: 40, lon1: 78 }, // Barents–Kara sea (offshore lanes)
  { lat0: 58, lat1: 67, lon0: -48, lon1: -32 }, // Labrador Sea / Davis Strait approaches
  { lat0: 72, lat1: 80, lon0: -95, lon1: -75 }, // Baffin Bay (open water)
  { lat0: 68, lat1: 76, lon0: -172, lon1: -158 }, // Chukchi / Beaufort (offshore)
  { lat0: 64, lat1: 72, lon0: -52, lon1: -38 }, // SE Greenland sea
];

/** Mid/low latitude ocean boxes — kept away from known archipelagos where possible. */
const OTHER_OCEAN_REGIONS: LonBox[] = [
  { lat0: 50, lat1: 62, lon0: -42, lon1: -18 }, // N Atlantic central
  { lat0: 35, lat1: 48, lon0: -62, lon1: -42 }, // W Atlantic offshore
  { lat0: 15, lat1: 24, lon0: -78, lon1: -65 }, // Lucayas basin (open AtlanticCaribbean gap)
  { lat0: -6, lat1: 8, lon0: -38, lon1: -12 }, // Equatorial Atlantic
  { lat0: -42, lat1: -28, lon0: 12, lon1: 55 }, // S Indian Ocean
  { lat0: -48, lat1: -36, lon0: 145, lon1: 160 }, // SW Pacific (Tasman gap, not over AU)
  { lat0: 22, lat1: 42, lon0: 135, lon1: 160 }, // NW Pacific offshore
  { lat0: 48, lat1: 58, lon0: -172, lon1: -150 }, // Gulf of Alaska / NO Pacific
  { lat0: -12, lat1: 8, lon0: 125, lon1: 145 }, // West of Philippines (open)
];

/** Coarse land masks — reject spawns / block drift onto continents & large islands. */
const LAND_MASKS: LonBox[] = [
  { lat0: -45, lat1: -10, lon0: 112, lon1: 154 }, // Australia
  { lat0: -47, lat1: -34, lon0: 165, lon1: 180 },
  { lat0: -47, lat1: -34, lon0: -180, lon1: -165 }, // NZ
  { lat0: 60, lat1: 83, lon0: -73, lon1: -12 }, // Greenland
  { lat0: 63.2, lat1: 66.8, lon0: -24.5, lon1: -13.5 }, // Iceland
  { lat0: -26, lat1: -12, lon0: 43, lon1: 51 }, // Madagascar
  { lat0: 49, lat1: 61, lon0: -11, lon1: 3 }, // UK + Ireland
  { lat0: 30, lat1: 46, lon0: 128, lon1: 146 }, // Japan
  { lat0: 17, lat1: 21, lon0: -85, lon1: -74 }, // Cuba / Jamaica area
  { lat0: 17, lat1: 20, lon0: -74, lon1: -68 }, // Hispaniola / PR
  { lat0: 24, lat1: 50, lon0: -125, lon1: -66 }, // CONUS (keeps Atlantic boxes honest)
  { lat0: 40, lat1: 45, lon0: -10, lon1: 5 }, // Iberia / western Med coast
  { lat0: 36, lat1: 47, lon0: 6, lon1: 19 }, // Italy / Adriatic hinterland
  { lat0: 5, lat1: 36, lon0: 68, lon1: 90 }, // Indian subcontinent
  { lat0: 2, lat1: 25, lon0: 95, lon1: 107 }, // SE Asia mainland
  { lat0: -55, lat1: -21, lon0: -74, lon1: -34 }, // Southern South America
];

const ARCTIC_SPAWN_FRACTION = 0.46;

function wrapLonDeg(lon: number): number {
  let l = lon;
  while (l > 180) l -= 360;
  while (l < -180) l += 360;
  return l;
}

export function isLikelyLandLatLonDeg(latDeg: number, lonDeg: number): boolean {
  const lon = wrapLonDeg(lonDeg);
  for (const b of LAND_MASKS) {
    if (latDeg >= b.lat0 && latDeg <= b.lat1 && lon >= b.lon0 && lon <= b.lon1) return true;
  }
  return false;
}

function pickOceanRegion(rnd: () => number): LonBox {
  const arctic = rnd() < ARCTIC_SPAWN_FRACTION;
  const pool = arctic ? ARCTIC_OCEAN_REGIONS : OTHER_OCEAN_REGIONS;
  return pool[Math.floor(rnd() * pool.length)];
}

function sampleLonLatInRegion(r: LonBox, rnd: () => number): { latDeg: number; lonDeg: number } {
  return {
    latDeg: r.lat0 + rnd() * (r.lat1 - r.lat0),
    lonDeg: r.lon0 + rnd() * (r.lon1 - r.lon0),
  };
}

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function wrapLonRad(lon: number): number {
  let l = lon;
  while (l > Math.PI) l -= 2 * Math.PI;
  while (l < -Math.PI) l += 2 * Math.PI;
  return l;
}

function clampLatRad(lat: number): number {
  return Math.max(-1.35, Math.min(1.35, lat));
}

const SHIP_NAMES = [
  'Nordlys',
  'Pacific Runner',
  'Baltic Star',
  'Arctic Trader',
  'Southern Cross',
  'Blue Horizon',
  'Sea Falcon',
  'Wave Crest',
  'Polar Route',
  'Ocean Swift',
];

/**
 * Half-angle (rad) of the scanner cone matching ScannerSwath mesh (base radius / slant in globe units).
 */
export function scannerConeHalfAngle(satRadius: number, coneBaseRadius: number): number {
  const slant = Math.max(0.001, satRadius - 1);
  return Math.atan2(coneBaseRadius, slant);
}

/**
 * Ray sat → ship vs Earth as a sphere of radius `earthRadius` (globe units, 1 = surface).
 * False if the segment hits the sphere strictly before the ship (through-planet / over-the-horizon).
 */
export function hasLineOfSightToShip(
  sat: { x: number; y: number; z: number },
  ship: { x: number; y: number; z: number },
  earthRadius = 1
): boolean {
  const sx = sat.x,
    sy = sat.y,
    sz = sat.z;
  const dx = ship.x - sx,
    dy = ship.y - sy,
    dz = ship.z - sz;
  const d = Math.hypot(dx, dy, dz);
  if (d < 1e-9) return true;

  const SdotD = (sx * dx + sy * dy + sz * dz) / d;
  const S2 = sx * sx + sy * sy + sz * sz;
  const c = S2 - earthRadius * earthRadius;
  const b = 2 * SdotD;
  const disc = Math.max(0, b * b - 4 * c);
  const s = Math.sqrt(disc);
  const t0 = (-b - s) * 0.5;
  const t1 = (-b + s) * 0.5;
  const eps = 1e-3;

  for (const t of [t0, t1]) {
    if (t > eps && t < d - eps) return false;
  }
  return true;
}

/** Half-angle (rad) from nadir toward ship: matches the 3D cone in ScannerSwath. */
export function angleFromNadirRad(
  sat: { x: number; y: number; z: number },
  ship: { x: number; y: number; z: number }
): number {
  const slen = Math.hypot(sat.x, sat.y, sat.z);
  if (slen < 1e-9) return Math.PI;
  const nx = -sat.x / slen,
    ny = -sat.y / slen,
    nz = -sat.z / slen;
  const dx = ship.x - sat.x,
    dy = ship.y - sat.y,
    dz = ship.z - sat.z;
  const dlen = Math.hypot(dx, dy, dz);
  if (dlen < 1e-9) return 0;
  const vx = dx / dlen,
    vy = dy / dlen,
    vz = dz / dlen;
  const cosA = nx * vx + ny * vy + nz * vz;
  return Math.acos(Math.min(1, Math.max(-1, cosA)));
}

/**
 * True only if the ship is inside the ARVAKER cone **and** the sat→ship ray does not intersect
 * the Earth before the ship (no detections through the planet). Uses nadir angle, not only
 * subsatellite great-circle angle, so limb / antipodal geometry cannot satisfy the cone via LOS alone.
 */
export function isShipInArvakerFootprint(
  sat: { x: number; y: number; z: number },
  ship: { x: number; y: number; z: number },
  coneBaseRadius: number
): boolean {
  if (!hasLineOfSightToShip(sat, ship, 1)) return false;
  const slen = Math.hypot(sat.x, sat.y, sat.z);
  if (slen < 1e-6) return false;
  const half = scannerConeHalfAngle(slen, coneBaseRadius);
  return angleFromNadirRad(sat, ship) <= half + 1e-9;
}

export function formatLatLonDeg(latRad: number, lonRad: number): string {
  const lat = latRad * R2D;
  const lon = lonRad * R2D;
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns} ${Math.abs(lon).toFixed(2)}°${ew}`;
}

/** SOG (kn) and true course (0–360°) from two fixes on the sphere. */
export function estimateSogAndCourseDeg(
  lat0: number,
  lon0: number,
  t0Ms: number,
  lat1: number,
  lon1: number,
  t1Ms: number
): { sogKn: number; courseDeg: number } | null {
  const dtSec = (t1Ms - t0Ms) / 1000;
  if (dtSec < 1.5) return null;
  const R = 6371000;
  const dLat = lat1 - lat0;
  const dLon = lon1 - lon0;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat0) * Math.cos(lat1) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  const distM = R * c;
  const mps = distM / dtSec;
  const sogKn = mps / 0.514444;
  const y = Math.sin(dLon) * Math.cos(lat1);
  const x = Math.cos(lat0) * Math.sin(lat1) - Math.sin(lat0) * Math.cos(lat1) * Math.cos(dLon);
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  brng = (brng + 360) % 360;
  return { sogKn, courseDeg: brng };
}

export function createDemoFleet(count: number, seed = 0xa7ba6e12): DemoShip[] {
  const rnd = mulberry32(seed);
  const ships: DemoShip[] = [];
  for (let i = 0; i < count; i++) {
    let latDeg = 0;
    let lonDeg = 0;
    for (let attempt = 0; attempt < 48; attempt++) {
      const r = pickOceanRegion(rnd);
      const p = sampleLonLatInRegion(r, rnd);
      latDeg = p.latDeg;
      lonDeg = p.lonDeg;
      if (!isLikelyLandLatLonDeg(latDeg, lonDeg)) break;
    }
    const mmsi = `${300000000 + ((i * 7919 + seed) % 99999999)}`;
    ships.push({
      id: `demo-ship-${i}`,
      mmsi,
      name: `${SHIP_NAMES[i % SHIP_NAMES.length]} ${(i % 90) + 10}`,
      latRad: latDeg * D2R,
      lonRad: lonDeg * D2R,
      hdgRad: rnd() * Math.PI * 2,
      speedKnots: 8 + rnd() * 18,
    });
  }
  return ships;
}

/**
 * Advance positions with simple flat-Earth-ish dead reckoning (good enough for globe demo).
 */
export function advanceDemoFleet(ships: DemoShip[], dtSec: number): void {
  const knotsToDegLatPerSec = 1 / 3600 / 60;
  for (const s of ships) {
    const prevLat = s.latRad;
    const prevLon = s.lonRad;
    const cosLat = Math.max(0.2, Math.cos(s.latRad));
    const kn = s.speedKnots;
    const dLat = kn * Math.cos(s.hdgRad) * knotsToDegLatPerSec * dtSec;
    const dLon = ((kn * Math.sin(s.hdgRad)) / cosLat) * knotsToDegLatPerSec * dtSec;
    s.latRad = clampLatRad(s.latRad + dLat * D2R);
    s.lonRad = wrapLonRad(s.lonRad + dLon * D2R);
    const latD = s.latRad * R2D;
    const lonD = s.lonRad * R2D;
    if (isLikelyLandLatLonDeg(latD, lonD)) {
      s.latRad = prevLat;
      s.lonRad = prevLon;
      s.hdgRad += (Math.PI / 2) * (Math.random() < 0.5 ? 1 : -1);
      if (Math.random() < 0.2) s.hdgRad += (Math.random() - 0.5) * 0.6;
    }
    if (Math.random() < 0.002 * dtSec) {
      s.hdgRad += (Math.random() - 0.5) * 0.4;
    }
  }
}

export function shipSurfacePosition(ship: DemoShip, altKm = 0.02): { x: number; y: number; z: number } {
  return geodeticToCartesian(ship.latRad, ship.lonRad, altKm, 1);
}
