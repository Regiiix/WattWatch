"use client";

import React, { useMemo } from "react";
import type { OfflineLogEntry, UsageSession } from "@/types";
import { ActiveSessionsCard } from "@/components/ActiveSessionsCard";
import { OfflineLogsCard } from "@/components/OfflineLogsCard";
import { formatKwh, formatPhp } from "@/lib/formatters";
import { isMicroBlipSession } from "@/lib/sessionTracker";

interface ActivityLogsViewProps {
  activeSessions: UsageSession[];
  recentSessions: UsageSession[];
  offlineLogs: OfflineLogEntry[];
  onClearSessionHistory?: () => void;
  onClearOfflineLogs?: () => void;
  isPaired: boolean;
  isLive: boolean;
  manualLockedId?: string | null;
  manualLockDurationSec?: number | null;
  manualLockExpiresAtMs?: number | null;
  expandHistorySignal?: number;
}

export const ActivityLogsView: React.FC<ActivityLogsViewProps> = React.memo(({
  activeSessions,
  recentSessions,
  offlineLogs,
  onClearSessionHistory,
  onClearOfflineLogs,
  isPaired,
  isLive,
  manualLockedId = null,
  manualLockDurationSec = null,
  manualLockExpiresAtMs = null,
  expandHistorySignal = 0
}) => {
  const summary = useMemo(() => {
    const meaningfulRecent = recentSessions.filter((s) => !isMicroBlipSession(s));
    let sessionKwh = 0;
    let sessionCost = 0;

    for (const s of activeSessions) {
      sessionKwh += Number(s.usageKwh) || 0;
      sessionCost += Number(s.cost) || 0;
    }
    for (const s of meaningfulRecent) {
      sessionKwh += Number(s.usageKwh) || 0;
      sessionCost += Number(s.cost) || 0;
    }

    let offlineKwh = 0;
    let offlineCost = 0;
    for (const entry of offlineLogs) {
      offlineKwh += Number(entry.deltaKwh) || 0;
      offlineCost += Number(entry.estimatedCost) || 0;
    }

    return {
      completedCount: meaningfulRecent.length,
      sessionKwh,
      sessionCost,
      offlineCount: offlineLogs.length,
      offlineKwh,
      offlineCost
    };
  }, [activeSessions, recentSessions, offlineLogs]);

  const statusLabel = isPaired ? (isLive ? "Live" : "Standby") : "Not Connected";
  const statusDotClass = isPaired
    ? isLive
      ? "bg-emerald-500 animate-pulse"
      : "bg-amber-400"
    : "bg-slate-500";
  const statusPillClass =
    isPaired && isLive
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]";

  return (
    <div
      id="panel-logs"
      role="tabpanel"
      aria-labelledby="tab-logs"
      className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-6 flex flex-col gap-3.5 sm:gap-6"
    >
      {/* Open Canvas Page Header */}
      <section
        className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 px-0.5 relative z-10 min-w-0 max-w-full"
        aria-label="Usage and offline logs header"
      >
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <h1 className="ww-analysis-page-title">
            Usage &amp; Offline Logs
          </h1>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${statusPillClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
            <span>{statusLabel}</span>
          </span>
        </div>
      </section>

      {/* Tier 1: Quiet Swiss 3-Column Summary Rail */}
      <section className="ww-metric-rail" aria-label="Usage and outage summary">
        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Recorded Runs
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate tabular-nums">
            {summary.completedCount}
          </strong>
          <span className="text-xs text-[var(--text-muted)] block leading-snug mt-0.5">
            {activeSessions.length > 0
              ? `${activeSessions.length} active now`
              : "Completed runs"}
          </span>
        </div>

        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Logged Energy
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate tabular-nums">
            {formatKwh(summary.sessionKwh, 3)}
          </strong>
          <span className="text-xs font-sans font-semibold text-emerald-700 dark:text-emerald-400 block truncate mt-0.5 tabular-nums">
            {formatPhp(summary.sessionCost)}
          </span>
        </div>

        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Offline Outages
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate tabular-nums">
            {summary.offlineCount}
          </strong>
          <span className="text-xs font-sans text-[var(--text-muted)] block truncate mt-0.5 tabular-nums">
            {summary.offlineCount > 0
              ? `+${summary.offlineKwh.toFixed(3)} kWh · ${formatPhp(summary.offlineCost)}`
              : "No outages logged"}
          </span>
        </div>
      </section>

      {/* Tier 2: Unified Atelier Workspace Sheet */}
      <div className="ww-workspace-sheet">
        <ActiveSessionsCard
          activeSessions={activeSessions}
          recentSessions={recentSessions}
          onClearHistory={onClearSessionHistory}
          isPaired={isPaired}
          isLive={isLive}
          manualLockedId={manualLockedId}
          manualLockDurationSec={manualLockDurationSec}
          manualLockExpiresAtMs={manualLockExpiresAtMs}
          expandHistorySignal={expandHistorySignal}
          defaultShowHistory
          variant="page"
        />

        <OfflineLogsCard
          logs={offlineLogs}
          onClearLogs={onClearOfflineLogs}
          variant="dashboard"
        />
      </div>
    </div>
  );
});
ActivityLogsView.displayName = "ActivityLogsView";
