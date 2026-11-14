"use client";

import React, { useState, useEffect } from "react";
import type { UsageSession } from "@/types";
import { formatPhp, formatWatts, formatKwh } from "@/lib/formatters";
import {
  ActivityIcon,
  ClockIcon,
  CheckIcon,
  AlertTriangleIcon,
  getApplianceIcon
} from "@/components/ui/icons";

interface ActiveSessionsCardProps {
  activeSessions: UsageSession[];
  recentSessions: UsageSession[];
  isPaired: boolean;
  isLive: boolean;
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
  if (method === "subset_sum") return "Multi-Load";
  if (method === "voltage_pf_disambiguated") return "PF+Voltage";
  if (method === "override") return "Confirmed";
  return "Signature";
}

export const ActiveSessionsCard: React.FC<ActiveSessionsCardProps> = React.memo(({
  activeSessions,
  recentSessions,
  isPaired,
  isLive
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showHistory, setShowHistory] = useState<boolean>(false);

  useEffect(() => {
    if (activeSessions.length === 0) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeSessions.length]);

  if (!isPaired && activeSessions.length === 0 && recentSessions.length === 0) {
    return null;
  }

  return (
    <section
      className="bento-card p-3 sm:p-5 lg:p-6 flex flex-col gap-2.5 sm:gap-4"
      aria-label="Real-time appliance runtimes and session tracker"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 sm:pb-2.5 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ClockIcon size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-heading)] tracking-tight truncate">
              Appliance Session Tracker
            </h3>
            <p className="hidden sm:block text-[11px] font-mono text-[var(--text-muted)]">
              3-sample debounced runtime, trapezoidal kWh &amp; 90s Wi-Fi grace hold
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="text-xs font-mono px-2.5 py-0.5 sm:py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] font-bold text-[var(--text-heading)]">
            {activeSessions.length} Active
          </span>
          {recentSessions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline px-2 py-1 min-h-[38px] lg:min-h-[34px] rounded-lg hover:bg-sky-500/10 transition-colors"
            >
              {showHistory ? "Hide" : `History (${Math.min(5, recentSessions.length)})`}
            </button>
          )}
        </div>
      </div>

      {/* Live & Grace-Hold Sessions Grid */}
      {activeSessions.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
          {activeSessions.map((session) => {
            const isGrace = session.status === "grace_hold";
            return (
              <div
                key={session.sessionId}
                className={`p-3 sm:p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 sm:gap-3 transition-colors ${
                  isGrace
                    ? "bg-amber-500/[0.06] border-amber-500/35"
                    : "bg-[var(--surface)] border-emerald-500/35"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        isGrace
                          ? "bg-amber-500/15 border-amber-500/30 text-amber-600 dark:text-amber-400"
                          : "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {getApplianceIcon(session.applianceName || "Appliance", 18, "", session.category)}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold text-sm text-[var(--text-heading)] truncate block">
                        {session.applianceName || "Detected Load"}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] block">
                        {formatMethodLabel(session.disaggregationMethod)}
                        {session.confidence ? ` · ${session.confidence.toFixed(0)}%` : ""}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                      isGrace
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                    }`}
                  >
                    {isGrace ? (
                      <>
                        <AlertTriangleIcon size={10} />
                        <span>HOLD 90s</span>
                      </>
                    ) : (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                        <span>ACTIVE</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-xs font-mono">
                  <div>
                    <span className="text-[10px] uppercase text-[var(--text-muted)] block">Duration</span>
                    <strong className="text-[var(--text-heading)] font-bold">
                      {formatDurationClock(session.startedAt, nowMs)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-[var(--text-muted)] block">Energy</span>
                    <strong className="text-[var(--text-heading)] font-bold">
                      {formatKwh(session.usageKwh, 4)}
                    </strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase text-[var(--text-muted)] block">Est. Cost</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {formatPhp(session.cost)}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] pt-1">
                  <span>Avg: <strong className="text-[var(--text-heading)]">{formatWatts(session.avgWatts ?? 0)}</strong></span>
                  <span>Peak: <strong className="text-[var(--text-heading)]">{formatWatts(session.peakWatts ?? 0)}</strong></span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-2.5 sm:p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2.5 sm:gap-3 text-xs text-[var(--text-muted)]">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-500 flex items-center justify-center shrink-0">
            <ActivityIcon size={15} />
          </div>
          <span className="leading-tight sm:leading-normal">
            <span className="sm:hidden">
              {isLive
                ? "Auto-tracking active. Turn on a calibrated appliance."
                : "Standby. Sessions auto-resume when power returns."}
            </span>
            <span className="hidden sm:inline">
              {isLive
                ? "Monitoring steady load transitions. Turn on a calibrated appliance for 3 consecutive samples to start automatic runtime & cost tracking."
                : "Plug is currently offline or in standby. Active runtimes resume automatically within 90s when telemetry reconnects."}
            </span>
          </span>
        </div>
      )}

      {/* Completed Sessions History */}
      {showHistory && recentSessions.length > 0 && (
        <div className="pt-2 border-t border-[var(--border)] space-y-2 animate-fade-in">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Recent Completed Sessions
          </span>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {recentSessions.slice(0, 5).map((s) => {
              const endMs = s.endedAt ? Date.parse(s.endedAt) : Date.parse(s.lastSeenAt || s.startedAt);
              return (
                <div
                  key={s.sessionId}
                  className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckIcon size={13} className="text-emerald-500 shrink-0" />
                    <span className="font-semibold text-[var(--text-heading)] truncate">
                      {s.applianceName || "Appliance Run"}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      ({formatDurationClock(s.startedAt, Number.isFinite(endMs) ? endMs : Date.now())})
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[var(--text-muted)]">{formatKwh(s.usageKwh, 3)}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatPhp(s.cost)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});
ActiveSessionsCard.displayName = "ActiveSessionsCard";
