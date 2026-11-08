"use client";

import React, { useState, useEffect, useRef } from "react";
import type { ApplianceRecord } from "@/types";
import {
  formatWatts,
  formatPhp,
  getMonthlyCostSeverity
} from "@/lib/formatters";
import {
  ZapIcon,
  PlusIcon,
  MinusIcon,
  TrashIcon,
  CheckIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  XIcon,
  RotateCwIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
  FileTextIcon,
  SparklesIcon,
  TrendingDownIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";

interface DailyHoursInputProps {
  applianceId: string;
  applianceName: string;
  currentHours: number;
  onUpdate?: (id: string, hours: number) => void;
}

const DailyHoursInput: React.FC<DailyHoursInputProps> = ({
  applianceId,
  applianceName,
  currentHours,
  onUpdate
}) => {
  const [val, setVal] = useState<string>(String(currentHours));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!isFocused) {
      setVal(String(currentHours));
    }
  }, [currentHours, isFocused]);

  const commitValue = (targetStr: string) => {
    const parsed = parseFloat(targetStr);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setVal(String(currentHours));
      return;
    }
    const clamped = Math.min(24, Math.max(0.1, parseFloat(parsed.toFixed(1))));
    setVal(String(clamped));
    if (clamped !== currentHours && onUpdate) {
      onUpdate(applianceId, clamped);
    }
  };

  const handleStep = (delta: number) => {
    const cur = parseFloat(val) || currentHours;
    const next = Math.min(24, Math.max(0.5, parseFloat((cur + delta).toFixed(1))));
    setVal(String(next));
    if (next !== currentHours && onUpdate) {
      onUpdate(applianceId, next);
    }
  };

  return (
    <div className="inline-flex items-center gap-2">
      <div className="h-8 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20 transition-all shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => handleStep(-0.5)}
          disabled={parseFloat(val) <= 0.5}
          title="Decrease daily hours by 0.5h"
          aria-label={`Decrease hours for ${applianceName}`}
          className="w-7 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
        >
          <MinusIcon size={12} className="stroke-[2.5]" />
        </button>
        <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
        <input
          type="number"
          min="0.1"
          max="24"
          step="0.5"
          inputMode="decimal"
          aria-label={`Daily hours for ${applianceName}`}
          className="w-12 h-full bg-transparent text-xs font-mono font-bold text-center text-[var(--text-heading)] border-0 outline-none ring-0 shadow-none focus:outline-none focus:ring-0 focus:border-0 p-0 m-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          style={{ border: "none", outline: "none", boxShadow: "none" }}
          value={val}
          onFocus={() => setIsFocused(true)}
          onChange={(e) => setVal(e.target.value)}
          onBlur={(e) => {
            setIsFocused(false);
            commitValue(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitValue(val);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === "Escape") {
              setVal(String(currentHours));
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
        <button
          type="button"
          onClick={() => handleStep(0.5)}
          disabled={parseFloat(val) >= 24}
          title="Increase daily hours by 0.5h"
          aria-label={`Increase hours for ${applianceName}`}
          className="w-7 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
        >
          <PlusIcon size={12} className="stroke-[2.5]" />
        </button>
      </div>
      <span className="text-xs text-[var(--text-muted)] font-mono whitespace-nowrap select-none">
        hrs / day
      </span>
    </div>
  );
};

interface AppliancesViewProps {
  appliances: ApplianceRecord[];
  baselineWatts: number;
  isBaselineMeasured?: boolean;
  isLive?: boolean;
  rawPower?: number;
  rate?: number;
  onRateChange?: (newRate: number) => void;
  onOpenCalibration: () => void;
  onMeasureBaseline: () => void;
  onDeleteAppliance: (id: string) => void;
  onDeleteMultipleAppliances?: (ids: string[]) => void;
  onUpdateApplianceHours?: (id: string, hours: number) => void;
  onRetestAppliance?: (appliance: ApplianceRecord) => void;
  focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline" | null;
  onClearFocusTarget?: () => void;
}

export const AppliancesView: React.FC<AppliancesViewProps> = ({
  appliances,
  baselineWatts,
  isBaselineMeasured = false,
  isLive = false,
  rawPower = 0,
  rate = 14.83,
  onRateChange,
  onOpenCalibration,
  onMeasureBaseline,
  onDeleteAppliance,
  onDeleteMultipleAppliances,
  onUpdateApplianceHours,
  onRetestAppliance,
  focusTarget = null,
  onClearFocusTarget
}) => {
  const { success: toastSuccess, info: toastInfo } = useToast();
  const canCalibrate = isBaselineMeasured || appliances.length > 0;
  const [baselineNotice, setBaselineNotice] = useState<{
    type: "success" | "warn";
    message: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Scalable Multi-Appliance Search & Category Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "active" | "high_cost">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;

  // Multi-Select & Bulk Deletion State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const deleteModalBackdropRef = useRef(false);

  useEffect(() => {
    if (!showBulkDeleteModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowBulkDeleteModal(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showBulkDeleteModal]);

  useEffect(() => {
    if (focusTarget === "calibrate") {
      if (canCalibrate) {
        onOpenCalibration();
      } else {
        const el = document.getElementById("zero-out-plug-btn") || document.getElementById("measure-baseline-btn");
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      onClearFocusTarget?.();
    } else if (focusTarget === "baseline") {
      onMeasureBaseline();
      onClearFocusTarget?.();
    }
  }, [focusTarget, canCalibrate, onOpenCalibration, onMeasureBaseline, onClearFocusTarget]);

  // Launch 10-Second High-Precision ESP32 Idle Baseline Calibration Modal
  const handleBaselineClick = () => {
    onMeasureBaseline();
  };

  // Export CSV for Cost Awareness & Thesis Validation Evidence
  const handleExportCsv = () => {
    if (appliances.length === 0) {
      toastInfo("Add appliances before exporting CSV breakdown", "No Data to Export");
      return;
    }
    const headers = [
      "Appliance Name",
      "Calibrated Net Watts (W)",
      "Plug Idle Power Deducted (W)",
      "Daily Hours (hrs/day)",
      "Cost Per Day (PHP)",
      "Cost Per Week (PHP)",
      "Cost Per Month (PHP)",
      "Calibrated Date"
    ];
    const rows = appliances.map((app) => {
      const h = app.dailyHours ?? 4;
      const dailyPhp = ((app.signatureWatts * h) / 1000) * rate;
      const weeklyPhp = dailyPhp * 7;
      const monthlyPhp = dailyPhp * 30;
      return [
        `"${app.name.replace(/"/g, '""')}"`,
        app.signatureWatts.toFixed(2),
        app.baselineWatts.toFixed(2),
        h.toFixed(1),
        dailyPhp.toFixed(2),
        weeklyPhp.toFixed(2),
        monthlyPhp.toFixed(2),
        new Date(app.calibratedAt).toISOString()
      ].join(",");
    });
    const csvContent = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wattwatch-appliance-costs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toastSuccess("Appliance cost breakdown exported as CSV", "CSV Downloaded");
  };

  // Aggregate Day / Week / Month totals across all calibrated appliances
  const totalDailyCost = appliances.reduce((sum, app) => {
    const h = app.dailyHours ?? 4;
    return sum + ((app.signatureWatts * h) / 1000) * rate;
  }, 0);
  const totalWeeklyCost = totalDailyCost * 7;
  const totalMonthlyCost = totalDailyCost * 30;
  const totalMonthlySeverity = getMonthlyCostSeverity(totalMonthlyCost);

  const highestCostAppliance =
    appliances.length > 0
      ? [...appliances].sort(
          (a, b) =>
            b.signatureWatts * (b.dailyHours ?? 4) -
            a.signatureWatts * (a.dailyHours ?? 4)
        )[0]
      : null;

  // Real-time Net Live Power
  const netLiveWatts = isLive ? Math.max(0, rawPower - baselineWatts) : 0;

  // Sort appliances by monthly cost descending (biggest bill impact first)
  const sortedAppliances = [...appliances].sort((a, b) => {
    const aDaily =
      a.modes && a.modes.length > 0
        ? a.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0)
        : a.signatureWatts * (a.dailyHours ?? 4);
    const bDaily =
      b.modes && b.modes.length > 0
        ? b.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0)
        : b.signatureWatts * (b.dailyHours ?? 4);
    return bDaily - aDaily;
  });

  const activeCount = sortedAppliances.filter((app) => {
    return (
      isLive &&
      netLiveWatts > 5 &&
      (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
        (app.modes &&
          app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
        (app.minWatts > 0 &&
          app.maxWatts > 0 &&
          netLiveWatts >= app.minWatts * 0.85 &&
          netLiveWatts <= app.maxWatts * 1.15))
    );
  }).length;

  const highCostCount = sortedAppliances.filter((app) => {
    const dailyHours = app.dailyHours ?? 4;
    const estDailyCost =
      app.modes && app.modes.length > 0
        ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
        : (app.signatureWatts * dailyHours * rate) / 1000;
    return estDailyCost * 30 >= 250;
  }).length;

  const filteredAppliances = sortedAppliances.filter((app) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      if (!app.name.toLowerCase().includes(q)) return false;
    }

    const isAppActive =
      isLive &&
      netLiveWatts > 5 &&
      (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
        (app.modes &&
          app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
        (app.minWatts > 0 &&
          app.maxWatts > 0 &&
          netLiveWatts >= app.minWatts * 0.85 &&
          netLiveWatts <= app.maxWatts * 1.15));

    if (categoryFilter === "active") return isAppActive;

    if (categoryFilter === "high_cost") {
      const dailyHours = app.dailyHours ?? 4;
      const estDailyCost =
        app.modes && app.modes.length > 0
          ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
          : (app.signatureWatts * dailyHours * rate) / 1000;
      return estDailyCost * 30 >= 250;
    }

    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredAppliances.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAppliances = filteredAppliances.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  return (
    <div id="panel-appliances" role="tabpanel" aria-labelledby="tab-appliances" className="w-full px-3.5 sm:px-6 lg:px-10 py-4 sm:py-6 flex flex-col gap-6 sm:gap-7">
      {/* Sleek Minimalist Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-heading)]">
              My Tracked Appliances
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                appliances.length > 0
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                  : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  appliances.length > 0 ? "bg-emerald-500" : "bg-slate-400"
                }`}
              />
              <span>
                {appliances.length} {appliances.length === 1 ? "Appliance" : "Appliances"}
              </span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            See exactly what your appliances cost in real Pesos per day, week, and month with plug background power subtracted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            id="measure-baseline-btn"
            type="button"
            className="btn-vercel-ghost text-xs border-sky-500/30 hover:border-sky-500/50 hover:bg-sky-500/10 text-sky-700 dark:text-sky-300 transition-colors inline-flex items-center"
            onClick={(e) => {
              e.stopPropagation();
              handleBaselineClick();
            }}
            title="Check Plug Idle Draw: Measure how much electricity the smart plug draws when empty"
          >
            <span>Zero Out Plug</span>
            <span className="sr-only">Measure ESP32 Baseline</span>
            <span className="text-sky-400 font-mono ml-1 font-semibold">
              ({isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "Pending"})
            </span>
          </button>

          {appliances.length > 0 && (
            <button
              type="button"
              className="btn-vercel-ghost text-xs border-emerald-500/30 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1.5 transition-colors"
              onClick={handleExportCsv}
              title="Download CSV table of daily, weekly, and monthly appliance costs"
            >
              <FileTextIcon size={13} />
              <span>Export CSV</span>
            </button>
          )}

          <button
            id="calibrate-appliance-btn"
            type="button"
            disabled={!canCalibrate}
            className={`btn-vercel-primary text-xs ${
              !canCalibrate ? "opacity-40 cursor-not-allowed hover:opacity-40" : ""
            }`}
            onClick={(e) => {
              if (canCalibrate) {
                e.stopPropagation();
                onOpenCalibration();
              }
            }}
            title={
              !canCalibrate
                ? "Zero out the plug first before testing appliances"
                : "Calibrate Appliance: Test an appliance's power draw"
            }
          >
            <PlusIcon size={14} />
            <span>Test Appliance</span>
            <span className="sr-only">Calibrate Appliance</span>
          </button>
        </div>
      </div>

      {baselineNotice && (
        <div
          role="status"
          aria-live="polite"
          className={`text-xs font-mono px-4 sm:px-5 py-3 rounded-xl border flex items-center justify-between gap-3 ${
            baselineNotice.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
              : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {baselineNotice.type === "success" ? (
              <CheckIcon size={16} className="shrink-0 text-emerald-400" />
            ) : (
              <AlertCircleIcon size={16} className="shrink-0 text-amber-400" />
            )}
            <span className="leading-relaxed">{baselineNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBaselineNotice(null)}
            className="text-[var(--text-muted)] hover:text-[var(--text-heading)] p-1 rounded transition-colors shrink-0"
            aria-label="Dismiss notice"
          >
            <XIcon size={14} />
          </button>
        </div>
      )}

      {/* Combined Daily, Weekly & Monthly Cost Awareness Summary Strip */}
      {appliances.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5" aria-label="Combined appliance cost summary">
          <div className="bento-card p-5 sm:p-6">
            <span className="text-xs font-mono uppercase text-[var(--text-muted)] block">
              Combined Cost / Day
            </span>
            <strong className="text-2xl font-mono font-bold text-[var(--text-heading)] block mt-1">
              {formatPhp(totalDailyCost)}
            </strong>
            <span className="text-xs font-mono text-[var(--text-dim)]">
              Across {appliances.length} calibrated {appliances.length === 1 ? "appliance" : "appliances"}
            </span>
          </div>

          <div className="bento-card p-5 sm:p-6">
            <span className="text-xs font-mono uppercase text-[var(--text-muted)] block">
              Combined Cost / Week (7d)
            </span>
            <strong className="text-2xl font-mono font-bold text-[var(--text-heading)] block mt-1">
              {formatPhp(totalWeeklyCost)}
            </strong>
            <span className="text-xs font-mono text-[var(--text-dim)]">
              At ₱{rate.toFixed(2)}/kWh tariff rate
            </span>
          </div>

          <div className={`bento-card p-5 sm:p-6 border ${totalMonthlySeverity.boxClass}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase text-[var(--text-muted)]">
                Combined Cost / Month (30d)
              </span>
              <span className={`text-[11px] font-mono font-semibold ${totalMonthlySeverity.textClass}`}>
                {totalMonthlySeverity.label}
              </span>
            </div>
            <strong className={`text-2xl font-mono font-bold block mt-1 ${totalMonthlySeverity.textClass}`}>
              {formatPhp(totalMonthlyCost)}
            </strong>
            <span className="text-xs font-mono text-[var(--text-dim)]">
              Projected 30-day total
            </span>
          </div>

          <div className="bento-card p-5 sm:p-6">
            <span className="text-xs font-mono uppercase text-[var(--text-muted)] block">
              Top Cost Driver
            </span>
            <strong className="text-lg font-sans font-bold text-[var(--text-heading)] truncate block mt-1">
              {highestCostAppliance ? highestCostAppliance.name : "—"}
            </strong>
            <span className="text-xs font-mono text-amber-400">
              {highestCostAppliance
                ? `${formatPhp(((highestCostAppliance.signatureWatts * (highestCostAppliance.dailyHours ?? 4) * 30) / 1000) * rate)} / mo`
                : ""}
            </span>
          </div>
        </section>
      )}

      {/* Tracked Appliances Data Table or Minimalist Empty State */}
      {appliances.length === 0 ? (
        <div className="bento-card empty-state-card appliance-empty-hero relative overflow-hidden text-center p-6 sm:p-10 lg:p-12">
          {/* Subtle background ambient glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-48 bg-gradient-to-b from-emerald-500/10 via-sky-500/5 to-transparent blur-3xl pointer-events-none" aria-hidden="true" />

          {/* Luminous Center Icon Orb with Live State Dot */}
          <div className="relative inline-flex mb-6">
            <div className="empty-state-icon-wrap w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-emerald-500/15 to-sky-500/15 border-2 border-emerald-500/30 flex items-center justify-center shadow-lg shadow-emerald-500/10 relative">
              <ZapIcon size={36} className="text-emerald-500 dark:text-emerald-400 stroke-[2.2]" />
              <span
                className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center ${
                  isLive ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" : "bg-slate-400"
                }`}
                title={isLive ? "Smart plug is connected and live" : "Smart plug in standby"}
              >
                {isLive && <span className="w-2 h-2 rounded-full bg-white animate-ping" />}
              </span>
            </div>
          </div>

          {/* Dynamic Real-Time Smart Plug Live Detection Notification Banner */}
          {isLive && rawPower > 5 && (
            <div className="max-w-xl mx-auto mb-6 p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs sm:text-sm flex flex-col sm:flex-row items-center justify-between gap-3 animate-fade-in shadow-sm">
              <div className="flex items-center gap-2.5 text-left">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                <span>
                  <strong>Active Device Detected ({formatWatts(rawPower)}):</strong> Your smart plug is streaming live power. Calibrate this device now to track its costs.
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCalibration();
                }}
                className="btn-vercel-primary text-xs !h-8 !py-1 !px-3 font-semibold shrink-0 whitespace-nowrap"
              >
                Calibrate Now →
              </button>
            </div>
          )}

          {/* Heading & Subtitle */}
          <div className="max-w-xl mx-auto space-y-2 mb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 mb-1">
              <SparklesIcon size={13} className="text-emerald-500" />
              <span>Step 3 of 4 · Appliance Energy Profile</span>
            </div>
            <h2 className="empty-state-title text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-heading)]">
              No appliances tracked yet
            </h2>
            <p className="empty-state-description text-sm sm:text-base text-[var(--text-muted)] leading-relaxed max-w-lg mx-auto">
              Plug in an appliance and calibrate it to track its net wattage and calculate exact daily, weekly, and monthly electricity costs.
            </p>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 max-w-md mx-auto mb-10 w-full">
            <button
              id={canCalibrate ? "calibrate-appliance-empty-btn" : "zero-out-plug-btn"}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (canCalibrate) {
                  onOpenCalibration();
                } else {
                  onMeasureBaseline();
                }
              }}
              className="btn-vercel-primary text-sm font-bold px-6 py-3 rounded-xl shadow-md w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] active:scale-95 transition-transform"
              title={
                !canCalibrate
                  ? "Zero out the smart plug first with no appliance plugged in"
                  : "Calibrate a new appliance"
              }
            >
              <PlusIcon size={16} />
              <span>{canCalibrate ? "Calibrate Appliance" : "Zero Out Plug First (Step 1)"}</span>
              <span className="sr-only">Calibrate Appliance</span>
            </button>

            {canCalibrate && (
              <button
                type="button"
                onClick={handleBaselineClick}
                className="btn-vercel-ghost text-xs font-mono font-semibold px-4 py-3 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-hover)] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[48px]"
                title="Re-measure smart plug background idle draw"
              >
                <RotateCwIcon size={13} />
                <span>Recheck Plug Idle ({isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "Pending"})</span>
                <span className="sr-only">Measure ESP32 Baseline</span>
              </button>
            )}
          </div>

          {!canCalibrate && (
            <p className="text-xs font-mono text-[var(--text-muted)] flex items-center justify-center gap-1.5 mb-10">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              <span>Zero out the plug background draw first to unlock 100% net accuracy.</span>
            </p>
          )}

          {/* 3-Step "How Calibration Works" Visual Journey Cards */}
          <div className="pt-8 border-t border-[var(--border)] max-w-4xl mx-auto w-full">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-5">
              How Appliance Tracking Works in 3 Simple Steps
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4 text-left">
              {/* Step 1 */}
              <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-emerald-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-mono font-bold text-xs mb-3 border border-emerald-500/20">
                    1
                  </div>
                  <h3 className="font-bold text-sm text-[var(--text-heading)] mb-1">
                    Plug In &amp; Turn On
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    Insert any household device into the smart plug outlet and switch the appliance on.
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center gap-1.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                  <CheckIcon size={12} />
                  <span>Works with any cord</span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-emerald-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-mono font-bold text-xs mb-3 border border-sky-500/20">
                    2
                  </div>
                  <h3 className="font-bold text-sm text-[var(--text-heading)] mb-1">
                    10-Second Test
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    WattWatch measures live wattage and automatically deducts the smart plug's idle power.
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center gap-1.5 text-[11px] font-mono text-sky-600 dark:text-sky-400">
                  <RotateCwIcon size={12} />
                  <span>10 high-precision samples</span>
                </div>
              </div>

              {/* Step 3 */}
              <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-emerald-500/30 transition-all flex flex-col justify-between">
                <div>
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-mono font-bold text-xs mb-3 border border-amber-500/20">
                    3
                  </div>
                  <h3 className="font-bold text-sm text-[var(--text-heading)] mb-1">
                    Track Real Costs
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    See exact ₱/day, ₱/week, and ₱/month costs and enjoy automated device recognition.
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center gap-1.5 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                  <TrendingDownIcon size={12} />
                  <span>Automatic recognition</span>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Popular Home Appliances Preview Strip */}
          <div className="mt-8 pt-6 border-t border-[var(--border)] max-w-4xl mx-auto w-full">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block mb-3">
              Common Household Appliances You Can Test:
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {[
                { name: "Electric Fan", watts: 65, hours: 8 },
                { name: "Refrigerator", watts: 150, hours: 24 },
                { name: "Television", watts: 95, hours: 5 },
                { name: "Rice Cooker", watts: 700, hours: 1.5 },
                { name: "Electric Kettle", watts: 1200, hours: 0.5 },
                { name: "Air Conditioner", watts: 950, hours: 6 }
              ].map((sample) => {
                const sampleMonthlyCost = ((sample.watts * sample.hours * 30) / 1000) * rate;
                return (
                  <button
                    key={sample.name}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canCalibrate) {
                        onOpenCalibration();
                      } else {
                        onMeasureBaseline();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-all text-xs font-mono text-[var(--text-heading)] group cursor-pointer"
                    title={`Click to calibrate a ${sample.name}. Estimated monthly cost: ${formatPhp(sampleMonthlyCost)}`}
                  >
                    <span className="text-emerald-500 group-hover:scale-110 transition-transform">
                      {getApplianceIcon(sample.name, 14)}
                    </span>
                    <span className="font-semibold">{sample.name}</span>
                    <span className="text-[var(--text-dim)] font-normal">(~{sample.watts} W · {formatPhp(sampleMonthlyCost)}/mo)</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="bento-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-heading)]">
                Calibrated Appliance Cost Table
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Compare how much each calibrated appliance costs per day, week, and month
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono uppercase px-3 py-1 rounded-full bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] font-medium">
                Plug Idle Deducted: -{formatWatts(baselineWatts)}
              </span>
              <button
                type="button"
                className="btn-vercel-ghost text-xs py-1 px-3"
                onClick={handleExportCsv}
                title="Download CSV table of daily, weekly, and monthly appliance costs"
              >
                Export CSV
              </button>
            </div>
          </div>

          {/* Scalable Search & Category Filtering Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="relative w-full sm:w-64">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none">
                <SearchIcon size={14} />
              </span>
              <input
                type="text"
                placeholder="Search appliances..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="form-input text-xs w-full pl-9 pr-7 py-1.5 rounded-lg bg-[var(--surface)] font-mono"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                  title="Clear search"
                >
                  <XIcon size={12} />
                </button>
              )}
            </div>

            {/* Quick Filter Tabs */}
            <div className="flex items-center gap-1.5 text-xs font-mono">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg border transition-colors ${
                  categoryFilter === "all"
                    ? "bg-sky-500/15 text-sky-400 border-sky-500/30 font-semibold"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                }`}
              >
                All ({appliances.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("high_cost");
                  setCurrentPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg border transition-colors ${
                  categoryFilter === "high_cost"
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/30 font-semibold"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                }`}
              >
                High Impact ({highCostCount})
              </button>
              {isLive && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("active");
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg border transition-colors ${
                    categoryFilter === "active"
                      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 font-semibold"
                      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  Active ({activeCount})
                </button>
              )}
            </div>
          </div>

          {/* Interactive Batch Multi-Select Action Bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-sky-500/10 border border-sky-500/25 animate-fade-in">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
                <span className="text-xs font-mono font-semibold text-sky-400">
                  {selectedIds.size} {selectedIds.size === 1 ? "appliance" : "appliances"} selected
                </span>
                <span className="text-[var(--text-dim)] text-xs font-mono">·</span>
                {filteredAppliances.some((a) => !selectedIds.has(a.id)) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(selectedIds);
                      filteredAppliances.forEach((a) => next.add(a.id));
                      setSelectedIds(next);
                    }}
                    className="text-xs font-mono text-sky-400 hover:underline"
                  >
                    Select all {filteredAppliances.length}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:underline"
                  >
                    Deselect all
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2.5 py-1 text-xs font-mono rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteModal(true)}
                  className="btn-danger text-xs font-mono !h-7 !min-h-0 !py-1 !px-3 rounded-lg flex items-center gap-1.5 shadow-sm"
                  title="Delete selected appliances"
                >
                  <TrashIcon size={13} />
                  <span>Delete Selected ({selectedIds.size})</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Card List View (< 768px): Touch-friendly, zero horizontal scrolling */}
          <div className="block md:hidden space-y-3">
            {paginatedAppliances.length === 0 ? (
              <div className="py-12 text-center text-xs font-mono text-[var(--text-muted)] bg-[var(--surface)] rounded-xl border border-[var(--border)] p-4">
                {searchQuery ? (
                  <div className="space-y-2">
                    <p>No appliances matching "{searchQuery}"</p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="text-xs font-mono text-sky-500 hover:underline inline-flex items-center gap-1"
                    >
                      <span>Clear search filter</span>
                    </button>
                  </div>
                ) : (
                  "No appliances found in this category filter."
                )}
              </div>
            ) : (
              paginatedAppliances.map((app) => {
                const dailyHours = app.dailyHours ?? 4;
                const isSelected = selectedIds.has(app.id);
                const estDailyCost =
                  app.modes && app.modes.length > 0
                    ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
                    : (app.signatureWatts * dailyHours * rate) / 1000;
                const estMonthlyCost = estDailyCost * 30;
                const costSeverity = getMonthlyCostSeverity(estMonthlyCost);
                const netLiveWatts = isLive ? Math.max(0, rawPower - baselineWatts) : 0;
                const isApplianceActive =
                  isLive &&
                  netLiveWatts > 5 &&
                  (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
                    (app.modes &&
                      app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
                    (app.minWatts > 0 &&
                      app.maxWatts > 0 &&
                      netLiveWatts >= app.minWatts * 0.85 &&
                      netLiveWatts <= app.maxWatts * 1.15));

                return (
                  <div
                    key={`mobile-${app.id}`}
                    className={`p-4 rounded-xl border transition-all ${
                      isSelected
                        ? "bg-sky-500/10 border-sky-500/40 shadow-sm"
                        : isApplianceActive
                        ? "bg-emerald-500/10 border-emerald-500/40 shadow-sm"
                        : "bg-[var(--surface)] border-[var(--border)]"
                    }`}
                  >
                    {/* Top row: Checkbox, Icon, Name, Active Badge & Cost */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border)]">
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          aria-label={`Select ${app.name}`}
                          checked={isSelected}
                          onChange={() => {
                            const next = new Set(selectedIds);
                            if (next.has(app.id)) next.delete(app.id);
                            else next.add(app.id);
                            setSelectedIds(next);
                          }}
                          className="w-5 h-5 rounded border-[var(--border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer shrink-0"
                        />
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isApplianceActive
                              ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40"
                              : "bg-[var(--surface-card)] border border-[var(--border)] text-sky-500"
                          }`}
                        >
                          {getApplianceIcon(app.name, 18)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-bold text-sm text-[var(--text-heading)] truncate">
                              {app.name}
                            </h3>
                            {isApplianceActive && (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold shrink-0">
                                LIVE ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Calibrated: {new Date(app.calibratedAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      {/* Monthly Cost Pill */}
                      <div className="text-right shrink-0">
                        <span className={`text-base font-bold font-mono block ${costSeverity.textClass}`}>
                          {formatPhp(estMonthlyCost)}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">per month</span>
                      </div>
                    </div>

                    {/* Middle row: Net Power Draw & Daily Hours Stepper */}
                    <div className="grid grid-cols-2 gap-3 py-3 border-b border-[var(--border)] items-center">
                      <div>
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                          Power Draw
                        </span>
                        <span className="text-base font-bold font-mono text-[var(--text-heading)] block mt-0.5">
                          {formatWatts(app.signatureWatts)}
                        </span>
                        <span className="text-[10px] text-[var(--text-dim)] font-mono block">
                          Idle: -{formatWatts(app.baselineWatts)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] block mb-1">
                          Daily Hours
                        </span>
                        <DailyHoursInput
                          applianceId={app.id}
                          applianceName={app.name}
                          currentHours={dailyHours}
                          onUpdate={onUpdateApplianceHours}
                        />
                      </div>
                    </div>

                    {/* Bottom row: Cost breakdown & Actions */}
                    <div className="flex items-center justify-between pt-3 gap-2 flex-wrap">
                      <div className="flex items-center gap-3 text-xs font-mono text-[var(--text-muted)]">
                        <span>Day: <strong className="text-[var(--text-heading)]">{formatPhp(estDailyCost)}</strong></span>
                        <span>·</span>
                        <span>Week: <strong className="text-[var(--text-heading)]">{formatPhp(estDailyCost * 7)}</strong></span>
                      </div>

                      {/* Action buttons with minimum 44px touch target */}
                      <div className="flex items-center gap-2">
                        {confirmDeleteId === app.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteAppliance(app.id);
                                setConfirmDeleteId(null);
                              }}
                              className="btn-danger text-xs font-mono !h-8 !py-1 !px-3 rounded-lg shadow-sm font-semibold"
                              aria-label={`Confirm delete ${app.name}`}
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn-vercel-ghost text-xs font-mono !h-8 !py-1 !px-2.5 rounded-lg"
                              aria-label="Cancel delete"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {onRetestAppliance && (
                              <button
                                type="button"
                                onClick={() => onRetestAppliance(app)}
                                className="h-9 px-2.5 rounded-lg text-sky-600 dark:text-sky-400 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors active:scale-95"
                                title={`Retest ${app.name} power`}
                                aria-label={`Retest ${app.name}`}
                              >
                                <RotateCwIcon size={13} />
                                <span>Retest</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(app.id)}
                              className="h-9 px-2.5 rounded-lg text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-xs font-mono font-semibold inline-flex items-center gap-1 transition-colors active:scale-95"
                              title="Remove appliance profile"
                              aria-label={`Remove ${app.name}`}
                            >
                              <TrashIcon size={14} />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (>= 768px): Full 8-column high density table */}
          <div
            className="hidden md:block overflow-x-auto table-responsive rounded-xl border border-[var(--border)] calibrated-table-container min-h-[385px]"
            style={{ minHeight: 385 }}
          >
            <table className="w-full min-w-[900px] text-left border-collapse table-fixed">
              <colgroup>
                <col className="w-[4%]" />
                <col className="w-[24%]" />
                <col className="w-[19%]" />
                <col className="w-[17%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[11%]" />
                <col className="w-[5%]" />
              </colgroup>
              <thead className="bg-[var(--surface)] border-b border-[var(--border)]">
                <tr className="text-xs font-mono uppercase tracking-wider text-[var(--text-heading)] font-bold">
                  <th className="py-3 px-3 text-center w-[40px]">
                    <input
                      type="checkbox"
                      aria-label="Select all appliances on this page"
                      checked={
                        paginatedAppliances.length > 0 &&
                        paginatedAppliances.every((a) => selectedIds.has(a.id))
                      }
                      onChange={() => {
                        const isAllPageSelected =
                          paginatedAppliances.length > 0 &&
                          paginatedAppliances.every((a) => selectedIds.has(a.id));
                        const next = new Set(selectedIds);
                        if (isAllPageSelected) {
                          paginatedAppliances.forEach((a) => next.delete(a.id));
                        } else {
                          paginatedAppliances.forEach((a) => next.add(a.id));
                        }
                        setSelectedIds(next);
                      }}
                      className="w-4 h-4 rounded border-[var(--border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-3 px-4">Appliance</th>
                  <th className="py-3 px-4">Net Power (Plug Idle Subtracted)</th>
                  <th className="py-3 px-4">Daily Est. Use</th>
                  <th className="py-3 px-4">Cost / Day</th>
                  <th className="py-3 px-4">Cost / Week</th>
                  <th className="py-3 px-4">Cost / Month</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-sm font-mono">
                {paginatedAppliances.length === 0 ? (
                  <tr style={{ height: 340 }}>
                    <td colSpan={8} className="py-20 text-center text-xs font-mono text-[var(--text-muted)]">
                      {searchQuery
                        ? `No appliances matching "${searchQuery}"`
                        : "No appliances found in this category filter."}
                    </td>
                  </tr>
                ) : (
                  <>
                    {paginatedAppliances.map((app) => {
                      const dailyHours = app.dailyHours ?? 4;
                      const isSelected = selectedIds.has(app.id);
                      const estDailyCost =
                        app.modes && app.modes.length > 0
                          ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
                          : (app.signatureWatts * dailyHours * rate) / 1000;
                      const estWeeklyCost = estDailyCost * 7;
                      const estMonthlyCost = estDailyCost * 30;
                      const costSeverity = getMonthlyCostSeverity(estMonthlyCost);
                      const netLiveWatts = isLive ? Math.max(0, rawPower - baselineWatts) : 0;
                      const isApplianceActive =
                        isLive &&
                        netLiveWatts > 5 &&
                        (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
                          (app.modes &&
                            app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
                          (app.minWatts > 0 &&
                            app.maxWatts > 0 &&
                            netLiveWatts >= app.minWatts * 0.85 &&
                            netLiveWatts <= app.maxWatts * 1.15));

                      return (
                        <tr
                          key={app.id}
                          className={`table-row-fixed transition-colors ${
                            isSelected
                              ? "bg-sky-500/10 hover:bg-sky-500/15"
                              : isApplianceActive
                              ? "bg-emerald-500/10 hover:bg-emerald-500/15"
                              : "hover:bg-[var(--surface-hover)]"
                          }`}
                          style={{ height: 68 }}
                        >
                          {/* Row Checkbox */}
                          <td className="py-3.5 px-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select ${app.name}`}
                              checked={isSelected}
                              onChange={() => {
                                const next = new Set(selectedIds);
                                if (next.has(app.id)) {
                                  next.delete(app.id);
                                } else {
                                  next.add(app.id);
                                }
                                setSelectedIds(next);
                              }}
                              className="w-4 h-4 rounded border-[var(--border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer align-middle"
                            />
                          </td>
                          {/* Name & Dynamic Icon */}
                          <td className="py-3.5 px-4 overflow-hidden">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center relative shrink-0 ${
                                  isApplianceActive
                                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40 shadow-sm"
                                    : "bg-[var(--surface)] border border-[var(--border)] text-sky-400"
                                }`}
                              >
                                {getApplianceIcon(app.name, 16)}
                                {isApplianceActive && (
                                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-sans font-medium text-[var(--text-heading)] text-base truncate">
                                    {app.name}
                                  </span>
                                  {isApplianceActive && (
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold shrink-0 animate-fade-in">
                                      ACTIVE NOW
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-[var(--text-muted)] truncate">
                                  Calibrated: {new Date(app.calibratedAt).toLocaleDateString()}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Net Power Draw */}
                          <td className="py-3.5 px-4 tabular-nums">
                            <div className="text-base font-bold text-[var(--text-heading)]">
                              {formatWatts(app.signatureWatts)}
                            </div>
                            {app.minWatts > 0 && app.maxWatts > 0 && app.maxWatts - app.minWatts > app.signatureWatts * 0.25 ? (
                              <div className="text-[11px] font-mono text-sky-400 flex items-center gap-1.5 flex-wrap">
                                <span>Range: {formatWatts(app.minWatts)} – {formatWatts(app.maxWatts)}</span>
                                {app.modes && app.modes.length > 0 && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                                    {app.modes.length} Modes
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs text-[var(--text-dim)]">
                                Plug idle deducted (-{formatWatts(app.baselineWatts)})
                              </div>
                            )}
                          </td>

                          {/* Editable Daily Usage Hours */}
                          <td className="py-3.5 px-4 tabular-nums">
                            <DailyHoursInput
                              applianceId={app.id}
                              applianceName={app.name}
                              currentHours={dailyHours}
                              onUpdate={onUpdateApplianceHours}
                            />
                          </td>

                          {/* Cost / Day */}
                          <td className="py-3.5 px-4 tabular-nums text-[var(--text-heading)] font-semibold">
                            {formatPhp(estDailyCost)}
                          </td>

                          {/* Cost / Week */}
                          <td className="py-3.5 px-4 tabular-nums text-[var(--text-heading)] font-semibold">
                            {formatPhp(estWeeklyCost)}
                          </td>

                          {/* Cost / Month (Semantic Color Tier) */}
                          <td className="py-3.5 px-4 tabular-nums">
                            <div className={`text-base font-bold ${costSeverity.textClass}`}>
                              {formatPhp(estMonthlyCost)}
                            </div>
                            <span className={`inline-block mt-0.5 text-[11px] px-2 py-0.5 rounded-full border ${costSeverity.badgeClass}`}>
                              {costSeverity.label}
                            </span>
                          </td>

                          {/* Actions with Retest & 2-step Confirm Delete */}
                          <td className="py-3.5 px-4 text-right">
                            {confirmDeleteId === app.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteAppliance(app.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="btn-danger text-xs font-mono !h-6 !min-h-0 !py-0.5 !px-2.5 rounded-md shadow-sm font-semibold"
                                  aria-label={`Confirm delete ${app.name}`}
                                >
                                  Delete?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="btn-vercel-ghost text-xs font-mono !h-6 !min-h-0 !py-0.5 !px-2 rounded-md"
                                  aria-label="Cancel delete"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {onRetestAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => onRetestAppliance(app)}
                                    className="p-2 rounded-md text-sky-500/80 hover:text-sky-600 hover:bg-sky-500/15 transition-colors"
                                    title={`Retest ${app.name} power`}
                                    aria-label={`Retest ${app.name}`}
                                  >
                                    <RotateCwIcon size={14} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(app.id)}
                                  className="p-2 rounded-md text-red-500/80 hover:text-red-600 hover:bg-red-500/15 transition-colors"
                                  title="Remove appliance profile"
                                  aria-label={`Remove ${app.name}`}
                                >
                                  <TrashIcon size={15} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {paginatedAppliances.length < pageSize &&
                      Array.from({ length: pageSize - paginatedAppliances.length }).map((_, idx) => (
                        <tr
                          key={`empty-filler-${idx}`}
                          className="table-row-fixed table-row-filler select-none pointer-events-none"
                          style={{ height: 68 }}
                          aria-hidden="true"
                        >
                          <td className="py-3.5 px-3 text-center opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                          <td className="py-3.5 px-4 opacity-0">&nbsp;</td>
                        </tr>
                      ))}
                  </>
                )}
              </tbody>
            </table>
          </div>

          {/* Stable Locked-Height Pagination Bar (Zero Movement / Zero CLS) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border)] text-xs font-mono">
            <div className="flex items-center gap-2 flex-wrap text-[var(--text-muted)]">
              <span>
                Showing {filteredAppliances.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredAppliances.length)} of {filteredAppliances.length} {filteredAppliances.length === 1 ? "appliance" : "appliances"}
              </span>
              {categoryFilter !== "all" && (
                <span className="text-[var(--text-dim)]">
                  ({categoryFilter === "high_cost" ? "High Impact" : "Active Now"})
                </span>
              )}
              {selectedIds.size > 0 && (
                <span className="text-sky-400 font-semibold">
                  · {selectedIds.size} selected
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-1"
                aria-label="Previous page"
              >
                <ChevronLeftIcon size={13} />
                <span>Previous</span>
              </button>
              <span className="px-2.5 py-1 text-[var(--text-muted)] font-medium">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-1"
                aria-label="Next page"
              >
                <span>Next</span>
                <ChevronRightIcon size={13} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safety Confirmation Modal for Bulk Appliance Deletion */}
      {showBulkDeleteModal && (
        <div
          className="dialog-backdrop modal-backdrop"
          onMouseDown={(e) => {
            deleteModalBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (deleteModalBackdropRef.current && e.target === e.currentTarget) {
              setShowBulkDeleteModal(false);
            }
            deleteModalBackdropRef.current = false;
          }}
        >
          <div
            className="dialog-box modal-content max-w-lg w-full text-left"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-modal-title"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-[var(--border)] mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-500 border border-red-500/30 flex items-center justify-center shrink-0 shadow-sm">
                  <AlertTriangleIcon size={20} className="stroke-[2.2]" />
                </div>
                <div>
                  <h2 id="bulk-delete-modal-title" className="text-base sm:text-lg font-bold text-[var(--text-heading)]">
                    Delete {selectedIds.size} {selectedIds.size === 1 ? "Appliance" : "Appliances"}?
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Permanent removal · This action cannot be undone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
                aria-label="Close dialog"
              >
                <XIcon size={16} />
              </button>
            </div>

            {/* Contextual Warning Callout */}
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300 mb-4">
              <AlertCircleIcon size={16} className="text-red-500 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                This will permanently remove the saved appliance profiles, power measurements, and monthly cost forecasts for the selected appliances.
              </div>
            </div>

            {/* Selected Appliance List with Categorized Icons */}
            <div className="flex flex-col gap-2 mb-5">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="uppercase tracking-wider text-[var(--text-dim)] font-semibold text-[11px]">
                  Appliances to be deleted ({selectedIds.size}):
                </span>
                <span className="text-red-500 dark:text-red-400 font-semibold text-[11px]">
                  ~{formatWatts(appliances.filter((a) => selectedIds.has(a.id)).reduce((sum, a) => sum + a.signatureWatts, 0))} total combined power
                </span>
              </div>
              <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1.5 p-2 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                {appliances
                  .filter((a) => selectedIds.has(a.id))
                  .map((app) => (
                    <div
                      key={app.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[var(--surface-card)] border border-[var(--border)] text-xs font-mono"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-2">
                        <div className="w-6 h-6 rounded-md bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                          {getApplianceIcon(app.name, 13)}
                        </div>
                        <span className="font-sans font-medium text-[var(--text-heading)] truncate text-sm">
                          {app.name}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-bold text-[var(--text-heading)]">
                          {formatWatts(app.signatureWatts)}
                        </span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="btn-vercel-ghost text-xs font-mono px-4 py-2 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const idsToDelete = Array.from(selectedIds);
                  if (onDeleteMultipleAppliances) {
                    onDeleteMultipleAppliances(idsToDelete);
                  } else {
                    idsToDelete.forEach((id) => onDeleteAppliance(id));
                  }
                  setSelectedIds(new Set());
                  setShowBulkDeleteModal(false);
                }}
                className="btn-danger text-xs font-mono px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm font-semibold"
              >
                <TrashIcon size={14} />
                <span>Yes, Delete {selectedIds.size} {selectedIds.size === 1 ? "Appliance" : "Appliances"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Floating Action Button (FAB) for Instant Calibration */}
      {appliances.length > 0 && (
        <div className="block md:hidden fixed right-4 bottom-20 z-30 pointer-events-auto">
          <button
            type="button"
            disabled={!canCalibrate}
            onClick={(e) => {
              if (canCalibrate) {
                e.stopPropagation();
                onOpenCalibration();
              } else {
                onMeasureBaseline();
              }
            }}
            className="h-12 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xl shadow-emerald-900/30 flex items-center gap-2 active:scale-95 border border-emerald-400/40 transition-all"
            aria-label="Calibrate new appliance"
            title="Calibrate a new appliance"
          >
            <PlusIcon size={16} className="stroke-[2.5]" />
            <span>+ Test Appliance</span>
          </button>
        </div>
      )}
    </div>
  );
};
