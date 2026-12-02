"use client";

import React, { useEffect, useMemo, useRef } from "react";
import type { ApplianceRecord, UsageSession } from "@/types";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import {
  formatLockDurationLabel,
  formatNotificationEnergy,
  type CompletedLockAlert
} from "@/lib/manualLockTimer";
import { formatKwh, formatPhp, formatWatts } from "@/lib/formatters";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "@/lib/solecoTariff";
import {
  CheckIcon,
  ClockIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  XIcon,
  ZapIcon,
  getApplianceIcon
} from "@/components/ui/icons";

export interface ManualLockResultModalProps {
  isOpen: boolean;
  session: UsageSession | null;
  alert: CompletedLockAlert | null;
  matchedAppliance?: ApplianceRecord | null;
  defaultRate?: number;
  onClose: () => void;
  onDoneAndDismiss: (sessionId: string) => void;
  onTestAgain?: (appliance: ApplianceRecord, targetDurationSec: number | null) => void;
  onViewHistory?: () => void;
}

function formatDurationReadable(durationMs: number): string {
  const totalSec = Math.max(0, Math.round(durationMs / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  return secs > 0 ? `${mins}m ${String(secs).padStart(2, "0")}s` : `${mins}m`;
}

function formatTestWindow(startMs: number | null, endMs: number | null): string {
  if (!endMs || !Number.isFinite(endMs)) return "Just completed";
  const endDate = new Date(endMs);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEndDay = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfEndDay) / 86_400_000);

  const dayPrefix =
    diffDays === 0
      ? "Today"
      : diffDays === 1
      ? "Yesterday"
      : endDate.toLocaleDateString([], { month: "short", day: "numeric" });
  const endTime = endDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  if (startMs && Number.isFinite(startMs) && startMs <= endMs) {
    const startTime = new Date(startMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return `${dayPrefix}, ${startTime} – ${endTime}`;
  }
  return `${dayPrefix}, ended ${endTime}`;
}

export const ManualLockResultModal: React.FC<ManualLockResultModalProps> = ({
  isOpen,
  session,
  alert,
  matchedAppliance = null,
  defaultRate = DEFAULT_SOLECO_FALLBACK_RATE,
  onClose,
  onDoneAndDismiss,
  onTestAgain,
  onViewHistory
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen && Boolean(session || alert), dialogRef);
  const resolved = useMemo(() => {
    const sessionId = session?.sessionId ?? alert?.sessionId ?? "";
    const applianceName =
      session?.applianceName || alert?.applianceName || matchedAppliance?.name || "Locked Appliance";
    const category = session?.category || matchedAppliance?.category;
    const usageKwh = Number(session?.usageKwh ?? alert?.usageKwh ?? 0);
    const cost = Number(session?.cost ?? alert?.cost ?? 0);
    const appliedRate =
      session?.tariffRate && session.tariffRate > 0 ? session.tariffRate : defaultRate;
    const targetDurationSec = session?.targetDurationSec ?? alert?.targetDurationSec ?? null;
    const completionReason = session?.completionReason ?? alert?.completionReason ?? "timer_completed";
    const endIso = session?.endedAt || session?.lastSeenAt || alert?.endedAt || null;
    const endMs = endIso ? Date.parse(endIso) : NaN;
    const startMs = session?.startedAt
      ? Date.parse(session.startedAt)
      : Number.isFinite(endMs) && alert?.durationMs
      ? endMs - alert.durationMs
      : NaN;
    const durationMs =
      Number.isFinite(startMs) && Number.isFinite(endMs)
        ? Math.max(0, endMs - startMs)
        : alert?.durationMs ?? 0;

    return {
      sessionId,
      applianceName,
      category,
      usageKwh,
      cost,
      appliedRate,
      targetDurationSec,
      completionReason,
      avgWatts: session?.avgWatts ?? null,
      peakWatts: session?.peakWatts ?? null,
      startMs: Number.isFinite(startMs) ? startMs : null,
      endMs: Number.isFinite(endMs) ? endMs : null,
      durationMs
    };
  }, [session, alert, matchedAppliance, defaultRate]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || (!session && !alert)) return null;

  const isUnplugged = resolved.completionReason === "unplugged";
  const targetLabel = resolved.targetDurationSec
    ? formatLockDurationLabel(resolved.targetDurationSec)
    : "No Limit";
  const headerBadge = isUnplugged
    ? "Stopped · Idle or Unplugged"
    : resolved.targetDurationSec
    ? `${targetLabel} Timer Complete`
    : "Manual Lock Complete";
  const energyBadge = formatNotificationEnergy(resolved.usageKwh);
  const windowLabel = formatTestWindow(resolved.startMs, resolved.endMs);
  const profileWatts = matchedAppliance?.signatureWatts ?? null;
  const profileDelta =
    profileWatts !== null && resolved.avgWatts !== null && resolved.avgWatts > 0
      ? resolved.avgWatts - profileWatts
      : null;

  return (
    <div
      className="dialog-backdrop modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-xs animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-lock-result-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dialog-box modal-content ww-modal-shell !p-0 w-full max-w-md rounded-2xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl overflow-hidden flex flex-col"
        style={{ maxHeight: "min(calc(var(--ww-vvh, 100dvh) - 20px), 680px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="ww-modal-header px-4 sm:px-5 pt-3.5 pb-3 border-b border-[var(--border)] bg-[var(--bg-subtle)] shrink-0">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                {getApplianceIcon(resolved.applianceName, 17, "", resolved.category)}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 max-w-full truncate">
                  <CheckIcon size={10} className="shrink-0" />
                  <span className="truncate">{headerBadge}</span>
                </span>
                <h2
                  id="manual-lock-result-title"
                  className="text-sm sm:text-base font-bold text-[var(--text-heading)] tracking-tight leading-snug truncate"
                >
                  {resolved.applianceName}
                </h2>
                <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  {windowLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close test result modal"
              className="touch-target rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] shrink-0"
            >
              <XIcon size={17} />
            </button>
          </div>
        </div>

        {/* ── Body ── */}
        <div className="ww-modal-body px-4 sm:px-5 py-4 space-y-3.5">
          {/* Primary Totals: Cost & Energy */}
          <div className="grid grid-cols-2 gap-2.5 min-w-0">
            <div className="p-3 sm:p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 min-w-0 flex flex-col justify-between">
              <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 block truncate">
                Total Cost
              </span>
              <strong className="text-xl sm:text-2xl font-mono font-black tabular-nums text-[var(--text-heading)] mt-1 block truncate">
                {formatPhp(resolved.cost)}
              </strong>
              <span className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 block truncate">
                @ ₱{resolved.appliedRate.toFixed(2)}/kWh
              </span>
            </div>

            <div className="p-3 sm:p-3.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] min-w-0 flex flex-col justify-between">
              <span className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block truncate">
                Energy Used
              </span>
              <strong className="text-lg sm:text-2xl font-mono font-black tabular-nums text-[var(--text-heading)] mt-1 block truncate">
                {formatKwh(resolved.usageKwh, resolved.usageKwh < 0.01 ? 4 : 3)}
              </strong>
              <span className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 block truncate">
                {resolved.usageKwh > 0 && resolved.usageKwh < 0.01
                  ? `${energyBadge} during test`
                  : "Measured during Manual Lock"}
              </span>
            </div>
          </div>

          {/* Timing & Power Details */}
          <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
              <span className="text-[var(--text-muted)] font-mono flex items-center gap-1.5 shrink-0">
                <ClockIcon size={13} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Test Duration</span>
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                <strong className="font-mono font-bold text-[var(--text-heading)] tabular-nums truncate">
                  {formatDurationReadable(resolved.durationMs)}
                </strong>
                {resolved.targetDurationSec && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-sunken)] text-[var(--text-heading)] border border-[var(--border)] shrink-0">
                    Target {targetLabel}
                  </span>
                )}
              </div>
            </div>

            <div className="h-px bg-[var(--border)]" />

            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 min-w-0">
              <span className="text-[var(--text-muted)] font-mono flex items-center gap-1.5 shrink-0">
                <ZapIcon size={13} className="text-emerald-500 shrink-0" />
                <span>Average / Highest Power</span>
              </span>
              <strong className="font-mono font-bold text-[var(--text-heading)] tabular-nums text-right">
                {resolved.avgWatts !== null && resolved.avgWatts > 0
                  ? `${formatWatts(resolved.avgWatts)} avg · ${formatWatts(resolved.peakWatts ?? resolved.avgWatts)} peak`
                  : "0.0 W (idle)"}
              </strong>
            </div>

            {profileWatts !== null && profileDelta !== null && (
              <>
                <div className="h-px bg-[var(--border)]" />
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[var(--text-muted)] font-mono truncate">
                    vs. Saved Appliance ({formatWatts(profileWatts)})
                  </span>
                  <span
                    className={`font-mono font-bold shrink-0 px-2 py-0.5 rounded-full text-[11px] border ${
                      Math.abs(profileDelta) <= Math.max(5, profileWatts * 0.15)
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                        : "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {profileDelta >= 0 ? "+" : ""}
                    {profileDelta.toFixed(1)} W
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Outcome Confirmation + Optional History Jump */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
            <ShieldCheckIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="leading-relaxed text-[var(--text-muted)]">
                {isUnplugged
                  ? `${resolved.applianceName} stopped using power, so Manual Lock ended and Auto Detect is back on.`
                  : `Manual Lock timer finished and Auto Detect is back on. This result is saved in your Usage Logs.`}
              </p>
              {onViewHistory && (
                <button
                  type="button"
                  onClick={onViewHistory}
                  className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 py-0.5"
                >
                  <span>View in Session History →</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="ww-modal-footer px-4 sm:px-5 py-3 border-t border-[var(--border)] bg-[var(--bg-subtle)] shrink-0">
          <div className="flex items-center gap-2 min-w-0 max-w-full">
            {onTestAgain && matchedAppliance ? (
              <button
                type="button"
                onClick={() => onTestAgain(matchedAppliance, resolved.targetDurationSec)}
                className="btn-vercel-secondary shrink-0 px-3.5 sm:px-4 min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
              >
                <RotateCwIcon size={14} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span className="truncate">Test Again</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="btn-vercel-ghost shrink-0 px-4 sm:px-5 min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] text-xs sm:text-sm font-mono font-bold rounded-xl"
              >
                <span className="truncate">Close</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDoneAndDismiss(resolved.sessionId)}
              className="btn-vercel-primary flex-1 min-w-0 overflow-hidden min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-4 text-xs sm:text-sm font-mono font-bold rounded-xl inline-flex items-center justify-center gap-1.5"
            >
              <CheckIcon size={14} className="shrink-0" />
              <span className="truncate min-w-0">Done &amp; Dismiss</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
