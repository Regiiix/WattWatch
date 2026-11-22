/**
 * Pure utilities for Timed Manual Lock Mode durations, countdown formatting,
 * end-time previews, and completion notifications.
 */

export interface ManualLockDurationPreset {
  id: string;
  label: string;
  shortLabel: string;
  durationSec: number | null;
  hint: string;
}

export const MIN_MANUAL_LOCK_HOURS = 1 / 60;
export const MAX_MANUAL_LOCK_HOURS = 72;
export const MIN_MANUAL_LOCK_MINUTES = 1;
export const MAX_MANUAL_LOCK_MINUTES = MAX_MANUAL_LOCK_HOURS * 60;
export const MIN_MANUAL_LOCK_SECONDS = 60;
export const MAX_MANUAL_LOCK_SECONDS = MAX_MANUAL_LOCK_HOURS * 3600;

export const MANUAL_LOCK_DURATION_PRESETS: ManualLockDurationPreset[] = [
  {
    id: "unlimited",
    label: "No Limit",
    shortLabel: "No limit",
    durationSec: null,
    hint: "Tracks until unlocked or unplugged"
  },
  {
    id: "5m",
    label: "5 min",
    shortLabel: "5m",
    durationSec: 5 * 60,
    hint: "Quick spot test"
  },
  {
    id: "15m",
    label: "15 min",
    shortLabel: "15m",
    durationSec: 15 * 60,
    hint: "Short appliance test"
  },
  {
    id: "30m",
    label: "30 min",
    shortLabel: "30m",
    durationSec: 30 * 60,
    hint: "Half-hour check"
  },
  {
    id: "1h",
    label: "1 hr",
    shortLabel: "1h",
    durationSec: 3600,
    hint: "Quick appliance check"
  },
  {
    id: "2h",
    label: "2 hrs",
    shortLabel: "2h",
    durationSec: 2 * 3600,
    hint: "Short run test"
  },
  {
    id: "4h",
    label: "4 hrs",
    shortLabel: "4h",
    durationSec: 4 * 3600,
    hint: "Half-day test"
  },
  {
    id: "8h",
    label: "8 hrs",
    shortLabel: "8h",
    durationSec: 8 * 3600,
    hint: "Overnight sleep test"
  },
  {
    id: "12h",
    label: "12 hrs",
    shortLabel: "12h",
    durationSec: 12 * 3600,
    hint: "Half-day full run"
  },
  {
    id: "24h",
    label: "24 hrs",
    shortLabel: "24h",
    durationSec: 24 * 3600,
    hint: "Full-day audit"
  }
];

export function clampManualLockHours(hours: number): number {
  if (!Number.isFinite(hours) || Number.isNaN(hours)) {
    return 1;
  }
  return Math.min(MAX_MANUAL_LOCK_HOURS, Math.max(MIN_MANUAL_LOCK_HOURS, hours));
}

export function clampManualLockMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || Number.isNaN(minutes)) {
    return 15;
  }
  return Math.min(MAX_MANUAL_LOCK_MINUTES, Math.max(MIN_MANUAL_LOCK_MINUTES, Math.round(minutes)));
}

export function minutesToLockSeconds(minutes: number | null | undefined): number | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const clampedMins = clampManualLockMinutes(minutes);
  return Math.min(MAX_MANUAL_LOCK_SECONDS, Math.max(MIN_MANUAL_LOCK_SECONDS, clampedMins * 60));
}

export function hoursToLockSeconds(hours: number | null | undefined): number | null {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) {
    return null;
  }
  const clampedHours = clampManualLockHours(hours);
  const seconds = Math.round(clampedHours * 3600);
  return Math.min(MAX_MANUAL_LOCK_SECONDS, Math.max(MIN_MANUAL_LOCK_SECONDS, seconds));
}

export function sanitizeDurationSeconds(durationSec: number | null | undefined): number | null {
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  return Math.min(MAX_MANUAL_LOCK_SECONDS, Math.max(MIN_MANUAL_LOCK_SECONDS, Math.round(durationSec)));
}

export function formatLockDurationLabel(durationSec: number | null | undefined): string {
  const safe = sanitizeDurationSeconds(durationSec);
  if (safe === null) return "No Limit";

  const totalMinutes = Math.round(safe / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = safe / 3600;
  if (Math.abs(hours - Math.round(hours)) < 0.02) {
    const rounded = Math.round(hours);
    return rounded === 1 ? "1 hr" : `${rounded} hrs`;
  }
  const wholeHours = Math.floor(safe / 3600);
  const remMins = Math.round((safe % 3600) / 60);
  if (remMins === 0) return wholeHours === 1 ? "1 hr" : `${wholeHours} hrs`;
  return `${wholeHours}h ${remMins}m`;
}

export function formatRemainingCountdown(expiresAtMs: number | null | undefined, nowMs = Date.now()): string {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return "";
  const remainingSec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  if (remainingSec <= 0) return "Finalizing...";

  const hours = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;

  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m left` : `${hours}h left`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, "0")}s left`;
  }
  return `${secs}s left`;
}

export function formatLockEndClock(expiresAtMs: number | null | undefined, nowMs = Date.now()): string {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return "";
  const endDate = new Date(expiresAtMs);
  const startDay = new Date(nowMs);
  const sameDay =
    endDate.getFullYear() === startDay.getFullYear() &&
    endDate.getMonth() === startDay.getMonth() &&
    endDate.getDate() === startDay.getDate();

  const tomorrow = new Date(startDay);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    endDate.getFullYear() === tomorrow.getFullYear() &&
    endDate.getMonth() === tomorrow.getMonth() &&
    endDate.getDate() === tomorrow.getDate();

  const timeText = endDate.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit"
  });

  if (sameDay) return `Ends Today ${timeText}`;
  if (isTomorrow) return `Ends Tomorrow ${timeText}`;
  const dayText = endDate.toLocaleDateString([], { month: "short", day: "numeric" });
  return `Ends ${dayText} ${timeText}`;
}

export function computeTimerProgressPct(
  startedAtMs: number | null | undefined,
  expiresAtMs: number | null | undefined,
  nowMs = Date.now(),
  durationSec?: number | null
): number {
  if (!expiresAtMs || !Number.isFinite(expiresAtMs)) return 0;
  const totalMs =
    startedAtMs && expiresAtMs > startedAtMs
      ? expiresAtMs - startedAtMs
      : durationSec && durationSec > 0
        ? durationSec * 1000
        : 0;
  if (totalMs <= 0) return 0;
  const elapsedMs = Math.max(0, Math.min(totalMs, nowMs - (expiresAtMs - totalMs)));
  return Math.round((elapsedMs / totalMs) * 1000) / 10;
}

export function formatNotificationEnergy(usageKwh: number): string {
  const kwh = Number(usageKwh || 0);
  if (kwh > 0 && kwh < 0.01) {
    return `${(kwh * 1000).toFixed(1)} Wh`;
  }
  return `${kwh.toFixed(3)} kWh`;
}

export function buildCompletionNotificationCopy(params: {
  applianceName: string;
  usageKwh: number;
  cost: number;
  targetDurationSec?: number | null;
  completionReason?: string | null;
}): { title: string; body: string } {
  const name = params.applianceName?.trim() || "Locked Appliance";
  const energyText = formatNotificationEnergy(params.usageKwh);
  const costText = `\u20B1${Number(params.cost || 0).toFixed(2)}`;
  const durLabel = params.targetDurationSec ? formatLockDurationLabel(params.targetDurationSec) : "";

  if (params.completionReason === "unplugged") {
    return {
      title: "Manual Lock Stopped",
      body: `${name} went idle/off \u00B7 ${energyText} (${costText}).`
    };
  }

  return {
    title: durLabel ? `${durLabel} Test Complete` : "Test Complete",
    body: `${name} \u00B7 ${energyText} (${costText})\nAuto Detect restored.`
  };
}

export interface CompletedLockAlert {
  sessionId: string;
  applianceId?: string | null;
  applianceName: string;
  usageKwh: number;
  cost: number;
  durationMs: number;
  targetDurationSec?: number | null;
  completionReason?: string | null;
  endedAt: string;
  title: string;
  body: string;
}
