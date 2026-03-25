'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/stores/app-store';
import {
  getSatelliteCount,
  getSatelliteName,
  getNoradId,
  getPositionsArray,
  getSatrecs,
} from '@/lib/satellites/satellite-store';
import { propagateSingle } from '@/lib/satellites/propagator';
import { geodeticToCartesian } from '@/lib/utils/coordinates';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { MIN_GS_ELEVATION_DEG } from '@/lib/config';

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

const MIN_SIN_EL = Math.sin(degToRad(MIN_GS_ELEVATION_DEG));

/** Pre-computed operational GS positions + normals */
const gsData = GROUND_STATIONS
  .filter((gs) => gs.status !== 'planned')
  .map((gs) => {
    const { x, y, z } = geodeticToCartesian(degToRad(gs.lat), degToRad(gs.lon), 0, 1);
    const len = Math.sqrt(x * x + y * y + z * z);
    return { name: gs.name, x, y, z, nx: x / len, ny: y / len, nz: z / len };
  });

interface SatStatus {
  name: string;
  noradId: string;
  altitudeKm: number | null;
  velocityKmS: number | null;
  visibleGS: string | null; // name of first visible GS, or null
  gsCount: number;          // number of GS with line-of-sight
}

export default function ConstellationPanel() {
  const [satellites, setSatellites] = useState<SatStatus[]>([]);
  const tleLastFetched = useAppStore((s) => s.tleLastFetched);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const speedup10x = useAppStore((s) => s.speedup10x);

  const computeStatus = useCallback(() => {
    const count = getSatelliteCount();
    const positions = getPositionsArray();
    const satrecs = getSatrecs();
    if (count === 0 || !positions) return;

    const now = new Date();
    const result: SatStatus[] = [];

    for (let s = 0; s < count; s++) {
      const name = getSatelliteName(s);
      const noradId = getNoradId(s);

      // Get orbital data
      const orbital = satrecs[s] ? propagateSingle(satrecs[s], now) : null;

      // Check GS visibility
      const pi = s * 3;
      const sx = positions[pi], sy = positions[pi + 1], sz = positions[pi + 2];
      let visibleGS: string | null = null;
      let gsCount = 0;

      if (!(sx === 0 && sy === 0 && sz === 0)) {
        for (const gs of gsData) {
          const dx = sx - gs.x, dy = sy - gs.y, dz = sz - gs.z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dist < 0.001) continue;
          const sinEl = (dx * gs.nx + dy * gs.ny + dz * gs.nz) / dist;
          if (sinEl > MIN_SIN_EL) {
            gsCount++;
            if (!visibleGS) visibleGS = gs.name;
          }
        }
      }

      result.push({
        name,
        noradId,
        altitudeKm: orbital?.altitudeKm ?? null,
        velocityKmS: orbital?.velocityKmS ?? null,
        visibleGS,
        gsCount,
      });
    }

    setSatellites(result);
  }, []);

  useEffect(() => {
    computeStatus();
    const interval = setInterval(computeStatus, 1000);
    return () => clearInterval(interval);
  }, [computeStatus]);

  const formatTleAge = (ts: number | null): string => {
    if (ts === null) return 'n/a';
    const sec = Math.floor((Date.now() - ts) / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return 'stale';
  };

  return (
    <div className="hud-panel p-4 w-[280px]">
      <div className="text-[10px] uppercase tracking-[0.15em] text-cyan-400/60 mb-2">
        KDA Constellation
      </div>

      {/* Status indicators */}
      <div className="flex items-center gap-3 text-[10px] text-white/50 mb-3">
        <span className={speedup10x ? 'text-yellow-400' : 'text-cyan-400/70'}>
          {speedup10x ? '10x' : '1x'}
        </span>
        <span className="text-white/20">|</span>
        <span className={formatTleAge(tleLastFetched) === 'stale' ? 'text-red-400' : ''}>
          TLE {formatTleAge(tleLastFetched)}
        </span>
        <span className="text-white/20">|</span>
        <span className="flex items-center gap-1">
          <span className={`inline-block w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-green-400' : 'bg-red-500'}`} />
          WS
        </span>
      </div>

      {/* Satellite list */}
      {satellites.length === 0 ? (
        <div className="text-[11px] text-white/30 italic">Loading satellites...</div>
      ) : (
        <div className="space-y-2">
          {satellites.map((sat, i) => (
            <div key={i} className="border border-white/5 rounded p-2">
              {/* Name + link indicator */}
              <div className="flex items-center justify-between mb-1">
                <span className="text-[12px] hud-glow-text truncate">{sat.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className={`inline-block w-2 h-2 rounded-full ${sat.gsCount > 0 ? 'bg-green-400' : 'bg-red-500/60'}`} />
                  <span className="text-[9px] text-white/40">
                    {sat.gsCount > 0 ? 'LINK' : 'NO LINK'}
                  </span>
                </div>
              </div>
              <div className="text-[9px] text-white/30 mb-1 tabular-nums">NORAD {sat.noradId}</div>

              {/* Orbital data */}
              <div className="grid grid-cols-2 gap-x-2 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-white/40">Alt</span>
                  <span className="tabular-nums text-white/60">
                    {sat.altitudeKm !== null ? `${sat.altitudeKm.toFixed(0)} km` : '---'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Vel</span>
                  <span className="tabular-nums text-white/60">
                    {sat.velocityKmS !== null ? `${sat.velocityKmS.toFixed(1)} km/s` : '---'}
                  </span>
                </div>
              </div>

              {/* Ground station info */}
              {sat.gsCount > 0 && (
                <div className="flex justify-between text-[10px] mt-1">
                  <span className="text-white/40">GS</span>
                  <span className="tabular-nums" style={{ color: '#ff9933' }}>
                    {sat.visibleGS}{sat.gsCount > 1 ? ` +${sat.gsCount - 1}` : ''}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
