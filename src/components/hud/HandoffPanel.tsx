'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAppStore } from '@/stores/app-store';
import { useTelemetryStore } from '@/stores/telemetry-store';
import { getFullCatalog } from '@/lib/satellites/satellite-store';
import { GROUND_STATIONS } from '@/lib/satellites/ground-stations';
import { isOperationalAltitude } from '@/lib/config';

const GS_COUNT = GROUND_STATIONS.length;

function formatTleAge(timestamp: number | null): string {
  if (timestamp === null) return 'n/a';
  const ageMs = Date.now() - timestamp;
  const ageSec = Math.floor(ageMs / 1000);
  if (ageSec < 60) return `${ageSec}s ago`;
  const ageMin = Math.floor(ageSec / 60);
  if (ageMin < 60) return `${ageMin}m ago`;
  const ageHr = Math.floor(ageMin / 60);
  if (ageHr < 24) return `${ageHr}h ago`;
  return 'stale';
}

export default function HandoffPanel() {
  const speedup10x = useAppStore((s) => s.speedup10x);
  const tleLastFetched = useAppStore((s) => s.tleLastFetched);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const events = useTelemetryStore((s) => s.events);
  const connectCount = useTelemetryStore((s) => s.simulatedGatewayConnectCount);
  const totalDataMb = useTelemetryStore((s) => s.simulatedCollectedDataMb);
  const lastConnectTime = useTelemetryStore((s) => s.lastSimulatedGatewayConnectAt);

  const darkVesselDetectedCount = useMemo(
    () => events.filter((e) => e.message.startsWith('ARVAKER: Dark vessel detected')).length,
    [events]
  );

  const formatCollectedData = (mb: number): string => {
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${mb.toFixed(1)} MB`;
  };

  const [totalSats, setTotalSats] = useState(0);
  const [totalOps, setTotalOps] = useState(0);
  const [tleAge, setTleAge] = useState(() => formatTleAge(tleLastFetched));

  const computeStats = useCallback(() => {
    const { count, inclinations, altitudes } = getFullCatalog();
    if (!inclinations || !altitudes || count === 0) return;

    let ops = 0;
    for (let i = 0; i < count; i++) {
      if (isOperationalAltitude(inclinations[i], altitudes[i])) ops++;
    }
    setTotalSats(count);
    setTotalOps(ops);
  }, []);

  // Recompute stats every 10s, refresh TLE age every 1s
  useEffect(() => {
    computeStats();
    const statsInterval = setInterval(computeStats, 10000);
    const ageInterval = setInterval(() => {
      setTleAge(formatTleAge(useAppStore.getState().tleLastFetched));
    }, 1000);
    return () => { clearInterval(statsInterval); clearInterval(ageInterval); };
  }, [computeStats]);

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString('en-US', { hour12: false });
  };

  return (
    <div className="hud-panel p-4 w-[280px]">
      <div className="text-[10px] uppercase tracking-[0.15em] text-cyan-400/60 mb-2">
        KDA Network
      </div>

      {/* Connection health indicators */}
      <div className="flex items-center gap-3 text-[10px] text-white/50 mb-2">
        <span className={speedup10x ? 'text-yellow-400' : 'text-cyan-400/70'} title={speedup10x ? 'Simulation speed set to 10x' : 'Simulation speed set to 1x'}>
          {speedup10x ? '10x' : '1x'}
        </span>
        <span className="text-white/20">|</span>
        <span className={tleAge === 'stale' ? 'text-red-400' : ''} title="Age of Two-Line Element orbital data">
          TLE {tleAge}
        </span>
        <span className="text-white/20">|</span>
        <span className="flex items-center gap-1" title={wsConnected ? 'WebSocket connected to server' : 'WebSocket disconnected'}>
          <span className={`inline-block w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-green-400' : 'bg-red-500'}`} />
          WS
        </span>
      </div>

      {/* Satellite stats */}
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-[10px] text-white/50">Satellites</span>
        <span className="text-[10px] tabular-nums text-white/60">
          <span className="text-cyan-400">{totalOps}</span>
          <span className="text-white/30"> operational</span>
          <span className="text-white/20"> / </span>
          <span className="text-white/40">{totalSats} tracked</span>
        </span>
      </div>

      <hr className="hud-divider my-2" />

      {/* Ground stations */}
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-[10px] text-white/50">KSAT Stations</span>
        <span className="text-[10px] tabular-nums text-white/60">
          <span style={{ color: '#ff9933' }}>{GS_COUNT}</span>
          <span className="text-white/30"> worldwide</span>
        </span>
      </div>

      <hr className="hud-divider my-2" />

      {/* Collected data stats */}
      <div className="flex items-center gap-2 mb-1.5">
        <div className="text-[10px] uppercase tracking-[0.15em] text-cyan-400/60">
          Collected data
        </div>
      </div>

      <div className="flex justify-between items-baseline mb-1">
        <span className="text-[11px] text-white/50">Total data</span>
        <span className="text-[11px] tabular-nums text-cyan-300">
          {formatCollectedData(totalDataMb)}
        </span>
      </div>
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-[11px] text-white/50">Last GS connect</span>
        <span className="text-[11px] tabular-nums text-white/60">
          {lastConnectTime ? formatTime(lastConnectTime) : '---'}
        </span>
      </div>
      <div
        className="flex justify-between items-baseline mb-1"
        title="Each increment is a satellite–ground station link appearing (AOS), with a random 50–100 MB payload."
      >
        <span className="text-[11px] text-white/50">Count</span>
        <span className="text-[11px] tabular-nums text-white/60">{connectCount}</span>
      </div>
      <div className="flex justify-between items-baseline">
        <span className="text-[11px] text-white/50">Dark vessels detected</span>
        <span className="text-[11px] tabular-nums text-white/60">{darkVesselDetectedCount}</span>
      </div>
    </div>
  );
}
