"use client";

import React, { useState, useEffect, useMemo } from "react";
import type { UsageSession } from "@/types";
import { formatPhp, formatWatts, formatKwh } from "@/lib/formatters";
import { isMicroBlipSession } from "@/lib/sessionTracker";
import { buildUsageSessionsCsv, triggerCsvDownload } from "@/lib/csvExport";
import {
  formatLockDurationLabel,
  formatRemainingCountdown,
  formatLockEndClock
} from "@/lib/manualLockTimer";
import {
  ClockIcon,
  CheckIcon,
  AlertTriangleIcon,
  TrashIcon,
  DownloadIcon,
  getApplianceIcon
} from "@/components/ui/icons";

type SessionDateFilter = "all" | "today" | "7d" | "30d";

interface ActiveSessionsCardProps {
  activeSessions: UsageSession[];
  recentSessions: UsageSession[];
  onClearHistory?: () => void;
  isPaired: boolean;
  isLive: boolean;
  manualLockedId?: string | null;
  manualLockDurationSec?: number | null;
  manualLockExpiresAtMs?: number | null;
  expandHistorySignal?: number;
  defaultShowHistory?: boolean;
  variant?: "dashboard" | "page";
}

function formatDurationClock(startIso: string, endMs: number): string {
  const startMs = Date.parse(startIso);
  if (!Number.isFinite(startMs)) return "00:00";
  const totalSec = Math.max(0, Math.floor((endMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatMethodLabel(method?: string): string {
  if (method === "manual_lock") return "Manual Lock";
  if (method === "subset_sum") return "Multiple Appliances";
  if (method === "voltage_pf_disambiguated") return "Smart Match";
  if (method === "override") return "Confirmed";
  return "Auto-Detected";
}

let sessionTimeFormatter: Intl.DateTimeFormat | null = null;
let sessionDateFormatter: Intl.DateTimeFormat | null = null;

try {
  sessionTimeFormatter = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  sessionDateFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
} catch {
  sessionTimeFormatter = null;
  sessionDateFormatter = null;
}

function formatSessionTimestamp(isoStr: string): string {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return "";
  const date = new Date(ms);
  const now = new Date();
  const timeStr = sessionTimeFormatter
    ? sessionTimeFormatter.format(date)
    : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (diffDays === 0) return `Today, ${timeStr}`;
  if (diffDays === 1) return `Yesterday, ${timeStr}`;
  const dateStr = sessionDateFormatter
    ? sessionDateFormatter.format(date)
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${dateStr}, ${timeStr}`;
}

function formatEndTime(endMs: number): string {
  if (!Number.isFinite(endMs) || endMs <= 0) return "";
  const date = new Date(endMs);
  return sessionTimeFormatter
    ? sessionTimeFormatter.format(date)
    : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export const ActiveSessionsCard: React.FC<ActiveSessionsCardProps> = React.memo(({
  activeSessions,
  recentSessions,
  onClearHistory,
  isPaired,
  isLive,
  manualLockedId = null,
  manualLockDurationSec = null,
  manualLockExpiresAtMs = null,
  expandHistorySignal = 0,
  defaultShowHistory = false,
  variant = "dashboard"
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showHistory, setShowHistory] = useState<boolean>(defaultShowHistory);
  const [showAllHistory, setShowAllHistory] = useState<boolean>(false);
  const [showMicroBlips, setShowMicroBlips] = useState<boolean>(false);
  const [dateFilter, setDateFilter] = useState<SessionDateFilter>("all");
  const [applianceFilter, setApplianceFilter] = useState<string>("all");
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  useEffect(() => {
    if (expandHistorySignal > 0) {
      setShowHistory(true);
    }
  }, [expandHistorySignal]);

  const meaningfulHistory = useMemo(
    () => recentSessions.filter((s) => !isMicroBlipSession(s)),
    [recentSessions]
  );
  const hiddenBlipCount = recentSessions.length - meaningfulHistory.length;
  const baseHistory = showMicroBlips ? recentSessions : meaningfulHistory;

  const applianceOptions = useMemo(() => {
    const names = new Set<string>();
    for (const s of baseHistory) {
      names.add(s.applianceName || "Appliance Run");
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [baseHistory]);

  useEffect(() => {
    if (applianceFilter !== "all" && !applianceOptions.includes(applianceFilter)) {
      setApplianceFilter("all");
    }
  }, [applianceFilter, applianceOptions]);

  const visibleHistory = useMemo(() => {
    if (variant !== "page") return baseHistory;
    const now = new Date();
    const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const cutoffMs =
      dateFilter === "today"
        ? todayStartMs
        : dateFilter === "7d"
        ? todayStartMs - 6 * 86_400_000
        : dateFilter === "30d"
        ? todayStartMs - 29 * 86_400_000
        : 0;

    return baseHistory.filter((s) => {
      if (applianceFilter !== "all" && (s.applianceName || "Appliance Run") !== applianceFilter) {
        return false;
      }
      if (cutoffMs > 0) {
        const startMs = Date.parse(s.startedAt);
        if (!Number.isFinite(startMs) || startMs < cutoffMs) return false;
      }
      return true;
    });
  }, [variant, baseHistory, applianceFilter, dateFilter]);

  const pageLimit = variant === "page" ? 8 : 3;
  const displayedHistory = showAllHistory ? visibleHistory : visibleHistory.slice(0, pageLimit);

  const handleExportSessionsCsv = () => {
    if (visibleHistory.length === 0) return;
    triggerCsvDownload(
      buildUsageSessionsCsv(visibleHistory),
      `wattwatch-usage-logs-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const latestCompletedManualTest = useMemo(() => {
    const cutoffMs = Date.now() - 24 * 3600 * 1000;
    return (
      recentSessions.find((s) => {
        if (s.disaggregationMethod !== "manual_lock" || !s.endedAt) return false;
        const endMs = Date.parse(s.endedAt);
        return Number.isFinite(endMs) && endMs >= cutoffMs;
      }) ?? null
    );
  }, [recentSessions]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 6000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  useEffect(() => {
    if (activeSessions.length === 0) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [activeSessions.length]);

  if (variant !== "page" && !isPaired && activeSessions.length === 0 && recentSessions.length === 0) {
    return null;
  }

  const isQuietIdleState = activeSessions.length === 0 && !latestCompletedManualTest;

  return (
    <section
      id="appliance-usage-tracker"
      className={`ww-sheet-band ${variant === "page" ? "" : "border-t border-[var(--border)] "}perf-contain-section flex flex-col ${
        isQuietIdleState && !showHistory ? "gap-0" : "gap-3 sm:gap-4"
      }`}
      aria-label="Real-time appliance runtimes and usage tracker"
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          isQuietIdleState && !showHistory ? "" : "pb-2 sm:pb-2.5 border-b border-[var(--border)]"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <ClockIcon size={16} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-heading)] tracking-tight truncate">
              {variant === "page" ? "Usage History" : isQuietIdleState ? "Usage History" : "Appliance Usage Tracker"}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isQuietIdleState && (
            <span className="text-xs px-2.5 py-0.5 sm:py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] font-semibold text-[var(--text-heading)]">
              <span className="font-mono tabular-nums">{activeSessions.length}</span> Active
            </span>
          )}
          {(meaningfulHistory.length > 0 || recentSessions.length > 0) ? (
            <button
              type="button"
              onClick={() =>
                setShowHistory((prev) => {
                  if (prev) setShowAllHistory(false);
                  return !prev;
                })
              }
              aria-expanded={showHistory}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline px-2.5 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg hover:bg-emerald-500/10 transition-colors"
            >
              {showHistory
                ? "Hide History"
                : meaningfulHistory.length > 0
                ? `View History (${meaningfulHistory.length})`
                : "View History"}
            </button>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">No runs yet</span>
          )}
        </div>
      </div>

      {/* Live & Grace-Hold Sessions Grid */}
      {activeSessions.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
          {activeSessions.map((session) => {
            const isGrace = session.status === "grace_hold";
            const lastSeenMs = session.lastSeenAt ? Date.parse(session.lastSeenAt) : NaN;
            const isPausedOrOffline =
              isGrace || !isPaired || (Number.isFinite(lastSeenMs) && nowMs - lastSeenMs >= 120_000);
            return (
              <div
                key={session.sessionId}
                className={`p-3 sm:p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 sm:gap-3 transition-colors ${
                  isPausedOrOffline
                    ? "bg-amber-500/[0.06] border-amber-500/35"
                    : "bg-[var(--surface)] border-emerald-500/35"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        isPausedOrOffline
                          ? "bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400"
                          : "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {getApplianceIcon(session.applianceName || "Appliance", 18, "", session.category)}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-[var(--text-heading)] truncate block">
                        {session.applianceName || "Running Appliance"}
                      </span>
                      <span className="text-xs font-mono text-[var(--text-muted)] block">
                        {formatMethodLabel(session.disaggregationMethod)}
                        {session.confidence ? ` · ${session.confidence.toFixed(0)}%` : ""}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-bold uppercase px-2.5 py-0.5 rounded-full border shrink-0 ${
                      isPausedOrOffline
                        ? "bg-gradient-to-r from-amber-500/20 to-amber-500/10 text-amber-800 dark:text-amber-200 border-amber-500/45"
                        : "bg-gradient-to-r from-emerald-500/20 to-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/45"
                    }`}
                  >
                    {isPausedOrOffline ? (
                      <>
                        <AlertTriangleIcon size={11} />
                        <span>PAUSED</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                        <span>ACTIVE</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                  <div>
                    <span className="text-xs uppercase text-[var(--text-muted)] block">Duration</span>
                    <strong className="text-[var(--text-heading)] font-bold">
                      {formatDurationClock(
                        session.startedAt,
                        isPausedOrOffline && Number.isFinite(lastSeenMs)
                          ? lastSeenMs
                          : nowMs
                      )}
                    </strong>
                  </div>
                  <div>
                    <span className="text-xs uppercase text-[var(--text-muted)] block">Energy</span>
                    <strong className="text-[var(--text-heading)] font-bold">
                      {formatKwh(session.usageKwh, 4)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-xs uppercase text-[var(--text-muted)] block">Est. Cost</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {formatPhp(session.cost)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs font-mono text-[var(--text-muted)] pt-1">
                  <span>Avg: <strong className="text-[var(--text-heading)]">{formatWatts(session.avgWatts ?? 0)}</strong></span>
                  <span>Peak: <strong className="text-[var(--text-heading)]">{formatWatts(session.peakWatts ?? 0)}</strong></span>
                </div>

                {session.disaggregationMethod === "manual_lock" &&
                  manualLockedId &&
                  session.applianceId === manualLockedId &&
                  manualLockExpiresAtMs && (
                    <div className="pt-1.5 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs font-mono text-emerald-700 dark:text-emerald-300">
                      <span className="font-bold">
                        {manualLockDurationSec ? `${formatLockDurationLabel(manualLockDurationSec)} Lock` : "Timed Lock"}
                      </span>
                      <span>
                        {formatRemainingCountdown(manualLockExpiresAtMs, nowMs)} · {formatLockEndClock(manualLockExpiresAtMs, nowMs)}
                      </span>
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      ) : latestCompletedManualTest ? (
        <div className="p-3 sm:p-4 rounded-xl bg-[var(--surface)] border border-emerald-500/35 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                {getApplianceIcon(latestCompletedManualTest.applianceName || "Appliance", 18, "", latestCompletedManualTest.category)}
              </div>
              <div className="min-w-0">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block">
                  Latest Completed Test
                </span>
                <span className="font-bold text-sm text-[var(--text-heading)] truncate block">
                  {latestCompletedManualTest.applianceName || "Locked Appliance"}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35 shrink-0">
              <CheckIcon size={12} />
              <span>
                {latestCompletedManualTest.completionReason === "timer_completed" && latestCompletedManualTest.targetDurationSec
                  ? `${formatLockDurationLabel(latestCompletedManualTest.targetDurationSec)} Complete`
                  : latestCompletedManualTest.completionReason === "unplugged"
                    ? "Device Turned Off"
                    : "Test Completed"}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-500/20 text-xs font-mono tabular-nums">
            <div>
              <span className="text-xs uppercase text-[var(--text-muted)] block">Runtime</span>
              <strong className="text-[var(--text-heading)] font-bold">
                {formatDurationClock(
                  latestCompletedManualTest.startedAt,
                  Date.parse(latestCompletedManualTest.endedAt || latestCompletedManualTest.lastSeenAt || latestCompletedManualTest.startedAt) || Date.now()
                )}
              </strong>
            </div>
            <div>
              <span className="text-xs uppercase text-[var(--text-muted)] block">Total Energy</span>
              <strong className="text-[var(--text-heading)] font-bold">
                {formatKwh(latestCompletedManualTest.usageKwh, 3)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-xs uppercase text-[var(--text-muted)] block">Total Cost</span>
              <strong className="text-emerald-600 dark:text-emerald-400 font-bold">
                {formatPhp(latestCompletedManualTest.cost)}
              </strong>
            </div>
          </div>
        </div>
      ) : variant === "page" && recentSessions.length === 0 ? (
        <div className="px-3 py-2.5 rounded-xl bg-[var(--surface-sunken)] border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)] flex items-center gap-2">
          <ClockIcon size={14} className="text-[var(--text-muted)] shrink-0" />
          <span>No completed appliance runs recorded yet.</span>
        </div>
      ) : null}

      {/* Completed Sessions History */}
      {showHistory && recentSessions.length > 0 && (
        <div className="pt-2.5 border-t border-[var(--border)] space-y-2 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl ww-gradient-strip">
            <span className="text-xs font-semibold text-[var(--text-heading)]">
              <span className="sm:hidden">Recent Sessions</span>
              <span className="hidden sm:inline">Recent Completed Sessions</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {variant === "page" && visibleHistory.length > 0 && (
                <button
                  id="export-sessions-csv-btn"
                  type="button"
                  onClick={handleExportSessionsCsv}
                  className="btn-vercel-secondary ww-touch-btn inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 min-h-[34px] rounded-lg"
                  title="Export filtered sessions as CSV"
                >
                  <DownloadIcon size={13} className="shrink-0" />
                  <span>Export CSV</span>
                </button>
              )}
              {hiddenBlipCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMicroBlips((prev) => !prev)}
                  className="ww-touch-btn text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2 py-1 rounded-lg hover:bg-emerald-500/15 transition-colors"
                >
                  {showMicroBlips ? "Hide brief" : `+${hiddenBlipCount} brief (<45s)`}
                </button>
              )}
              {onClearHistory && (
                confirmClear ? (
                  <div className="inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30">
                    <span className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                      Delete all?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearHistory();
                        setConfirmClear(false);
                        setShowAllHistory(false);
                        if (variant !== "page") {
                          setShowHistory(false);
                        }
                      }}
                      className="btn-danger ww-touch-btn text-xs font-semibold px-2.5 py-1 rounded"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="btn-vercel-ghost ww-touch-btn text-xs font-semibold px-2.5 py-1 rounded"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="ww-danger-btn ww-touch-btn inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 min-h-[34px] rounded-lg"
                    title="Delete saved session history"
                  >
                    <TrashIcon size={13} className="shrink-0" />
                    <span className="sm:hidden">Clear</span>
                    <span className="hidden sm:inline">Clear History</span>
                  </button>
                )
              )}
            </div>
          </div>

          {variant === "page" && baseHistory.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: "all", label: "All Dates" },
                    { id: "today", label: "Today" },
                    { id: "7d", label: "7 Days" },
                    { id: "30d", label: "30 Days" }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDateFilter(item.id);
                      setShowAllHistory(false);
                    }}
                    className={`px-2.5 py-1 min-h-[34px] rounded-lg text-xs font-semibold border transition-colors ${
                      dateFilter === item.id
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                        : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {applianceOptions.length > 1 && (
                <select
                  aria-label="Filter runs by appliance"
                  value={applianceFilter}
                  onChange={(e) => {
                    setApplianceFilter(e.target.value);
                    setShowAllHistory(false);
                  }}
                  className="form-input text-xs py-1 px-2.5 min-h-[34px] min-w-[160px]"
                >
                  <option value="all">All Appliances ({baseHistory.length})</option>
                  {applianceOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {visibleHistory.length > 0 ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 sm:gap-2 min-w-0 recent-sessions-scroll pr-1">
                {displayedHistory.map((s) => {
                  const endMs = s.endedAt ? Date.parse(s.endedAt) : Date.parse(s.lastSeenAt || s.startedAt);
                  const startedLabel = formatSessionTimestamp(s.startedAt);
                  const isManualLock = s.disaggregationMethod === "manual_lock";
                  return (
                    <div
                      key={s.sessionId}
                      className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs font-mono min-w-0 max-w-full"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <CheckIcon size={13} className="text-emerald-500 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-[var(--text-heading)] truncate">
                              {s.applianceName || "Appliance Run"}
                            </span>
                            <span
                              className={`text-xs px-1.5 py-0.2 rounded-full border font-semibold shrink-0 ${
                                isManualLock
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                  : "bg-[var(--surface-sunken)] text-[var(--text-muted)] border-[var(--border)]"
                              }`}
                            >
                              {isManualLock ? "Locked" : "Auto"}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                            <span className="font-semibold text-[var(--text-heading)]">
                              {formatDurationClock(s.startedAt, Number.isFinite(endMs) ? endMs : Date.now())}
                            </span>
                            {startedLabel ? ` · ${startedLabel}` : ""}
                            {Number.isFinite(endMs) && endMs > 0
                              ? `–${formatEndTime(endMs)}`
                              : ""}
                            {s.completionReason === "timer_completed" && s.targetDurationSec
                              ? ` · ${formatLockDurationLabel(s.targetDurationSec)} done`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end shrink-0 tabular-nums">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatPhp(s.cost)}</span>
                        <span className="text-xs text-[var(--text-muted)]">{formatKwh(s.usageKwh, 3)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {visibleHistory.length > pageLimit && (
                <div className="flex justify-center pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((prev) => !prev)}
                    className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 hover:underline px-3 py-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg hover:bg-emerald-500/10 transition-colors"
                  >
                    {showAllHistory ? "Show fewer" : `Show all (${visibleHistory.length})`}
                  </button>
                </div>
              )}
            </>
          ) : baseHistory.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface-sunken)] border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
              <span>No runs match this filter.</span>
              <button
                type="button"
                onClick={() => {
                  setDateFilter("all");
                  setApplianceFilter("all");
                }}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            <p className="text-xs font-mono text-[var(--text-muted)] py-1">
              Only brief (&lt;45s) micro-runs recorded so far. Plugged-in appliances will log full sessions here automatically.
            </p>
          )}
        </div>
      )}
    </section>
  );
});
ActiveSessionsCard.displayName = "ActiveSessionsCard";
