"use client";

import React, { useMemo, useState } from "react";
import type { OfflineLogEntry } from "@/types";
import { formatPhp } from "@/lib/formatters";
import { formatOfflineDuration, formatOfflineTimestamp } from "@/lib/offlineLogs";
import { buildOfflineLogsCsv, triggerCsvDownload } from "@/lib/csvExport";
import { WifiOffIcon, ClockIcon, TrashIcon, DownloadIcon } from "@/components/ui/icons";

interface OfflineLogsCardProps {
  logs: OfflineLogEntry[];
  onClearLogs?: () => void;
  variant?: "dashboard" | "profile" | "embedded";
}

export const OfflineLogsCard: React.FC<OfflineLogsCardProps> = React.memo(({
  logs,
  onClearLogs,
  variant = "dashboard"
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  const handleExportOfflineCsv = () => {
    if (logs.length === 0) return;
    triggerCsvDownload(
      buildOfflineLogsCsv(logs),
      `wattwatch-offline-logs-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const totals = useMemo(() => {
    return logs.reduce(
      (acc, entry) => ({
        kwh: acc.kwh + (Number(entry.deltaKwh) || 0),
        cost: acc.cost + (Number(entry.estimatedCost) || 0)
      }),
      { kwh: 0, cost: 0 }
    );
  }, [logs]);

  const isProfile = variant === "profile";
  const isEmbedded = variant === "embedded";

  return (
    <section
      aria-label="Offline Logs"
      className={
        isEmbedded
          ? "pt-3 border-t border-[var(--border)] space-y-2.5"
          : isProfile
          ? "p-3.5 rounded-2xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-2.5"
          : "ww-sheet-band border-t border-[var(--border)] space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <WifiOffIcon size={14} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-heading)] tracking-tight leading-tight">
              Offline Logs
            </h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
          {logs.length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 tabular-nums">
              <span>+{totals.kwh.toFixed(3)} kWh</span>
              <span aria-hidden="true">·</span>
              <span>{formatPhp(totals.cost)}</span>
            </span>
          )}

          {logs.length > 0 && !confirmClear && (
            <button
              id="export-offline-logs-csv-btn"
              type="button"
              onClick={handleExportOfflineCsv}
              className="btn-vercel-secondary inline-flex items-center gap-1 px-2.5 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-semibold"
              title="Export offline logs as CSV"
            >
              <DownloadIcon size={13} />
              <span>Export CSV</span>
            </button>
          )}

          {logs.length > 0 && onClearLogs && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onClearLogs();
                    setConfirmClear(false);
                  }}
                  className="px-2.5 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-semibold text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                title="Clear offline logs"
                aria-label="Clear offline logs"
              >
                <TrashIcon size={13} />
                <span>Clear</span>
              </button>
            )
          )}
        </div>
      </div>

      {logs.length === 0 ? (
        <div className="px-3 py-2.5 rounded-xl bg-[var(--surface-sunken)] border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)] flex items-center gap-2">
          <ClockIcon size={14} className="text-[var(--text-muted)] shrink-0" />
          <span>No offline electricity recorded yet.</span>
        </div>
      ) : (
        <ul
          className={`list-none m-0 p-0 space-y-1.5 overflow-y-auto overscroll-contain pr-1 ${
            isProfile ? "max-h-48" : "max-h-56"
          }`}
          style={{ scrollbarGutter: "stable" }}
        >
          {logs.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs"
            >
              <div className="min-w-0">
                <div className="font-semibold text-[var(--text-heading)] truncate">
                  {formatOfflineTimestamp(entry.reconnectedAt)}
                </div>
                <div className="text-[var(--text-muted)] font-mono flex items-center gap-1.5 flex-wrap">
                  <span>Outage {formatOfflineDuration(entry.durationSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {entry.startEnergy.toFixed(3)} → {entry.endEnergy.toFixed(3)} kWh
                  </span>
                </div>
              </div>
              <div className="text-right font-mono shrink-0 tabular-nums">
                <div className="font-bold text-amber-700 dark:text-amber-300">
                  +{entry.deltaKwh.toFixed(3)} kWh
                </div>
                <div className="text-[var(--text-muted)]">
                  {formatPhp(entry.estimatedCost)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
OfflineLogsCard.displayName = "OfflineLogsCard";
