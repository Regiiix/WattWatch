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
  applianceId?: string;
  applianceName?: string;
  status: "active" | "completed";
  usageKwh: number;
  cost: number;
  startedAt: string;
  endedAt?: string;
}
