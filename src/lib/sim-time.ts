import { useAppStore } from '@/stores/app-store';

let anchorRealMs = Date.now();
let anchorSimMs = anchorRealMs;
let currentScale = 1;

function computeSimNow(realNowMs: number): number {
  return anchorSimMs + (realNowMs - anchorRealMs) * currentScale;
}

export function setSimulationScale(nextScale: number): void {
  const safeScale = Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 1;
  const now = Date.now();
  anchorSimMs = computeSimNow(now);
  anchorRealMs = now;
  currentScale = safeScale;
}

export function getSimulationScale(): number {
  return currentScale;
}

export function getSimulationNowMs(realNowMs: number = Date.now()): number {
  const desired = useAppStore.getState().speedup10x ? 10 : 1;
  if (desired !== currentScale) {
    setSimulationScale(desired);
  }
  return computeSimNow(realNowMs);
}

export function getSimulationDate(realNowMs: number = Date.now()): Date {
  return new Date(getSimulationNowMs(realNowMs));
}
