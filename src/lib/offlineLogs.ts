import type { OfflineLogEntry } from "@/types";

export const OFFLINE_LOG_MIN_GAP_MS = 30_000;
export const OFFLINE_LOG_MIN_DELTA_KWH = 0.0005;
export const MAX_OFFLINE_LOGS = 30;

interface DetectOfflineLogInput {
  prevEnergy: number;
  prevTimestampMs: number;
  currentEnergy: number;
  currentTimestampMs: number;
  rate: number;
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
  rate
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

  const gapMs = currentTimestampMs - prevTimestampMs;
  if (gapMs < OFFLINE_LOG_MIN_GAP_MS) {
    return null;
  }

  const deltaKwh = currentEnergy - prevEnergy;
  if (deltaKwh < OFFLINE_LOG_MIN_DELTA_KWH) {
    return null;
  }

  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 14.83;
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
