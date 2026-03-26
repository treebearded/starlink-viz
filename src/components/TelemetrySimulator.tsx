'use client';

import { useEffect, useRef } from 'react';
import { useTelemetryStore } from '@/stores/telemetry-store';
import { useAppStore } from '@/stores/app-store';
import { generateMockStatus } from '@/lib/telemetry/mock-data';
import type { DishStatus } from '@/lib/telemetry/types';

function applyStatusToStore(status: DishStatus): void {
  const updateStatus = useTelemetryStore.getState().updateStatus;
  const pushHistory = useTelemetryStore.getState().pushHistory;
  const currentStatus = useTelemetryStore.getState().dishStatus;

  const isDemoDevice = status.deviceId.includes('demo');
  useAppStore.getState().setDemoMode(isDemoDevice);

  updateStatus({
    ping: status.popPingLatency,
    downlink: status.downlinkThroughput,
    uplink: status.uplinkThroughput,
    snr: status.snr,
    uptime: status.uptime,
    state: status.state,
    obstructions: status.obstructionPercentTime,
    azimuth: currentStatus?.azimuth ?? 0,
    elevation: currentStatus?.elevation ?? 0,
    dropRate: status.popPingDropRate,
    gpsSats: status.gpsSats,
    antennaBoresightAz: status.boresightAzimuth,
    antennaBoresightEl: status.boresightElevation,
    deviceId: status.deviceId,
    softwareVersion: status.softwareVersion,
  });

  pushHistory({
    ping: status.popPingLatency,
    downlink: status.downlinkThroughput,
    uplink: status.uplinkThroughput,
    snr: status.snr,
  });
}

const STATUS_MS = 1000;

export default function TelemetrySimulator(): null {
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    useAppStore.getState().setWsConnected(true);

    useTelemetryStore.getState().addEvent({
      timestamp: Date.now(),
      message: 'KDA Mission Control — tracking ARVAKER constellation via TLE',
      type: 'info',
    });

    startRef.current = Date.now();

    const tick = () => {
      const start = startRef.current ?? Date.now();
      const status = generateMockStatus(Date.now() - start);
      applyStatusToStore(status);
    };

    tick();
    const id = window.setInterval(tick, STATUS_MS);
    return () => {
      window.clearInterval(id);
      useAppStore.getState().setWsConnected(false);
    };
  }, []);

  return null;
}
