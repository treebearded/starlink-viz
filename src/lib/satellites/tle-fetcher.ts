/**
 * TLE data fetching from CelesTrak.
 */

import { celestrakFetchText } from '@/lib/satellites/celestrak-fetch';

export interface TLEData {
  name: string;
  line1: string;
  line2: string;
  inclination: number; // degrees, parsed from TLE line 2 columns 8-16
}

const CELESTRAK_URL =
  'https://celestrak.org/NORAD/elements/gp.php?NAME=ARVAKER&FORMAT=tle';

const GPS_TLE_URL = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=gps-ops&FORMAT=tle';

/** Coalesce concurrent calls (same isolate) so one cold burst hits CelesTrak once. */
let arvakerInflight: Promise<TLEData[]> | null = null;
let gpsInflight: Promise<TLEData[]> | null = null;

/**
 * Fetch TLE data from CelesTrak and parse into structured objects.
 * Fetches KDA N3X constellation satellites (ARVAKER 1, 2, 3).
 */
export function fetchTLEData(): Promise<TLEData[]> {
  if (!arvakerInflight) {
    arvakerInflight = (async () => {
      const text = await celestrakFetchText(CELESTRAK_URL);
      return parseTLEText(text);
    })().finally(() => {
      arvakerInflight = null;
    });
  }
  return arvakerInflight;
}

/** GPS operational TLE set from CelesTrak (same gentle fetch + coalescing as ARVAKER). */
export function fetchGpsTLEData(): Promise<TLEData[]> {
  if (!gpsInflight) {
    gpsInflight = (async () => {
      const text = await celestrakFetchText(GPS_TLE_URL);
      return parseTLEText(text);
    })().finally(() => {
      gpsInflight = null;
    });
  }
  return gpsInflight;
}

/**
 * Parse raw TLE text into an array of {name, line1, line2} objects.
 * TLE format: 3 lines per satellite (name, line1, line2).
 */
export function parseTLEText(text: string): TLEData[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const results: TLEData[] = [];

  for (let i = 0; i + 2 < lines.length; i += 3) {
    const name = lines[i];
    const line1 = lines[i + 1];
    const line2 = lines[i + 2];

    // Basic validation: line1 starts with '1 ', line2 starts with '2 '
    if (line1.startsWith('1 ') && line2.startsWith('2 ')) {
      const inclination = parseFloat(line2.substring(8, 16).trim());
      results.push({ name, line1, line2, inclination });
    }
  }

  return results;
}
