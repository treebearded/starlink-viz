/**
 * KSAT (Kongsberg Satellite Services) ground station locations.
 * Loads from data/ground-stations.json.
 * Falls back to embedded data if JSON file is unavailable.
 */

export interface GroundStation {
  name: string;
  lat: number;
  lon: number;
  /** operational = confirmed active; planned = approved/under construction */
  status?: 'operational' | 'planned';
}

// Embedded fallback — KSAT global ground station network
const FALLBACK_STATIONS: GroundStation[] = [
  { name: 'SvalSat, Svalbard', lat: 78.2306, lon: 15.4078, status: 'operational' },
  { name: 'Tromsø, Norway', lat: 69.662, lon: 18.9423, status: 'operational' },
  { name: 'Vardø, Norway', lat: 70.37, lon: 31.11, status: 'operational' },
  { name: 'TrollSat, Antarctica', lat: -72.0117, lon: 2.535, status: 'operational' },
  { name: 'Inuvik, Canada', lat: 68.3607, lon: -133.723, status: 'operational' },
  { name: 'Fairbanks, Alaska', lat: 64.8378, lon: -147.7164, status: 'operational' },
  { name: 'Punta Arenas, Chile', lat: -53.1638, lon: -70.9171, status: 'operational' },
  { name: 'Panama City, Panama', lat: 9.0, lon: -79.5, status: 'operational' },
  { name: 'Hawaii, USA', lat: 21.31, lon: -157.86, status: 'operational' },
  { name: 'Los Angeles, USA', lat: 33.9425, lon: -118.4081, status: 'operational' },
  { name: 'Hartebeesthoek, South Africa', lat: -25.8872, lon: 27.7075, status: 'operational' },
  { name: 'Dubai, UAE', lat: 25.27, lon: 55.3, status: 'operational' },
  { name: 'Singapore', lat: 1.3521, lon: 103.8198, status: 'operational' },
  { name: 'Mauritius', lat: -20.17, lon: 57.5, status: 'operational' },
  { name: 'Puertollano, Spain', lat: 38.687, lon: -4.1073, status: 'operational' },
  { name: 'Athens, Greece', lat: 37.9838, lon: 23.7275, status: 'operational' },
  { name: 'Bangalore, India', lat: 12.9716, lon: 77.5946, status: 'operational' },
  { name: 'Nuuk, Greenland', lat: 64.17, lon: -51.74, status: 'operational' },
  { name: 'Awarua, New Zealand', lat: -46.5294, lon: 168.3781, status: 'operational' },
  { name: 'Tokyo, Japan', lat: 35.6762, lon: 139.6503, status: 'operational' },
  { name: 'Córdoba, Argentina', lat: -31.4201, lon: -64.1888, status: 'operational' },
  { name: 'Azores, Portugal', lat: 38.72, lon: -27.22, status: 'operational' },
  { name: 'Tolhuin, Argentina', lat: -54.51, lon: -67.2, status: 'operational' },
];

function loadStations(): GroundStation[] {
  // In browser: use fallback (JSON loaded via API)
  if (typeof window !== 'undefined') return FALLBACK_STATIONS;

  // On server: try to load JSON file
  try {
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(process.cwd(), 'data/ground-stations.json');
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (data.stations && data.stations.length > 0) {
      return data.stations;
    }
  } catch {
    // Fall through to fallback
  }
  return FALLBACK_STATIONS;
}

export const GROUND_STATIONS: GroundStation[] = loadStations();

/**
 * Find the nearest ground station to a given lat/lon (in degrees).
 * Uses cosine-corrected longitude distance for accuracy at high latitudes.
 */
export function findNearestGroundStation(lat: number, lon: number): GroundStation {
  let nearest = GROUND_STATIONS[0];
  let minDist = Infinity;

  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (const gs of GROUND_STATIONS) {
    const dLat = gs.lat - lat;
    const dLon = (gs.lon - lon) * cosLat;
    const dist = dLat * dLat + dLon * dLon;
    if (dist < minDist) {
      minDist = dist;
      nearest = gs;
    }
  }

  return nearest;
}
