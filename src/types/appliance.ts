/**
 * WattWatch Appliance & Calibration Types
 */

export type LoadType = "constant" | "variable";
export type MeasurementConfidence = "high" | "medium" | "low" | "unrated";

export interface ApplianceMode {
  id?: string;
  name: string;        // e.g. "Low / Browsing", "High / Gaming", "Speed 1"
  watts: number;       // net calibrated watts
  dailyHours?: number; // operating hours in this state
}

export interface ApplianceRecord {
  id: string;
  name: string;
  category?: string;
  room?: string;
  signatureWatts: number;
  baselineWatts: number;
  minWatts: number;
  maxWatts: number;
  monthlyCap: number;
  dailyHours?: number;
  tolerancePct: number;
  calibratedAt: string;
  modes?: ApplianceMode[];
}

export interface CalibrationProfile {
  name: string;
  signatureWatts: number;
  baselineWatts: number;
  minWatts: number;
  maxWatts: number;
  samples?: number[];
  calibratedAt?: string;
  confidence?: MeasurementConfidence;
  modes?: ApplianceMode[];
}

export interface UsageSession {
  sessionId: string;
  deviceId?: string;
  applianceId?: string;
  applianceName?: string;
  category?: string;
  status: "active" | "grace_hold" | "completed";
  usageKwh: number;
  cost: number;
  avgWatts?: number;
  peakWatts?: number;
  confidence?: number;
  tariffRate?: number;
  disaggregationMethod?: string;
  targetDurationSec?: number | null;
  completionReason?: string | null;
  startedAt: string;
  lastSeenAt?: string;
  endedAt?: string;
}
