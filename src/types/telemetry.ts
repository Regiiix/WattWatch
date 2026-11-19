/**
 * WattWatch Telemetry Types
 */

export interface TelemetryReading {
  voltage: number;
  current: number;
  power: number;
  energy: number;
  frequency: number;
  pf: number;
  timestamp: number;
}

export interface SparklineHistory {
  voltage: number[];
  current: number[];
  power: number[];
}

export interface DeviceIngestPayload {
  deviceId: string;
  deviceKey: string;
  voltage: number;
  current: number;
  power: number;
  energy: number;
  frequency?: number;
  pf?: number;
  pairingCode?: number;
  updatedAt?: number;
  timestampSource?: string;
}

export interface IngestResponse {
  ok: boolean;
  deviceId: string;
  hasPairedUser: boolean;
  updatedAt?: string;
}

export interface PairDevicePayload {
  deviceId: string;
  pairingCode: number;
}

export interface PairDeviceResponse {
  paired: boolean;
  deviceId: string;
}

export interface OfflineLogEntry {
  id: string;
  startedAt: string;
  reconnectedAt: string;
  durationSec: number;
  deltaKwh: number;
  estimatedCost: number;
  startEnergy: number;
  endEnergy: number;
}
