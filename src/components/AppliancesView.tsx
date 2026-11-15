"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import type { ApplianceRecord } from "@/types";
import {
  formatWatts,
  formatPhp,
  formatDailyRuntime,
  roundDailyHours,
  MIN_DAILY_RUNTIME_HOURS,
  getMonthlyCostSeverity
} from "@/lib/formatters";
import {
  calculateApplianceModeScenarios,
  getEffectiveDailyHours,
  getEffectiveDailyKwh,
  getEffectiveWeightedWatts
} from "@/lib/calculations";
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
  ChevronDownIcon,
  SearchIcon,
  FileTextIcon,
  EditIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { EditApplianceModal } from "@/components/EditApplianceModal";
import { useToast } from "@/components/ui/Toast";

interface DailyHoursInputProps {
  applianceId: string;
  applianceName: string;
  currentHours: number;
  onUpdate?: (id: string, hours: number) => void;
}

const toDisplayStr = (hours: number, unit: "min" | "hr") =>
  unit === "min"
    ? String(Math.max(1, Math.min(1440, Math.round(hours * 60))))
    : String(Number(hours.toFixed(2)));

const DailyHoursInput: React.FC<DailyHoursInputProps> = React.memo(({
  applianceId,
  applianceName,
  currentHours,
  onUpdate
}) => {
  const [unit, setUnit] = useState<"min" | "hr">(() => (currentHours < 1 ? "min" : "hr"));
  const [val, setVal] = useState<string>(() => toDisplayStr(currentHours, currentHours < 1 ? "min" : "hr"));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!isFocused) {
      const preferredUnit: "min" | "hr" = currentHours < 1 ? "min" : unit;
      if (currentHours < 1 && unit !== "min") {
        setUnit("min");
      }
      setVal(toDisplayStr(currentHours, preferredUnit));
    }
  }, [currentHours, isFocused, unit]);

  const commitValue = (targetStr: string) => {
    const parsed = parseFloat(targetStr);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setVal(toDisplayStr(currentHours, unit));
      return;
    }
    const rawHours = unit === "min" ? parsed / 60 : parsed;
    const clamped = roundDailyHours(rawHours, MIN_DAILY_RUNTIME_HOURS);
    setVal(toDisplayStr(clamped, unit));
    if (Math.abs(clamped - currentHours) > 0.0001 && onUpdate) {
      onUpdate(applianceId, clamped);
    }
  };

  const handleStep = (deltaUnits: number) => {
    const curVal = parseFloat(val);
    const base = Number.isFinite(curVal) ? curVal : Number(toDisplayStr(currentHours, unit));
    const nextRaw = base + deltaUnits;
    const nextHours =
      unit === "min"
        ? roundDailyHours(Math.min(1440, Math.max(1, Math.round(nextRaw))) / 60, MIN_DAILY_RUNTIME_HOURS)
        : roundDailyHours(Math.min(24, Math.max(0.5, Number(nextRaw.toFixed(2)))), MIN_DAILY_RUNTIME_HOURS);
    setVal(toDisplayStr(nextHours, unit));
    if (Math.abs(nextHours - currentHours) > 0.0001 && onUpdate) {
      onUpdate(applianceId, nextHours);
    }
  };

  const toggleUnit = (nextUnit: "min" | "hr") => {
    if (nextUnit === unit) return;
    const parsed = parseFloat(val);
    const hoursNow = Number.isFinite(parsed) && parsed > 0
      ? roundDailyHours(unit === "min" ? parsed / 60 : parsed, MIN_DAILY_RUNTIME_HOURS)
      : currentHours;
    setUnit(nextUnit);
    setVal(toDisplayStr(hoursNow, nextUnit));
  };

  const numericVal = parseFloat(val) || 0;
  const isAtMin = unit === "min" ? numericVal <= 1 : numericVal <= 0.5;
  const isAtMax = unit === "min" ? numericVal >= 1440 : numericVal >= 24;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <div className="daily-hours-stepper h-11 lg:h-9 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/20 transition-all shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => handleStep(unit === "min" ? -5 : -0.5)}
          disabled={isAtMin}
          title={unit === "min" ? "Decrease daily runtime by 5 min" : "Decrease daily hours by 0.5h"}
          aria-label={`Decrease daily runtime for ${applianceName}`}
          className="w-11 lg:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
        >
          <MinusIcon size={12} className="stroke-[2.5]" />
        </button>
        <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
        <input
          type="number"
          min={unit === "min" ? "1" : "0.02"}
          max={unit === "min" ? "1440" : "24"}
          step={unit === "min" ? "1" : "any"}
          inputMode="decimal"
          aria-label={`Daily ${unit === "min" ? "minutes" : "hours"} for ${applianceName}`}
          className="daily-hours-input w-12 h-full bg-transparent text-xs font-mono font-bold text-center text-[var(--text-heading)] border-0 outline-none ring-0 shadow-none focus:outline-none focus:ring-0 focus:border-0 p-0 m-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          style={{ border: "none", outline: "none", boxShadow: "none", background: "transparent", backgroundColor: "transparent" }}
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
              setVal(toDisplayStr(currentHours, unit));
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />
        <button
          type="button"
          onClick={() => handleStep(unit === "min" ? 5 : 0.5)}
          disabled={isAtMax}
          title={unit === "min" ? "Increase daily runtime by 5 min" : "Increase daily hours by 0.5h"}
          aria-label={`Increase daily runtime for ${applianceName}`}
          className="w-11 lg:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-sky-500 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
        >
          <PlusIcon size={12} className="stroke-[2.5]" />
        </button>
      </div>
      <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 shrink-0">
        {(["min", "hr"] as const).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => toggleUnit(u)}
            className={`px-2 py-1 min-h-[30px] lg:min-h-[26px] rounded-md text-xs font-mono font-bold transition-colors ${
              unit === u
                ? "bg-sky-600 text-white"
                : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            }`}
          >
            {u}
          </button>
        ))}
      </div>
      <span className="text-xs text-[var(--text-muted)] font-mono whitespace-nowrap select-none">
        / day
      </span>
    </div>
  );
});
DailyHoursInput.displayName = "DailyHoursInput";

interface AppliancesViewProps {
  appliances: ApplianceRecord[];
  baselineWatts: number;
  isBaselineMeasured?: boolean;
  isLive?: boolean;
  isPaired?: boolean;
  rawPower?: number;
  rate?: number;
  onRateChange?: (newRate: number) => void;
  onOpenCalibration: () => void;
  onMeasureBaseline: () => void;
  onDeleteAppliance: (id: string) => void;
  onDeleteMultipleAppliances?: (ids: string[]) => void;
  onUpdateApplianceHours?: (id: string, hours: number) => void;
  onRetestAppliance?: (appliance: ApplianceRecord) => void;
  onEditAppliance?: (appliance: ApplianceRecord) => void;
  onOpenPairModal?: () => void;
  focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline" | null;
  onClearFocusTarget?: () => void;
}

export const AppliancesView: React.FC<AppliancesViewProps> = React.memo(({
  appliances,
  baselineWatts,
  isBaselineMeasured = false,
  isLive = false,
  isPaired = false,
  rawPower = 0,
  rate = 14.83,
  onRateChange,
  onOpenCalibration,
  onMeasureBaseline,
  onDeleteAppliance,
  onDeleteMultipleAppliances,
  onUpdateApplianceHours,
  onRetestAppliance,
  onEditAppliance,
  onOpenPairModal,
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
  const [editingAppliance, setEditingAppliance] = useState<ApplianceRecord | null>(null);
  const [expandedModeApplianceId, setExpandedModeApplianceId] = useState<string | null>(null);
  const [expandedMobileCardId, setExpandedMobileCardId] = useState<string | null>(null);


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
    document.body.classList.add("modal-open");
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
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
      const h = getEffectiveDailyHours(app);
      const effectiveWatts = getEffectiveWeightedWatts(app);
      const dailyPhp = getEffectiveDailyKwh(app) * rate;
      const weeklyPhp = dailyPhp * 7;
      const monthlyPhp = dailyPhp * 30;
      return [
        `"${app.name.replace(/"/g, '""')}"`,
        effectiveWatts.toFixed(2),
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

  // Aggregate Day / Week / Month totals across all calibrated appliances (honoring multi-mode profiles)
  const totalDailyCost = appliances.reduce((sum, app) => {
    return sum + getEffectiveDailyKwh(app) * rate;
  }, 0);
  const totalWeeklyCost = totalDailyCost * 7;
  const totalMonthlyCost = totalDailyCost * 30;
  const totalMonthlySeverity = getMonthlyCostSeverity(totalMonthlyCost);

  const highestCostAppliance = useMemo(() => {
    if (appliances.length === 0) return null;
    return [...appliances].sort(
      (a, b) => getEffectiveDailyKwh(b) - getEffectiveDailyKwh(a)
    )[0] ?? null;
  }, [appliances]);

  // Real-time Net Live Power (only active when hardware is streaming AND paired to user)
  const effectiveIsLive = isLive && isPaired;
  const netLiveWatts = effectiveIsLive ? Math.max(0, rawPower - baselineWatts) : 0;

  // Sort appliances by monthly cost descending (biggest bill impact first)
  const sortedAppliances = useMemo(() => {
    return [...appliances].sort((a, b) => {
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
  }, [appliances]);

  const activeCount = useMemo(() => {
    return sortedAppliances.filter((app) => {
      return (
        effectiveIsLive &&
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
  }, [sortedAppliances, effectiveIsLive, netLiveWatts]);

  const highCostCount = useMemo(() => {
    return sortedAppliances.filter((app) => {
      const dailyHours = app.dailyHours ?? 4;
      const estDailyCost =
        app.modes && app.modes.length > 0
          ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
          : (app.signatureWatts * dailyHours * rate) / 1000;
      return estDailyCost * 30 >= 250;
    }).length;
  }, [sortedAppliances, rate]);

  const filteredAppliances = useMemo(() => {
    return sortedAppliances.filter((app) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        if (!app.name.toLowerCase().includes(q)) return false;
      }

      const isAppActive =
        effectiveIsLive &&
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
  }, [sortedAppliances, searchQuery, effectiveIsLive, netLiveWatts, categoryFilter, rate]);

  const totalPages = Math.max(1, Math.ceil(filteredAppliances.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAppliances = filteredAppliances.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  return (
    <div id="panel-appliances" role="tabpanel" aria-labelledby="tab-appliances" className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-6 flex flex-col gap-3.5 sm:gap-6">
      {/* Sleek Minimalist Page Header Bento Card */}
      <section
        className="bento-card p-3 sm:p-5 lg:p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-4 border border-emerald-500/25 dark:border-emerald-500/20 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-emerald-500/[0.04] shadow-md shadow-emerald-500/5 dark:shadow-emerald-500/5 relative z-10 min-w-0 max-w-full"
        aria-label="Tracked appliances header"
      >
        <div className="max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="text-lg sm:text-2xl lg:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
              My Tracked Appliances
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-colors ${
                appliances.length > 0
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                  : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  appliances.length > 0 ? "bg-emerald-500 animate-pulse shadow-sm shadow-emerald-500/50" : "bg-slate-400"
                }`}
              />
              <span>
                {appliances.length} {appliances.length === 1 ? "Appliance" : "Appliances"}
              </span>
            </span>
          </div>
          <p className="hidden sm:block text-xs sm:text-sm lg:text-base text-[var(--text-muted)] mt-1.5 leading-relaxed">
            See exactly what your appliances cost in real Pesos per day, week, and month with plug background power subtracted.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2 sm:gap-2.5 w-full md:w-auto shrink-0 pt-0.5 md:pt-0 min-w-0 max-w-full">
          <button
            id="calibrate-appliance-btn"
            type="button"
            disabled={!canCalibrate}
            className={`btn-vercel-primary sm:order-last text-xs sm:text-sm py-2.5 sm:py-2 px-3 sm:px-4.5 rounded-xl inline-flex items-center justify-center gap-1.5 sm:gap-2 font-bold shadow-md shadow-emerald-500/20 w-full sm:w-auto whitespace-nowrap min-w-0 min-h-[44px] sm:min-h-[38px] ${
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
                ? "Zero out the plug first before adding appliances"
                : "Add Appliance: Measure an appliance's power draw"
            }
          >
            <PlusIcon size={15} className="shrink-0" />
            <span className="truncate">Add Appliance</span>
            <span className="sr-only">Calibrate Appliance</span>
          </button>

          <button
            id="measure-baseline-btn"
            type="button"
            className="btn-vercel-ghost w-full sm:w-auto sm:flex-none text-xs sm:text-sm py-2 px-3 sm:px-4 rounded-xl border-sky-500/30 hover:border-sky-500/50 hover:bg-sky-500/10 text-sky-700 dark:text-sky-300 transition-colors inline-flex items-center justify-center font-semibold shadow-xs whitespace-nowrap min-w-0 min-h-[44px] sm:min-h-[38px]"
            onClick={(e) => {
              e.stopPropagation();
              handleBaselineClick();
            }}
            title="Zero Out Plug: Measure how much electricity the empty smart plug draws"
          >
            <span className="truncate">Zero Out Plug</span>
            <span className="sr-only">Measure ESP32 Baseline</span>
            <span className="text-sky-500 dark:text-sky-400 font-mono ml-1 sm:ml-1.5 font-bold shrink-0">
              ({isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "Pending"})
            </span>
          </button>

          {appliances.length > 0 && (
            <button
              type="button"
              className="btn-vercel-ghost w-full sm:w-auto sm:flex-none text-xs sm:text-sm py-2 px-3 sm:px-4 rounded-xl border-emerald-500/30 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors shadow-xs whitespace-nowrap min-w-0 min-h-[44px] sm:min-h-[38px]"
              onClick={handleExportCsv}
              title="Download CSV table of daily, weekly, and monthly appliance costs"
            >
              <FileTextIcon size={15} className="shrink-0" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </section>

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
        <>
          {/* Minimalist Mobile Summary Pill Bar (< 640px): Replaces 4 large stacked boxes to bring appliances into immediate view */}
          <section
            className="sm:hidden bento-card px-3 py-2.5 rounded-xl border border-[var(--border)] flex items-center justify-between gap-2 shadow-xs"
            aria-label="Mobile combined appliance cost summary"
          >
            <div className="min-w-0">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Est. Total (30d)
              </span>
              <strong className={`text-sm font-mono font-bold block leading-tight tabular-nums ${totalMonthlySeverity.textClass}`}>
                {formatPhp(totalMonthlyCost)}/mo
              </strong>
            </div>
            <div className="h-6 w-px bg-[var(--border)] shrink-0" />
            <div className="min-w-0 text-center">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Daily
              </span>
              <strong className="text-xs font-mono font-bold text-[var(--text-heading)] block tabular-nums">
                {formatPhp(totalDailyCost)}/d
              </strong>
            </div>
            <div className="h-6 w-px bg-[var(--border)] shrink-0" />
            <div className="min-w-0 flex-1 text-right">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Top Driver
              </span>
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 truncate block">
                {highestCostAppliance ? highestCostAppliance.name : "—"}
              </span>
            </div>
          </section>

          {/* Desktop / Tablet Full 4-Card Summary Grid (>= 640px) */}
          <section className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Combined appliance cost summary">
          <div className="bento-card p-3 sm:p-4 xl:p-5 border border-[var(--border)] hover:border-emerald-500/30 transition-all shadow-xs min-w-0">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
              Daily Cost
            </span>
            <strong className="text-base sm:text-xl lg:text-2xl font-mono font-bold text-[var(--text-heading)] block mt-0.5 sm:mt-1.5 truncate">
              {formatPhp(totalDailyCost)}
            </strong>
            <span className="text-xs sm:text-sm font-mono font-medium text-slate-600 dark:text-slate-300 truncate block mt-0.5 sm:mt-1.5">
              Across {appliances.length} {appliances.length === 1 ? "appliance" : "appliances"}
            </span>
          </div>

          <div className="bento-card p-3 sm:p-4 xl:p-5 border border-[var(--border)] hover:border-emerald-500/30 transition-all shadow-xs min-w-0">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
              Weekly Cost (7d)
            </span>
            <strong className="text-base sm:text-xl lg:text-2xl font-mono font-bold text-[var(--text-heading)] block mt-0.5 sm:mt-1.5 truncate">
              {formatPhp(totalWeeklyCost)}
            </strong>
            <span className="text-xs sm:text-sm font-mono font-medium text-slate-600 dark:text-slate-300 truncate block mt-0.5 sm:mt-1.5">
              At ₱{rate.toFixed(2)}/kWh
            </span>
          </div>

          <div className={`bento-card p-3 sm:p-4 xl:p-5 border ${totalMonthlySeverity.boxClass} shadow-xs min-w-0`}>
            <div className="flex items-center justify-between gap-1 min-w-0">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Monthly Cost (30d)
              </span>
              <span className={`text-xs font-mono font-bold ${totalMonthlySeverity.textClass} hidden xl:inline shrink-0`}>
                {totalMonthlySeverity.label}
              </span>
            </div>
            <strong className={`text-base sm:text-xl lg:text-2xl font-mono font-bold block mt-0.5 sm:mt-1.5 truncate ${totalMonthlySeverity.textClass}`}>
              {formatPhp(totalMonthlyCost)}
            </strong>
            <span className="text-xs sm:text-sm font-mono font-medium text-slate-600 dark:text-slate-300 truncate block mt-0.5 sm:mt-1.5">
              Projected 30-day total
            </span>
          </div>

          <div className="bento-card p-3 sm:p-4 xl:p-5 border border-[var(--border)] hover:border-amber-500/30 transition-all shadow-xs min-w-0">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
              Top Cost Driver
            </span>
            <strong className="text-sm sm:text-lg lg:text-xl font-sans font-bold text-[var(--text-heading)] break-words line-clamp-2 block mt-0.5 sm:mt-1.5">
              {highestCostAppliance ? highestCostAppliance.name : "—"}
            </strong>
            <span className="text-xs sm:text-sm font-mono font-bold text-amber-600 dark:text-amber-400 truncate block mt-0.5 sm:mt-1.5">
              {highestCostAppliance
                ? `${formatPhp(((highestCostAppliance.signatureWatts * (highestCostAppliance.dailyHours ?? 4) * 30) / 1000) * rate)} / mo`
                : ""}
            </span>
          </div>
          </section>
        </>
      )}

      {/* Tracked Appliances Data Table or Minimalist Empty State */}
      {appliances.length === 0 ? (
        <div className="bento-card empty-state-card relative overflow-hidden text-center py-7 px-4 sm:py-14 sm:px-8">
          {/* Subtle background ambient glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-32 bg-gradient-to-b from-emerald-500/10 via-sky-500/5 to-transparent blur-3xl pointer-events-none" aria-hidden="true" />

          {/* Luminous Center Icon Orb with Live State Dot */}
          <div className="relative inline-flex mb-3 sm:mb-4">
            <div className="empty-state-icon-wrap w-13 h-13 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-sky-500/15 border-2 border-emerald-500/30 flex items-center justify-center shadow-lg shadow-emerald-500/10 relative p-3">
              <ZapIcon size={26} className="text-emerald-500 dark:text-emerald-400 stroke-[2.2]" />
              <span
                className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center ${
                  effectiveIsLive ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" : "bg-slate-400"
                }`}
                title={effectiveIsLive ? "Smart plug is paired, connected and live" : "Smart plug not paired or in standby"}
              >
                {effectiveIsLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />}
              </span>
            </div>
          </div>

          {/* Dynamic Real-Time Smart Plug Live Detection Notification Banner */}
          {effectiveIsLive && rawPower > 5 && (
            <div className="max-w-md mx-auto mb-3.5 sm:mb-5 p-2.5 sm:p-3 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs sm:text-sm flex items-center justify-between gap-2.5 animate-fade-in shadow-sm">
              <div className="flex items-center gap-2 text-left">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                <span>
                  <strong>Active Load ({formatWatts(rawPower)}):</strong> Streaming live power.
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCalibration();
                }}
                className="btn-vercel-primary text-xs !h-7 !py-0.5 !px-2.5 font-semibold shrink-0 whitespace-nowrap"
              >
                Add Appliance →
              </button>
            </div>
          )}

          {/* Heading & Subtitle */}
          <div className="max-w-md mx-auto space-y-1.5 mb-4 sm:mb-6">
            <h2 className="empty-state-title text-lg sm:text-2xl font-bold tracking-tight text-[var(--text-heading)]">
              No appliances tracked yet
            </h2>
            <p className="empty-state-description text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed max-w-sm mx-auto">
              Plug in an appliance and measure its draw to track live wattage and see exact daily, weekly, and monthly electricity costs.
            </p>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 max-w-md mx-auto w-full">
            {!isPaired && !canCalibrate && onOpenPairModal ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPairModal();
                  }}
                  className="btn-vercel-primary text-xs sm:text-sm font-bold px-5 py-2.5 sm:py-3 rounded-xl shadow-md w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] active:scale-95 transition-transform"
                >
                  <ZapIcon size={15} />
                  <span>Connect Smart Plug (Step 1)</span>
                </button>
                <button
                  id="zero-out-plug-btn"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMeasureBaseline();
                  }}
                  className="btn-vercel-ghost text-xs font-mono font-semibold px-4 py-2.5 sm:py-3 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-hover)] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                  title="Zero out the smart plug with no appliance plugged in"
                >
                  <RotateCwIcon size={13} />
                  <span>Zero Out Plug</span>
                  <span className="sr-only">Calibrate Appliance</span>
                </button>
              </>
            ) : (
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
                className="btn-vercel-primary text-xs sm:text-sm font-bold px-5 py-2.5 sm:py-3 rounded-xl shadow-md w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] active:scale-95 transition-transform"
                title={
                  !canCalibrate
                    ? "Zero out the smart plug first with no appliance plugged in"
                    : "Add and profile a new appliance"
                }
              >
                <PlusIcon size={15} />
                <span>{canCalibrate ? "Add Appliance" : "Zero Out Plug First (Step 1)"}</span>
                <span className="sr-only">Calibrate Appliance</span>
              </button>
            )}

            {canCalibrate && (
              <button
                type="button"
                onClick={handleBaselineClick}
                className="btn-vercel-ghost text-xs font-mono font-semibold px-4 py-2.5 sm:py-3 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-hover)] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                title="Re-measure empty plug standby draw so wattage stays 100% net"
              >
                <RotateCwIcon size={13} />
                <span>Zero Out Plug ({isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "Pending"})</span>
                <span className="sr-only">Measure ESP32 Baseline</span>
              </button>
            )}
          </div>

          {!canCalibrate && (
            <p className="text-xs font-mono text-[var(--text-muted)] flex items-center justify-center gap-1.5 mt-3 sm:mt-4">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span>
                {!isPaired
                  ? "Connect your smart plug first, then zero out the empty plug for 100% accuracy."
                  : "Zero out the plug background draw first to unlock 100% net accuracy."}
              </span>
              <span className="sr-only">Measure ESP32 Baseline</span>
            </p>
          )}
        </div>
      ) : (
        <div className="bento-card perf-contain-section min-w-0 w-full max-w-full overflow-hidden p-3.5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[var(--text-heading)]">
                Tracked Appliance Cost Table
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Compare how much each saved appliance costs per day, week, and month
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-mono uppercase px-3 py-1 rounded-full bg-[var(--surface-sunken)] text-[var(--text-heading)] border border-[var(--btn-secondary-border)] font-semibold"
                title="Empty smart plug standby power subtracted from every reading"
              >
                Empty Plug Offset: -{formatWatts(baselineWatts)}
              </span>
            </div>
          </div>

          {/* Scalable Search & Category Filtering Bar */}
          <div className="appliances-toolbar">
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
                className="form-input text-xs w-full min-h-[44px] sm:min-h-[36px] pl-9 pr-10 sm:pr-7 py-2 sm:py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--btn-secondary-border)] font-mono"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-0 sm:right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <XIcon size={12} />
                </button>
              )}
            </div>

            {/* Quick Filter Tabs */}
            <div className="flex items-center gap-1.5 text-xs font-mono flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setCurrentPage(1);
                }}
                className={`inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 rounded-lg border transition-colors ${
                  categoryFilter === "all"
                    ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40 font-bold shadow-xs"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)]"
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
                className={`inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 rounded-lg border transition-colors ${
                  categoryFilter === "high_cost"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 font-bold shadow-xs"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)]"
                }`}
              >
                High Impact ({highCostCount})
              </button>
              {effectiveIsLive && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("active");
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 rounded-lg border transition-colors ${
                    categoryFilter === "active"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-bold shadow-xs"
                      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)]"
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
                    className="inline-flex items-center min-h-[44px] sm:min-h-[32px] px-1 text-xs font-mono text-sky-400 hover:underline"
                  >
                    Select all {filteredAppliances.length}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="inline-flex items-center min-h-[44px] sm:min-h-[32px] px-1 text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:underline"
                  >
                    Deselect all
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-3 py-1.5 sm:py-1 text-xs font-mono rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteModal(true)}
                  className="btn-danger text-xs font-mono min-h-[44px] sm:min-h-[32px] py-1.5 sm:py-1 px-3 rounded-lg flex items-center gap-1.5 shadow-sm"
                  title="Delete selected appliances"
                >
                  <TrashIcon size={13} />
                  <span>Delete Selected ({selectedIds.size})</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Compact Expandable List (< 768px): Minimal vertical height, full name wrapping */}
          <div className="calibrated-mobile-cards space-y-2">
            {paginatedAppliances.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono text-[var(--text-muted)] bg-[var(--surface)] rounded-xl border border-[var(--border)] p-4">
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
                const netLiveWatts = effectiveIsLive ? Math.max(0, rawPower - baselineWatts) : 0;
                const scenarios = calculateApplianceModeScenarios(app.modes, dailyHours, rate);
                const isApplianceActive =
                  effectiveIsLive &&
                  netLiveWatts > 5 &&
                  (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
                    (app.modes &&
                      app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
                    (app.minWatts > 0 &&
                      app.maxWatts > 0 &&
                      netLiveWatts >= app.minWatts * 0.85 &&
                      netLiveWatts <= app.maxWatts * 1.15));
                const isCardExpanded = expandedMobileCardId === app.id || confirmDeleteId === app.id;

                return (
                  <div
                    key={`mobile-${app.id}`}
                    className={`calibrated-mobile-card p-2.5 rounded-xl transition-all ${
                      isSelected
                        ? "bg-sky-500/10 border-sky-500/50 shadow-sm"
                        : isApplianceActive
                        ? "bg-emerald-500/10 border-emerald-500/50 shadow-sm"
                        : ""
                    }`}
                  >
                    {/* Compact Summary Row: Grid enforces hard width boundary on long unbroken appliance names */}
                    <div className="appliance-mobile-card-row">
                      <label
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] -ml-1.5 cursor-pointer shrink-0"
                        aria-label={`Select ${app.name}`}
                      >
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
                          className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer shrink-0"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMobileCardId((prev) => (prev === app.id ? null : app.id))
                        }
                        aria-expanded={isCardExpanded}
                        aria-label={`${isCardExpanded ? "Collapse" : "Expand"} details for ${app.name}`}
                        className="w-full min-w-0 block text-left cursor-pointer"
                      >
                        <div className="appliance-mobile-card-head">
                          <div
                            className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isApplianceActive
                                ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40"
                                : "bg-[var(--surface-sunken)] border border-[var(--border)] text-sky-600 dark:text-sky-400"
                            }`}
                          >
                            {getApplianceIcon(app.name, 16, "", app.category)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-bold text-[13.5px] leading-snug text-[var(--text-heading)] ww-wrap-anywhere">
                              {app.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono text-[var(--text-muted)] mt-0.5">
                              <span>{formatWatts(app.signatureWatts)}</span>
                              <span>·</span>
                              <span>{formatDailyRuntime(dailyHours)}/day</span>
                              {scenarios.hasModes && (
                                <span className="px-1.5 py-0 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[11px] font-semibold">
                                  {app.modes?.length || 2} speeds
                                </span>
                              )}
                              {isApplianceActive && (
                                <span className="text-[11px] font-mono px-1.5 py-0 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold">
                                  LIVE
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 pt-0.5 pl-1">
                            <div className="text-right tabular-nums">
                              <span className={`text-[13px] font-bold font-mono block leading-tight ${costSeverity.textClass}`}>
                                {formatPhp(estMonthlyCost)}
                              </span>
                              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 block">
                                / month
                              </span>
                            </div>
                            <span
                              className={`w-6 h-6 rounded-md border flex items-center justify-center transition-transform ${
                                isCardExpanded
                                  ? "bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300 rotate-180"
                                  : "bg-[var(--surface-sunken)] border-[var(--border)] text-[var(--text-muted)]"
                              }`}
                            >
                              <ChevronDownIcon size={14} />
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Expanded Details Drawer (Hours Stepper, Day/Week Cost, Speed Modes, Actions) */}
                    {isCardExpanded && (
                      <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50/90 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-800 space-y-2.5 animate-fade-in">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--text-muted)] pb-2 border-b border-[var(--border)]">
                          <span>
                            Net: <strong className="text-[var(--text-heading)]">{formatWatts(app.signatureWatts)} avg</strong>
                          </span>
                          <span>
                            Plug idle: <strong className="text-[var(--text-heading)]">-{formatWatts(app.baselineWatts)}</strong>
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 items-center pb-2 border-b border-[var(--border)]">
                          <div className="min-w-0 text-xs font-mono">
                            <div className="text-[var(--text-muted)] truncate">
                              Day: <strong className="text-[var(--text-heading)]">{formatPhp(estDailyCost)}</strong>
                            </div>
                            <div className="text-[var(--text-muted)] truncate mt-0.5">
                              Week: <strong className="text-[var(--text-heading)]">{formatPhp(estDailyCost * 7)}</strong>
                            </div>
                          </div>
                          <div className="flex justify-end">
                            <DailyHoursInput
                              applianceId={app.id}
                              applianceName={app.name}
                              currentHours={dailyHours}
                              onUpdate={onUpdateApplianceHours}
                            />
                          </div>
                        </div>

                        {scenarios.hasModes && (
                          <div className="space-y-2 pb-2 border-b border-[var(--border)] text-xs font-mono">
                            <div className="flex items-center justify-between gap-1 flex-wrap text-slate-700 dark:text-slate-300">
                              <span className="font-bold">
                                Speeds ({formatDailyRuntime(scenarios.totalDailyHours)} total)
                              </span>
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full">
                                Save {formatPhp(scenarios.monthlySavingsDelta)}/mo on Eco
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-1.5">
                              {scenarios.modes.map((m, idx) => (
                                <div
                                  key={m.name}
                                  className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                                    idx === 0
                                      ? "bg-emerald-500/[0.08] border-emerald-500/25 text-emerald-950 dark:text-emerald-200"
                                      : "bg-amber-500/[0.08] border-amber-500/25 text-amber-950 dark:text-amber-200"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <strong className="block text-xs font-bold break-words">
                                      {m.name} ({formatWatts(m.watts)})
                                    </strong>
                                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                      {formatPhp(m.hourlyCost)}/hr · {formatDailyRuntime(m.dailyHours)}/day
                                    </span>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                                      {formatPhp(m.monthlyCost)}
                                    </span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      / month
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div>
                          {confirmDeleteId === app.id ? (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteAppliance(app.id);
                                  setConfirmDeleteId(null);
                                  setExpandedMobileCardId(null);
                                }}
                                className="btn-danger text-xs font-mono !min-h-[44px] !py-1.5 !px-3.5 rounded-lg shadow-sm font-semibold"
                                aria-label={`Confirm delete ${app.name}`}
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="btn-vercel-ghost text-xs font-mono !min-h-[44px] !py-1.5 !px-3 rounded-lg"
                                aria-label="Cancel delete"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 w-full">
                              {onEditAppliance && (
                                <button
                                  type="button"
                                  onClick={() => setEditingAppliance(app)}
                                  className="mobile-compact-action-btn flex-1 gap-1.5 text-emerald-700 dark:text-emerald-400 bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/25 transition-colors active:scale-95 whitespace-nowrap"
                                  title={`Edit ${app.name} category and profile`}
                                  aria-label={`Edit ${app.name}`}
                                >
                                  <EditIcon size={13} className="shrink-0" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {onRetestAppliance && (
                                <button
                                  type="button"
                                  onClick={() => onRetestAppliance(app)}
                                  className="mobile-compact-action-btn flex-1 gap-1.5 text-sky-700 dark:text-sky-400 bg-sky-500/12 hover:bg-sky-500/20 border border-sky-500/25 transition-colors active:scale-95 whitespace-nowrap"
                                  title={`Retest ${app.name} power`}
                                  aria-label={`Retest ${app.name}`}
                                >
                                  <RotateCwIcon size={13} className="shrink-0" />
                                  <span>Retest</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(app.id)}
                                className="mobile-compact-action-btn flex-1 gap-1.5 text-red-700 dark:text-red-400 bg-red-500/12 hover:bg-red-500/20 border border-red-500/25 transition-colors active:scale-95 whitespace-nowrap"
                                title="Remove appliance profile"
                                aria-label={`Remove ${app.name}`}
                              >
                                <TrashIcon size={13} className="shrink-0" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (>= 768px): Full 8-column high clarity table */}
          <div
            className="calibrated-table-container w-full max-w-full min-w-0 overflow-x-auto table-responsive rounded-xl min-h-[385px]"
            style={{ minHeight: 385 }}
          >
            <table className="calibrated-appliance-table w-full min-w-[960px] text-left">
              <colgroup>
                <col style={{ width: "44px" }} />
                <col style={{ width: "24%" }} />
                <col style={{ width: "18%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "114px" }} />
              </colgroup>
              <thead>
                <tr className="text-xs font-mono uppercase tracking-wider font-bold">
                  <th className="py-3 px-3 text-center">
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
                      className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-3 px-4">Appliance</th>
                  <th className="py-3 px-4 col-zone-start">Appliance Watts</th>
                  <th className="py-3 px-4">Hours Used / Day</th>
                  <th className="py-3 px-4 col-zone-start">Cost / Day</th>
                  <th className="py-3 px-4">Cost / Week</th>
                  <th className="py-3 px-4">Cost / Month</th>
                  <th className="py-3 px-4 col-zone-start text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="text-sm font-mono">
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
                    {paginatedAppliances.map((app, rowIndex) => {
                      const dailyHours = app.dailyHours ?? 4;
                      const isSelected = selectedIds.has(app.id);
                      const estDailyCost =
                        app.modes && app.modes.length > 0
                          ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
                          : (app.signatureWatts * dailyHours * rate) / 1000;
                      const estWeeklyCost = estDailyCost * 7;
                      const estMonthlyCost = estDailyCost * 30;
                      const costSeverity = getMonthlyCostSeverity(estMonthlyCost);
                      const netLiveWatts = effectiveIsLive ? Math.max(0, rawPower - baselineWatts) : 0;
                      const scenarios = calculateApplianceModeScenarios(app.modes, dailyHours, rate);
                      const isApplianceActive =
                        effectiveIsLive &&
                        netLiveWatts > 5 &&
                        (Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
                          (app.modes &&
                            app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
                          (app.minWatts > 0 &&
                            app.maxWatts > 0 &&
                            netLiveWatts >= app.minWatts * 0.85 &&
                            netLiveWatts <= app.maxWatts * 1.15));

                      return (
                        <React.Fragment key={app.id}>
                        <tr
                          className={`table-row-fixed appliance-data-row ${
                            rowIndex % 2 === 1 ? "appliance-row-even" : "appliance-row-odd"
                          } ${
                            isSelected
                              ? "appliance-row-selected"
                              : isApplianceActive
                              ? "appliance-row-live"
                              : ""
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
                              className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-sky-500 focus:ring-sky-500/30 bg-[var(--surface)] cursor-pointer align-middle"
                            />
                          </td>
                          {/* Name & Dynamic Icon */}
                          <td className="py-3.5 px-4 overflow-hidden">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center relative shrink-0 ${
                                  isApplianceActive
                                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 shadow-sm"
                                    : "bg-[var(--surface-sunken)] border border-[var(--border)] text-sky-600 dark:text-sky-400"
                                }`}
                              >
                                {getApplianceIcon(app.name, 16, "", app.category)}
                                {isApplianceActive && (
                                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-sans font-semibold text-[var(--text-heading)] text-base leading-snug break-words [overflow-wrap:anywhere]">
                                    {app.name}
                                  </span>
                                  {isApplianceActive && (
                                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold shrink-0 animate-fade-in">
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
                          <td className="py-3.5 px-4 tabular-nums col-zone-start">
                            <div className="text-base font-bold text-[var(--text-heading)]">
                              {formatWatts(app.signatureWatts)}
                            </div>
                            {app.minWatts > 0 && app.maxWatts > 0 && app.maxWatts - app.minWatts > app.signatureWatts * 0.25 ? (
                              <div className="text-xs font-mono text-sky-700 dark:text-sky-400 font-semibold flex items-center gap-1.5 flex-wrap">
                                <span>Range: {formatWatts(app.minWatts)} – {formatWatts(app.maxWatts)}</span>
                                {scenarios.hasModes && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedModeApplianceId(expandedModeApplianceId === app.id ? null : app.id)}
                                    className="text-xs font-mono px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-500/40 font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Toggle low & high speed calculations"
                                  >
                                    <span>{app.modes?.length || 2} Speeds</span>
                                    <span>{expandedModeApplianceId === app.id ? "▴" : "▾"}</span>
                                  </button>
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
                          <td className="py-3.5 px-4 tabular-nums col-zone-start text-[var(--text-heading)] font-semibold">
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
                            <span className={`inline-block mt-0.5 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full border ${costSeverity.badgeClass}`}>
                              {costSeverity.label}
                            </span>
                            {scenarios.hasModes && scenarios.lowMode && scenarios.highMode && (
                              <div className="text-xs font-mono text-[var(--text-muted)] mt-1 font-medium whitespace-nowrap">
                                Range: {formatPhp(scenarios.lowMode.monthlyCost)} – {formatPhp(scenarios.highMode.monthlyCost)}
                              </div>
                            )}
                          </td>

                          {/* Actions with Retest & 2-step Confirm Delete */}
                          <td className="py-3.5 px-3 col-zone-start text-right">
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
                              <div className="inline-flex items-center gap-1.5">
                                {onEditAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingAppliance(app)}
                                    className="appliance-action-btn text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 hover:border-emerald-500/50"
                                    title={`Edit ${app.name} category and details`}
                                    aria-label={`Edit ${app.name}`}
                                  >
                                    <EditIcon size={14} />
                                  </button>
                                )}
                                {onRetestAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => onRetestAppliance(app)}
                                    className="appliance-action-btn text-sky-700 dark:text-sky-400 hover:bg-sky-500/15 hover:border-sky-500/50"
                                    title={`Retest ${app.name} power`}
                                    aria-label={`Retest ${app.name}`}
                                  >
                                    <RotateCwIcon size={14} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(app.id)}
                                  className="appliance-action-btn text-red-600 dark:text-red-400 hover:bg-red-500/15 hover:border-red-500/50"
                                  title="Remove appliance profile"
                                  aria-label={`Remove ${app.name}`}
                                >
                                  <TrashIcon size={14} />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>

                        {/* Expandable Speed Modes Comparison Row */}
                        {expandedModeApplianceId === app.id && scenarios.hasModes && (
                          <tr className="bg-[var(--surface-sunken)] border-b border-[var(--border)]">
                            <td colSpan={8} className="px-6 py-3.5 border-b border-[var(--border)]">
                              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-slate-200 dark:border-slate-800 space-y-2.5 font-mono text-xs animate-fade-in shadow-xs">
                                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 flex-wrap gap-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-xs">
                                      Speed Modes Comparison ({app.name})
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                                      Total runtime: {scenarios.totalDailyHours} hrs/day
                                    </span>
                                  </div>
                                  <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 font-bold px-2.5 py-0.5 rounded-full text-xs">
                                    Potential Savings: Save up to {formatPhp(scenarios.monthlySavingsDelta)}/month on {scenarios.lowMode?.name}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {scenarios.modes.map((m, idx) => (
                                    <div
                                      key={m.name}
                                      className={`p-3 rounded-xl border flex items-center justify-between ${
                                        idx === 0
                                          ? "bg-emerald-500/[0.08] border-emerald-500/30 text-emerald-950 dark:text-emerald-100"
                                          : "bg-amber-500/[0.08] border-amber-500/30 text-amber-950 dark:text-amber-100"
                                      }`}
                                    >
                                      <div>
                                        <div className="flex items-center gap-1.5">
                                          <strong className="text-xs font-bold">{m.name}</strong>
                                          <span className="text-xs px-1.5 py-0.2 rounded font-bold uppercase bg-white/70 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300">
                                            {idx === 0 ? "Min / Eco" : "Max / Peak"}
                                          </span>
                                        </div>
                                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                                          Power: <strong>{formatWatts(m.watts)}</strong> · Rate: <strong>{formatPhp(m.hourlyCost)}/hr</strong>
                                        </div>
                                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                          Habit split: {m.dailyHours} hrs/day
                                        </div>
                                      </div>
                                      <div className="text-right">
                                        <span className="text-sm font-extrabold text-slate-900 dark:text-white block">
                                          {formatPhp(m.monthlyCost)}/mo
                                        </span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                          (if 100% {idx === 0 ? "Eco" : "Peak"})
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between pt-1 flex-wrap gap-2">
                                  <span>
                                    Current habit forecast ({scenarios.modes.map((m) => `${m.dailyHours}h ${m.name}`).join(" + ")}): <strong className="text-slate-900 dark:text-white font-bold">{formatPhp(scenarios.weightedMonthlyCost)}/month</strong> (Weighted Avg: ~{scenarios.effectiveWeightedWatts.toFixed(1)} W)
                                  </span>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    Choosing {scenarios.lowMode?.name} over {scenarios.highMode?.name} reduces continuous load by {(scenarios.highMode?.watts || 0) - (scenarios.lowMode?.watts || 0)} W
                                  </span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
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

          {/* Stable Locked-Height Pagination Bar (Symmetrical Mobile & Desktop) */}
          <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-3 pt-3 border-t border-[var(--border)] text-xs font-mono">
            <div className="ww-gradient-badge flex items-center justify-center gap-2 flex-wrap px-3 py-1.5 rounded-lg font-medium text-center">
              <span>
                Showing {filteredAppliances.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredAppliances.length)} of {filteredAppliances.length} {filteredAppliances.length === 1 ? "appliance" : "appliances"}
              </span>
              {categoryFilter !== "all" && (
                <span className="text-[var(--text-dim)] font-semibold">
                  ({categoryFilter === "high_cost" ? "High Impact" : "Active Now"})
                </span>
              )}
              {selectedIds.size > 0 && (
                <span className="text-sky-600 dark:text-sky-400 font-bold">
                  · {selectedIds.size} selected
                </span>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none px-4 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--btn-secondary-border)] bg-[var(--surface-sunken)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex items-center justify-center gap-1 font-semibold"
                aria-label="Previous page"
              >
                <ChevronLeftIcon size={13} />
                <span>Previous</span>
              </button>
              <span className="px-2 py-1 text-[var(--text-muted)] font-medium text-center shrink-0">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none px-4 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--btn-secondary-border)] bg-[var(--surface-sunken)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex items-center justify-center gap-1 font-semibold"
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
                className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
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
                <span className="uppercase tracking-wider text-slate-700 dark:text-slate-300 font-bold text-xs">
                  Appliances to be deleted ({selectedIds.size}):
                </span>
                <span className="text-red-600 dark:text-red-400 font-bold text-xs">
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
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[36px] text-xs font-mono px-4 py-2 rounded-xl justify-center"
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
                className="btn-danger w-full sm:w-auto min-h-[44px] sm:min-h-[36px] text-xs font-mono px-4 py-2 rounded-xl flex items-center justify-center gap-1.5 shadow-sm font-semibold"
              >
                <TrashIcon size={14} />
                <span>Yes, Delete {selectedIds.size} {selectedIds.size === 1 ? "Appliance" : "Appliances"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Edit Appliance Modal */}
      {editingAppliance && (
        <EditApplianceModal
          isOpen={!!editingAppliance}
          appliance={editingAppliance}
          onClose={() => setEditingAppliance(null)}
          onSave={(updated) => {
            if (onEditAppliance) {
              onEditAppliance(updated);
            }
            setEditingAppliance(null);
          }}
        />
      )}

    </div>
  );
});
AppliancesView.displayName = "AppliancesView";
