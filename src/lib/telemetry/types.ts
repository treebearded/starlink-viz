export interface DishStatus {
  deviceId: string;
  hardwareVersion: string;
  softwareVersion: string;
  state: string;
  uptime: number;
  snr: number;
  downlinkThroughput: number;
  uplinkThroughput: number;
  popPingLatency: number;
  popPingDropRate: number;
  obstructionPercentTime: number;
  boresightAzimuth: number;
  boresightElevation: number;
  gpsSats: number;
  alerts: string[];
}

export interface DishHistory {
  pingLatency: number[];
  downlinkThroughput: number[];
  uplinkThroughput: number[];
  snr: number[];
}

export interface WSMessage {
  type: 'status' | 'history' | 'handoff' | 'event';
  data: DishStatus | DishHistory | HandoffEvent | EventLogEntry;
  timestamp: number;
}

export interface HandoffEvent {
  previousAzimuth: number;
  previousElevation: number;
  newAzimuth: number;
  newElevation: number;
}

export interface EventLogEntry {
  timestamp: number;
  message: string;
  type: 'info' | 'warning' | 'error' | 'handoff';
}
