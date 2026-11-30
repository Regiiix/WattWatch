import type { OfflineLogEntry } from "@/types";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";

export const OFFLINE_LOG_MIN_GAP_MS = 30_000;
export const OFFLINE_SAMPLE_OUTAGE_MIN_GAP_MS = 45_000;
export const OFFLINE_LOG_MIN_DELTA_KWH = 0.0005;
export const OFFLINE_MIN_AC_VOLTAGE_V = 10;
export const MAX_OFFLINE_LOGS = 30;

interface DetectOfflineLogInput {
  prevEnergy: number;
  prevTimestampMs: number;
  currentEnergy: number;
  currentTimestampMs: number;
  rate: number;
  minGapMs?: number;
}

export interface TelemetryOutageSample {
  recorded_at: string;
  voltage_v?: number | null;
  energy_kwh: number;
}

export interface DetectOfflineLogsFromSamplesInput {
  samples: TelemetryOutageSample[];
  rate: number;
  minGapMs?: number;
  pairedAtMs?: number;
  minReconnectedAtMs?: number;
}

export interface DetectOfflineLogsFromSamplesResult {
  entries: OfflineLogEntry[];
  latestSampleMs: number;
}

/**
 * Detects whether a paired device accumulated measurable energy while offline
 * (internet/Wi-Fi outage) between two live telemetry snapshots.
 */
export function detectOfflineEnergyLog({
  prevEnergy,
  prevTimestampMs,
  currentEnergy,
  currentTimestampMs,
  rate,
  minGapMs = OFFLINE_LOG_MIN_GAP_MS
}: DetectOfflineLogInput): OfflineLogEntry | null {
  if (
    !Number.isFinite(prevEnergy) ||
    !Number.isFinite(currentEnergy) ||
    !Number.isFinite(prevTimestampMs) ||
    !Number.isFinite(currentTimestampMs) ||
    prevEnergy <= 0 ||
    currentEnergy <= 0 ||
    prevTimestampMs <= 0 ||
    currentTimestampMs <= prevTimestampMs
  ) {
    return null;
  }

  const safeMinGapMs = Number.isFinite(minGapMs) && minGapMs > 0 ? minGapMs : OFFLINE_LOG_MIN_GAP_MS;
  const gapMs = currentTimestampMs - prevTimestampMs;
  if (gapMs < safeMinGapMs) {
    return null;
  }

  const deltaKwh = currentEnergy - prevEnergy;
  if (deltaKwh < OFFLINE_LOG_MIN_DELTA_KWH) {
    return null;
  }

  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;
  const roundedDelta = Math.round(deltaKwh * 1000) / 1000;

  return {
    id: `offline-${prevTimestampMs}-${currentTimestampMs}`,
    startedAt: new Date(prevTimestampMs).toISOString(),
    reconnectedAt: new Date(currentTimestampMs).toISOString(),
    durationSec: Math.max(1, Math.round(gapMs / 1000)),
    deltaKwh: roundedDelta,
    estimatedCost: Math.round(roundedDelta * safeRate * 100) / 100,
    startEnergy: Math.round(prevEnergy * 1000) / 1000,
    endEnergy: Math.round(currentEnergy * 1000) / 1000
  };
}

/**
 * Detects genuine hardware Wi-Fi/internet outages from server-recorded
 * `device_telemetry_samples` rows. Unlike browser-side timers, continuous
 * ~10s server samples prove the smart plug remained online while a browser tab
 * was minimized or closed, preventing false Wi-Fi outage notifications.
 */
export function detectOfflineEnergyLogsFromSamples({
  samples,
  rate,
  minGapMs = OFFLINE_SAMPLE_OUTAGE_MIN_GAP_MS,
  pairedAtMs = 0,
  minReconnectedAtMs = 0
}: DetectOfflineLogsFromSamplesInput): DetectOfflineLogsFromSamplesResult {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { entries: [], latestSampleMs: 0 };
  }

  const normalized = samples
    .map((sample) => ({
      ms: Date.parse(sample.recorded_at),
      voltage: Number(sample.voltage_v ?? 0),
      energy: Number(sample.energy_kwh)
    }))
    .filter(
      (item) =>
        Number.isFinite(item.ms) &&
        item.ms > 0 &&
        Number.isFinite(item.energy) &&
        item.energy > 0
    )
    .sort((a, b) => a.ms - b.ms);

  if (normalized.length === 0) {
    return { entries: [], latestSampleMs: 0 };
  }

  const safeMinGapMs =
    Number.isFinite(minGapMs) && minGapMs > 0 ? minGapMs : OFFLINE_SAMPLE_OUTAGE_MIN_GAP_MS;
  const safePairedAtMs = Number.isFinite(pairedAtMs) && pairedAtMs > 0 ? pairedAtMs : 0;
  const safeMinReconnectedAtMs =
    Number.isFinite(minReconnectedAtMs) && minReconnectedAtMs > 0 ? minReconnectedAtMs : 0;

  const entries: OfflineLogEntry[] = [];
  for (let i = 1; i < normalized.length; i += 1) {
    const prev = normalized[i - 1];
    const curr = normalized[i];

    if (prev.voltage < OFFLINE_MIN_AC_VOLTAGE_V || curr.voltage < OFFLINE_MIN_AC_VOLTAGE_V) {
      continue;
    }
    if (safePairedAtMs > 0 && (prev.ms < safePairedAtMs - 15_000 || curr.ms <= safePairedAtMs)) {
      continue;
    }
    if (safeMinReconnectedAtMs > 0 && curr.ms <= safeMinReconnectedAtMs) {
      continue;
    }

    const entry = detectOfflineEnergyLog({
      prevEnergy: prev.energy,
      prevTimestampMs: prev.ms,
      currentEnergy: curr.energy,
      currentTimestampMs: curr.ms,
      rate,
      minGapMs: safeMinGapMs
    });
    if (entry) {
      entries.push(entry);
    }
  }

  return {
    entries: entries.reverse().slice(0, MAX_OFFLINE_LOGS),
    latestSampleMs: normalized[normalized.length - 1].ms
  };
}

export function formatOfflineDuration(durationSec: number): string {
  const sec = Math.max(0, Math.floor(durationSec));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

export function formatOfflineTimestamp(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return "";
  const date = new Date(ms);
  const now = new Date();
  const timeStr = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (diffDays === 0) return `Today, ${timeStr}`;
  if (diffDays === 1) return `Yesterday, ${timeStr}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${timeStr}`;
}
