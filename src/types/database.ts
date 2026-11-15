/**
 * WattWatch Supabase Database Schema Interfaces
 * Aligned with supabase/schema.sql
 */

import type { ApplianceMode } from "./appliance";

export interface DeviceRow {
  device_id: string;
  device_key_hash: string;
  pairing_code: number;
  pairing_requested: boolean;
  pairing_requested_at: string | null;
  pairing_requested_by: string | null;
  pairing_failed_attempts: number;
  voltage: number;
  current: number;
  power: number;
  energy: number;
  frequency: number;
  pf: number;
  timestamp_source: string;
  updated_at_ms: number;
  updated_at: string;
}

export interface ManualLockState {
  applianceId: string;
  applianceName?: string | null;
  category?: string | null;
  baselineWatts?: number;
  tariffRate?: number;
  startedAt?: string | null;
  sessionId?: string | null;
  durationSec?: number | null;
  expiresAt?: string | null;
}

export interface DeviceOwnerRow {
  device_id: string;
  user_id: string;
  paired: boolean;
  pairing_code: number;
  initial_energy: number;
  accumulated_kwh: number;
  paired_at: string;
  active_until: string;
  manual_lock_appliance_id?: string | null;
  manual_lock_appliance_name?: string | null;
  manual_lock_category?: string | null;
  manual_lock_baseline_w?: number | null;
  manual_lock_tariff_rate?: number | null;
  manual_lock_started_at?: string | null;
  manual_lock_session_id?: string | null;
  manual_lock_duration_sec?: number | null;
  manual_lock_expires_at?: string | null;
}

export interface UserDeviceRow {
  user_id: string;
  appliance_id: string;
  name: string;
  category?: string;
  signature_watts: number;
  baseline_watts: number;
  min_watts: number;
  max_watts: number;
  monthly_cap: number;
  daily_hours?: number;
  tolerance_pct: number;
  modes?: ApplianceMode[];
  calibrated_at: string;
  updated_at: string;
}

export interface UserCalibrationRow {
  user_id: string;
  appliance_id: string;
  name: string;
  signature_watts: number;
  baseline_watts: number;
  min_watts: number;
  max_watts: number;
  samples: number[];
  calibrated_at: string;
}

export interface UserHistoryRow {
  user_id: string;
  date_key: string;
  kwh: number;
  mode: "live" | "estimated";
  updated_at: string;
}

export interface DeviceTelemetrySampleRow {
  id: number;
  device_id: string;
  recorded_at: string;
  voltage_v: number;
  current_a: number;
  power_w: number;
  energy_kwh: number;
  frequency_hz: number;
  pf: number;
}

export interface UserSessionRow {
  user_id: string;
  session_id: string;
  device_id?: string;
  appliance_id?: string;
  appliance_name?: string;
  category?: string;
  status: "active" | "grace_hold" | "completed";
  usage_kwh: number;
  cost: number;
  avg_w?: number;
  peak_w?: number;
  confidence?: number;
  tariff_rate?: number;
  disaggregation_method?: string;
  target_duration_sec?: number | null;
  completion_reason?: string | null;
  completion_notified_at?: string | null;
  started_at: string;
  last_seen_at?: string;
  ended_at?: string;
  updated_at: string;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserSettingRow {
  user_id: string;
  setting_key: string;
  setting_value: unknown;
  updated_at: string;
}
