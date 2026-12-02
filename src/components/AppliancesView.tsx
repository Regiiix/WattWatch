"use client";

import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from "react";
import dynamic from "next/dynamic";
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
  getEffectiveMonthlyCost,
  getEffectiveWeightedWatts
} from "@/lib/calculations";
import { buildAppliancesCsv, triggerCsvDownload } from "@/lib/csvExport";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "@/lib/solecoTariff";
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
  TrendingDownIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";

const EditApplianceModal = dynamic(
  () => import("@/components/EditApplianceModal").then((m) => m.EditApplianceModal),
  { ssr: false }
);

let calibratedDateFormatter: Intl.DateTimeFormat | null = null;
try {
  calibratedDateFormatter = new Intl.DateTimeFormat();
} catch {
  calibratedDateFormatter = null;
}

function formatCalibratedDate(isoStr: string): string {
  const date = new Date(isoStr);
  if (calibratedDateFormatter) {
    try {
      return calibratedDateFormatter.format(date);
    } catch {
      // Fallback below
    }
  }
  return date.toLocaleDateString();
}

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
    <div className="inline-flex flex-wrap items-center gap-1">
      <div className="daily-hours-stepper h-11 lg:h-9 inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-hover)] transition-all shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => handleStep(unit === "min" ? -5 : -0.5)}
          disabled={isAtMin}
          title={unit === "min" ? "Decrease daily runtime by 5 min" : "Decrease daily hours by 0.5h"}
          aria-label={`Decrease daily runtime for ${applianceName}`}
          className="w-11 lg:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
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
          className="w-11 lg:w-8 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-[var(--surface-hover)] disabled:opacity-25 disabled:cursor-not-allowed transition-colors active:scale-90 select-none"
        >
          <PlusIcon size={12} className="stroke-[2.5]" />
        </button>
      </div>
      <div className="inline-flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 shrink-0">
        {(["min", "hr"] as const).map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => toggleUnit(u)}
            className={`unit-toggle-btn px-2.5 py-1 min-h-[44px] lg:min-h-[30px] rounded-md text-xs font-mono font-bold transition-colors ${
              unit === u
                ? "bg-emerald-600 text-white"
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
  onOpenQuickAdd?: () => void;
  onMeasureBaseline: () => void;
  onDeleteAppliance: (id: string) => void;
  onDeleteMultipleAppliances?: (ids: string[]) => void;
  onUpdateApplianceHours?: (id: string, hours: number) => void;
  onRetestAppliance?: (appliance: ApplianceRecord) => void;
  onEditAppliance?: (appliance: ApplianceRecord) => void;
  onAnalyzeAppliance?: (applianceId?: string) => void;
  onOpenPairModal?: () => void;
  focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline" | null;
  onClearFocusTarget?: () => void;
}

type ApplianceSortKey = "cost_desc" | "name_asc" | "watts_desc" | "hours_desc" | "newest";

export const AppliancesView: React.FC<AppliancesViewProps> = React.memo(({
  appliances,
  baselineWatts,
  isBaselineMeasured = false,
  isLive = false,
  isPaired = false,
  rawPower = 0,
  rate = DEFAULT_SOLECO_FALLBACK_RATE,
  onRateChange,
  onOpenCalibration,
  onOpenQuickAdd,
  onMeasureBaseline,
  onDeleteAppliance,
  onDeleteMultipleAppliances,
  onUpdateApplianceHours,
  onRetestAppliance,
  onEditAppliance,
  onAnalyzeAppliance,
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


  // Scalable Multi-Appliance Search, Room Grouping & Sorting State
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | "active" | "high_cost">("all");
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<ApplianceSortKey>("cost_desc");
  const [groupByRoom, setGroupByRoom] = useState(false);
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

  // Formula-safe CSV export including room and monthly estimates
  const handleExportCsv = () => {
    if (appliances.length === 0) {
      toastInfo("Add appliances before exporting CSV breakdown", "No Data to Export");
      return;
    }
    const csvContent = buildAppliancesCsv(appliances, rate);
    triggerCsvDownload(csvContent, `wattwatch-appliance-costs-${new Date().toISOString().slice(0, 10)}.csv`);
    toastSuccess("Appliance cost breakdown exported as CSV", "CSV Downloaded");
  };

  // Aggregate Day / Week / Month totals across all calibrated appliances (honoring multi-mode profiles)
  const totalDailyCost = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < appliances.length; i++) {
      sum += getEffectiveDailyKwh(appliances[i]) * rate;
    }
    return sum;
  }, [appliances, rate]);
  const totalWeeklyCost = totalDailyCost * 7;
  const totalMonthlyCost = totalDailyCost * 30;

  // Real-time Net Live Power (only active when hardware is streaming AND paired to user)
  const effectiveIsLive = isLive && isPaired;
  const netLiveWatts = effectiveIsLive ? Math.max(0, rawPower - baselineWatts) : 0;

  // Sort appliances based on user selection (default: monthly cost descending)
  const sortedAppliances = useMemo(() => {
    return [...appliances].sort((a, b) => {
      if (sortBy === "name_asc") {
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      }
      if (sortBy === "watts_desc") {
        return getEffectiveWeightedWatts(b) - getEffectiveWeightedWatts(a);
      }
      if (sortBy === "hours_desc") {
        return getEffectiveDailyHours(b) - getEffectiveDailyHours(a);
      }
      if (sortBy === "newest") {
        return (Date.parse(b.calibratedAt || "") || 0) - (Date.parse(a.calibratedAt || "") || 0);
      }
      return getEffectiveMonthlyCost(b, rate) - getEffectiveMonthlyCost(a, rate);
    });
  }, [appliances, rate, sortBy]);

  const highestCostAppliance = useMemo(() => {
    if (appliances.length === 0) return null;
    if (rate > 0) {
      return [...appliances].sort(
        (a, b) => getEffectiveMonthlyCost(b, rate) - getEffectiveMonthlyCost(a, rate)
      )[0] ?? null;
    }
    let top = appliances[0];
    let topKwh = getEffectiveDailyKwh(top);
    for (let i = 1; i < appliances.length; i++) {
      const kwh = getEffectiveDailyKwh(appliances[i]);
      if (kwh > topKwh) {
        topKwh = kwh;
        top = appliances[i];
      }
    }
    return top;
  }, [appliances, rate]);

  const activeApplianceIds = useMemo(() => {
    const active = new Set<string>();
    if (!effectiveIsLive || netLiveWatts <= 5) return active;
    for (let i = 0; i < sortedAppliances.length; i++) {
      const app = sortedAppliances[i];
      const isMatch =
        Math.abs(netLiveWatts - app.signatureWatts) / (app.signatureWatts || 1) <= 0.2 ||
        (app.modes &&
          app.modes.some((m) => Math.abs(netLiveWatts - m.watts) / (m.watts || 1) <= 0.25)) ||
        (app.minWatts > 0 &&
          app.maxWatts > 0 &&
          netLiveWatts >= app.minWatts * 0.85 &&
          netLiveWatts <= app.maxWatts * 1.15);
      if (isMatch) active.add(app.id);
    }
    return active;
  }, [sortedAppliances, effectiveIsLive, netLiveWatts]);

  const activeCount = activeApplianceIds.size;

  const highCostCount = useMemo(() => {
    return sortedAppliances.filter((app) => getEffectiveMonthlyCost(app, rate) >= 250).length;
  }, [sortedAppliances, rate]);

  const availableRooms = useMemo(() => {
    const rooms = new Set<string>();
    for (const app of sortedAppliances) {
      if (app.room && app.room.trim()) {
        rooms.add(app.room.trim());
      }
    }
    return Array.from(rooms);
  }, [sortedAppliances]);

  const roomTotals = useMemo(() => {
    if (availableRooms.length === 0) return [];
    const map = new Map<string, { room: string; count: number; monthlyCost: number }>();
    for (const app of appliances) {
      const key = app.room && app.room.trim() ? app.room.trim() : "Unassigned";
      const prev = map.get(key) ?? { room: key, count: 0, monthlyCost: 0 };
      prev.count += 1;
      prev.monthlyCost += getEffectiveMonthlyCost(app, rate);
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.monthlyCost - a.monthlyCost);
  }, [appliances, availableRooms.length, rate]);

  useEffect(() => {
    if (roomFilter !== "all" && !availableRooms.includes(roomFilter)) {
      setRoomFilter("all");
    }
    if (availableRooms.length === 0 && groupByRoom) {
      setGroupByRoom(false);
    }
  }, [roomFilter, availableRooms, groupByRoom]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredAppliances = useMemo(() => {
    const q = deferredSearchQuery.toLowerCase().trim();
    return sortedAppliances.filter((app) => {
      if (q) {
        const nameMatch = app.name.toLowerCase().includes(q);
        const roomMatch = (app.room || "").toLowerCase().includes(q);
        if (!nameMatch && !roomMatch) return false;
      }

      if (roomFilter !== "all" && (app.room || "").trim() !== roomFilter) {
        return false;
      }

      if (categoryFilter === "active") return activeApplianceIds.has(app.id);

      if (categoryFilter === "high_cost") {
        return getEffectiveMonthlyCost(app, rate) >= 250;
      }

      return true;
    });
  }, [sortedAppliances, deferredSearchQuery, roomFilter, activeApplianceIds, categoryFilter, rate]);

  const isGroupedDisplay = groupByRoom && availableRooms.length > 0 && roomFilter === "all";
  const totalPages = isGroupedDisplay
    ? 1
    : Math.max(1, Math.ceil(filteredAppliances.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedAppliances = isGroupedDisplay
    ? filteredAppliances
    : filteredAppliances.slice((safePage - 1) * pageSize, safePage * pageSize);

  const groupedSections = useMemo(() => {
    if (!isGroupedDisplay) {
      return [{ roomLabel: null as string | null, monthlyCost: 0, items: paginatedAppliances }];
    }
    const groups = new Map<string, { roomLabel: string; monthlyCost: number; items: ApplianceRecord[] }>();
    for (const app of paginatedAppliances) {
      const label = app.room && app.room.trim() ? app.room.trim() : "Unassigned";
      const existing = groups.get(label) ?? { roomLabel: label, monthlyCost: 0, items: [] };
      existing.monthlyCost += getEffectiveMonthlyCost(app, rate);
      existing.items.push(app);
      groups.set(label, existing);
    }
    return Array.from(groups.values()).sort((a, b) => b.monthlyCost - a.monthlyCost);
  }, [isGroupedDisplay, paginatedAppliances, rate]);

  return (
    <div id="panel-appliances" role="tabpanel" aria-labelledby="tab-appliances" className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-6 flex flex-col gap-3.5 sm:gap-6">
      {/* Open Canvas Page Header (Matches Energy Analysis for cross-tab calm consistency) */}
      <section
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4 px-0.5 relative z-10 min-w-0 max-w-full"
        aria-label="Tracked appliances header"
      >
        <div className="max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <h1 className="ww-analysis-page-title">
              My Tracked Appliances
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${
                appliances.length > 0
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                  : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  appliances.length > 0 ? "bg-emerald-500 animate-pulse" : "bg-slate-500"
                }`}
              />
              <span>
                {appliances.length} {appliances.length === 1 ? "Appliance" : "Appliances"}
              </span>
            </span>
          </div>
        </div>

        <div className="ww-appliances-header-actions pt-0.5 lg:pt-0">
          <button
            id="measure-baseline-btn"
            type="button"
            className={`btn-vercel-secondary text-xs sm:text-sm py-2 px-2.5 sm:px-3.5 rounded-[10px] transition-colors inline-flex items-center justify-center gap-1 font-semibold whitespace-normal sm:whitespace-nowrap text-center min-w-0 min-h-[44px] sm:min-h-[38px] ${
              isBaselineMeasured
                ? "text-[var(--text-heading)]"
                : "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
            }`}
            onClick={(e) => {
              e.stopPropagation();
              handleBaselineClick();
            }}
            title="Empty Plug Check: Measure how much electricity the empty smart plug uses on its own"
          >
            <span>Empty Plug Check</span>
            <span className={`text-xs font-semibold shrink-0 ${isBaselineMeasured ? "text-[var(--text-muted)]" : "text-emerald-700 dark:text-emerald-400"}`}>
              ({isBaselineMeasured ? (
                <span className="font-mono tabular-nums">{formatWatts(baselineWatts)}</span>
              ) : (
                "Pending"
              )})
            </span>
          </button>

          {appliances.length > 0 && (
            <button
              id="export-appliances-csv-btn"
              type="button"
              className="btn-vercel-secondary text-xs sm:text-sm py-2 px-3 sm:px-3.5 rounded-[10px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap text-center min-w-0 min-h-[44px] sm:min-h-[38px]"
              onClick={handleExportCsv}
              title="Download CSV table of daily, weekly, and monthly appliance costs"
            >
              <FileTextIcon size={14} className="shrink-0" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            id="quick-add-appliance-btn"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenQuickAdd?.();
            }}
            className="btn-vercel-secondary text-xs sm:text-sm py-2 px-3 sm:px-3.5 rounded-[10px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap text-center min-w-0 min-h-[44px] sm:min-h-[38px]"
            title="Add an appliance by typing or picking its wattage label (works even without the plug)"
          >
            <ZapIcon size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Estimate by Label</span>
          </button>

          <button
            id="calibrate-appliance-btn"
            type="button"
            disabled={!canCalibrate}
            className={`btn-vercel-primary ww-appliances-primary-cta text-xs sm:text-sm py-2.5 sm:py-2 px-3.5 rounded-[10px] inline-flex items-center justify-center gap-1.5 sm:gap-2 font-bold shadow-md shadow-emerald-500/20 whitespace-nowrap text-center min-w-0 min-h-[44px] sm:min-h-[38px] ${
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
                ? "Run Empty Plug Check first before adding appliances"
                : "Add Appliance: Measure an appliance's power draw"
            }
          >
            <PlusIcon size={15} className="shrink-0" />
            <span>Add Appliance</span>
          </button>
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
            className="btn-vercel-ghost ww-touch-btn px-2 py-1 rounded shrink-0"
            aria-label="Dismiss notice"
          >
            <XIcon size={14} />
          </button>
        </div>
      )}

      {/* Unified Swiss Horizontal Metric Rail (Responsive across mobile, tablet & desktop — zero stacked cards) */}
      {appliances.length > 0 && (
        <section className="ww-metric-rail" aria-label="Combined appliance cost summary">
          <div className="ww-metric-rail-item">
            <span className="ww-metric-rail-label block">
              Monthly Cost
            </span>
            <strong className="text-xl sm:text-2xl font-mono font-extrabold block mt-0.5 sm:mt-1 truncate tabular-nums text-[var(--text-heading)]">
              {formatPhp(totalMonthlyCost)}
            </strong>
            <span className="text-xs text-[var(--text-muted)] block leading-snug mt-0.5">
              {appliances.length} saved · <span className="font-mono tabular-nums">₱{rate.toFixed(2)}/kWh</span>
            </span>
          </div>

          <div className="ww-metric-rail-item">
            <span className="ww-metric-rail-label block">
              Daily &amp; Weekly
            </span>
            <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate tabular-nums">
              {formatPhp(totalDailyCost)}/day
            </strong>
            <span className="text-xs text-[var(--text-muted)] truncate block mt-0.5">
              <span className="font-mono tabular-nums">{formatPhp(totalWeeklyCost)}</span> / week
            </span>
          </div>

          <div className="ww-metric-rail-item">
            <span className="ww-metric-rail-label block">
              Top Cost Driver
            </span>
            <strong className="text-base sm:text-lg font-sans font-bold text-[var(--text-heading)] break-words line-clamp-1 block mt-0.5 sm:mt-1">
              {highestCostAppliance ? highestCostAppliance.name : "—"}
            </strong>
            <span className="text-xs sm:text-sm font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400 truncate block mt-0.5">
              {highestCostAppliance
                ? `${formatPhp(getEffectiveMonthlyCost(highestCostAppliance, rate))} / mo`
                : ""}
            </span>
          </div>
        </section>
      )}

      {/* Tracked Appliances Data Table or Minimalist Empty State */}
      {appliances.length === 0 ? (
        <div className="ww-tonal-surface empty-state-card relative overflow-hidden text-center py-7 px-4 sm:py-14 sm:px-8">
          {/* Subtle warm forest wash */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-72 h-24 bg-gradient-to-b from-emerald-500/10 to-transparent blur-2xl pointer-events-none" aria-hidden="true" />

          {/* Clean Center Icon Mark with Live State Dot */}
          <div className="relative inline-flex mb-3 sm:mb-4">
            <div className="empty-state-icon-wrap w-13 h-13 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center relative p-3">
              <ZapIcon size={26} className="text-emerald-700 dark:text-emerald-400 stroke-[2.2]" />
              <span
                className={`absolute -bottom-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 border-[var(--surface)] flex items-center justify-center ${
                  effectiveIsLive ? "bg-emerald-500" : "bg-[var(--text-dim)]"
                }`}
                title={effectiveIsLive ? "Smart plug is paired, connected and live" : "Smart plug not paired or in standby"}
              >
                {effectiveIsLive && <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />}
              </span>
            </div>
          </div>

          {/* Dynamic Real-Time Smart Plug Live Detection Banner (Informational, No Redundant Button) */}
          {effectiveIsLive && rawPower > 5 && (
            <div className="max-w-md mx-auto mb-3.5 sm:mb-5 p-3 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs sm:text-sm flex items-center justify-center gap-2 animate-fade-in shadow-sm">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
              <span className="text-left">
                <strong>Running Now ({formatWatts(rawPower)}):</strong> Live power detected — use <strong>+ Add Appliance</strong> above to save it.
              </span>
            </div>
          )}

          {/* Heading & Subtitle */}
          <div className="max-w-md mx-auto space-y-1.5 mb-4 sm:mb-6">
            <h2 className="empty-state-title text-lg sm:text-2xl font-bold tracking-tight text-[var(--text-heading)]">
              No appliances tracked yet
            </h2>
            <p className="empty-state-description text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed max-w-sm mx-auto">
              Plug in a device and tap <strong>Add Appliance</strong> to measure it, or add one by its wattage label right away.
            </p>
          </div>

          {/* Primary Onboarding Action + Quick Manual Option */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 max-w-lg mx-auto w-full">
            {!isPaired && !canCalibrate && onOpenPairModal && (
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
            )}
            {onOpenQuickAdd && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenQuickAdd();
                }}
                className="btn-vercel-secondary text-xs sm:text-sm font-semibold px-4 py-2.5 sm:py-3 rounded-xl w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px]"
              >
                <PlusIcon size={15} />
                <span>Estimate by Label</span>
              </button>
            )}
          </div>

          {!canCalibrate && (
            <p className="text-xs font-sans text-[var(--text-muted)] flex items-center justify-center gap-1.5 mt-3 sm:mt-4">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>
                {!isPaired
                  ? "Connect your smart plug first, then run Empty Plug Check."
                  : "Run Empty Plug Check first so idle power is subtracted."}
              </span>
            </p>
          )}
        </div>
      ) : (
        <div className="ww-workspace-sheet perf-contain-section min-w-0 w-full max-w-full">
          <div className="ww-sheet-band space-y-3.5 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-heading)]">
              Tracked Appliance Cost Table
            </h2>
          </div>

          {/* Scalable Search, Room Filtering, Grouping & Sort Toolbar */}
          <div className="appliances-toolbar">
            <div className="ww-appliances-search-wrap">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none">
                <SearchIcon size={14} />
              </span>
              <input
                type="text"
                placeholder={availableRooms.length > 0 ? "Search appliances or rooms..." : "Search appliances..."}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="form-input text-base sm:text-sm w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-10 sm:pr-7 py-2 sm:py-1.5 rounded-[10px] bg-[var(--surface-sunken)] border border-[var(--btn-secondary-border)]"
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

            {/* Quick Filter Tabs, Room Filter, Sort & Group Toggle */}
            <div className="flex items-center gap-1.5 text-xs flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("all");
                  setRoomFilter("all");
                  setCurrentPage(1);
                }}
                className={`inline-flex items-center min-h-[44px] sm:min-h-[38px] px-3.5 py-2 sm:py-1.5 rounded-[10px] border transition-colors ${
                  categoryFilter === "all" && roomFilter === "all"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold shadow-xs"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)] font-medium"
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
                className={`inline-flex items-center min-h-[44px] sm:min-h-[38px] px-3.5 py-2 sm:py-1.5 rounded-[10px] border transition-colors ${
                  categoryFilter === "high_cost"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 font-semibold shadow-xs"
                    : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)] font-medium"
                }`}
              >
                ₱250+/mo ({highCostCount})
              </button>
              {effectiveIsLive && (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("active");
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center min-h-[44px] sm:min-h-[38px] px-3.5 py-2 sm:py-1.5 rounded-[10px] border transition-colors ${
                    categoryFilter === "active"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold shadow-xs"
                      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)] font-medium"
                  }`}
                >
                  Active ({activeCount})
                </button>
              )}
              {availableRooms.length > 0 && (
                <select
                  aria-label="Filter by room"
                  value={roomFilter}
                  onChange={(e) => {
                    setRoomFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="form-input text-xs min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-[10px] bg-[var(--surface)] border border-[var(--btn-secondary-border)] font-medium"
                >
                  <option value="all">All Rooms ({availableRooms.length})</option>
                  {availableRooms.map((rm) => (
                    <option key={rm} value={rm}>
                      {rm}
                    </option>
                  ))}
                </select>
              )}
              <select
                id="sort-appliances-select"
                aria-label="Sort appliances"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as ApplianceSortKey);
                  setCurrentPage(1);
                }}
                className="form-input text-xs min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-[10px] bg-[var(--surface)] border border-[var(--btn-secondary-border)] font-medium"
              >
                <option value="cost_desc">Sort: Highest Cost</option>
                <option value="watts_desc">Sort: Highest Watts</option>
                <option value="hours_desc">Sort: Most Hours/Day</option>
                <option value="name_asc">Sort: Name (A–Z)</option>
                <option value="newest">Sort: Recently Added</option>
              </select>
              {availableRooms.length > 0 && (
                <button
                  id="group-by-room-toggle"
                  type="button"
                  aria-pressed={groupByRoom}
                  onClick={() => {
                    setGroupByRoom((prev) => !prev);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-[10px] border transition-colors ${
                    groupByRoom
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold shadow-xs"
                      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--btn-secondary-border)] hover:text-[var(--text-heading)] font-medium"
                  }`}
                >
                  Group by Room
                </button>
              )}
            </div>
          </div>

          {roomTotals.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1.5 text-xs pt-0.5"
              role="group"
              aria-label="Monthly cost by room"
            >
              <span className="text-[11px] font-semibold text-[var(--text-muted)] mr-1">
                By room:
              </span>
              {roomTotals.map((entry) => {
                const isSelectedRoom = roomFilter === entry.room;
                const isFilterable = entry.room !== "Unassigned";
                return (
                  <button
                    key={entry.room}
                    type="button"
                    disabled={!isFilterable}
                    aria-pressed={isSelectedRoom}
                    onClick={() => {
                      if (!isFilterable) return;
                      setRoomFilter((prev) => (prev === entry.room ? "all" : entry.room));
                      setCurrentPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] rounded-full border font-sans tabular-nums transition-colors ${
                      isSelectedRoom
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-semibold"
                        : "bg-[var(--surface-sunken)] text-[var(--text-heading)] border-[var(--border)] hover:border-[var(--border-hover)] disabled:opacity-75 disabled:cursor-default"
                    }`}
                  >
                    <span>{entry.room}</span>
                    <span className="text-[var(--text-muted)]">·</span>
                    <strong className="font-semibold">{formatPhp(entry.monthlyCost)}/mo</strong>
                  </button>
                );
              })}
            </div>
          )}

          {/* Interactive Batch Multi-Select Action Bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 animate-fade-in">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {selectedIds.size} {selectedIds.size === 1 ? "appliance" : "appliances"} selected
                </span>
                <span className="text-[var(--text-dim)] text-xs">·</span>
                {filteredAppliances.some((a) => !selectedIds.has(a.id)) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(selectedIds);
                      filteredAppliances.forEach((a) => next.add(a.id));
                      setSelectedIds(next);
                    }}
                    className="inline-flex items-center min-h-[44px] sm:min-h-[32px] px-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Select all {filteredAppliances.length}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="inline-flex items-center min-h-[44px] sm:min-h-[32px] px-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:underline"
                  >
                    Deselect all
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-3 py-1.5 sm:py-1 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteModal(true)}
                  className="btn-danger text-xs min-h-[44px] sm:min-h-[32px] py-1.5 sm:py-1 px-3 rounded-lg flex items-center gap-1.5 shadow-sm"
                  title="Delete selected appliances"
                >
                  <TrashIcon size={13} />
                  <span>Delete Selected ({selectedIds.size})</span>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Compact Hairline List (< 768px): Single clean framed list instead of stacked individual cards */}
          <div className="calibrated-mobile-cards w-full max-w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] overflow-hidden">
            {paginatedAppliances.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono text-[var(--text-muted)] p-4">
                {searchQuery ? (
                  <div className="space-y-2">
                    <p>No appliances matching "{searchQuery}"</p>
                      <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="btn-vercel-ghost ww-touch-btn text-xs font-mono text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 px-2.5 py-1 rounded-md"
                    >
                      <span>Clear search filter</span>
                    </button>
                  </div>
                ) : (
                  "No appliances found in this category filter."
                )}
              </div>
            ) : (
              groupedSections.map((group) => (
                <React.Fragment key={`mgroup-${group.roomLabel ?? "all"}`}>
                  {group.roomLabel && (
                    <div className="px-3 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-heading)]">
                      <span>
                        {group.roomLabel} ({group.items.length})
                      </span>
                      <span className="font-sans tabular-nums text-emerald-700 dark:text-emerald-300">
                        {formatPhp(group.monthlyCost)}/mo
                      </span>
                    </div>
                  )}
                  {group.items.map((app) => {
                const dailyHours = app.dailyHours ?? 4;
                const isSelected = selectedIds.has(app.id);
                const estDailyCost =
                  app.modes && app.modes.length > 0
                    ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
                    : (app.signatureWatts * dailyHours * rate) / 1000;
                const estMonthlyCost = estDailyCost * 30;
                const costSeverity = getMonthlyCostSeverity(estMonthlyCost);
                const scenarios = calculateApplianceModeScenarios(app.modes, dailyHours, rate);
                const isApplianceActive = activeApplianceIds.has(app.id);
                const isCardExpanded = expandedMobileCardId === app.id || confirmDeleteId === app.id;

                return (
                  <div
                    key={`mobile-${app.id}`}
                    className={`calibrated-mobile-card calibrated-mobile-card--flat w-full max-w-full min-w-0 p-3 transition-colors ${
                      isSelected
                        ? "bg-emerald-500/10"
                        : isApplianceActive
                        ? "bg-emerald-500/[0.08]"
                        : ""
                    }`}
                  >
                    {/* Compact Summary Row: Grid enforces hard width boundary on long unbroken appliance names */}
                    <div className="appliance-mobile-card-row">
                      <label
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] cursor-pointer shrink-0"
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
                          className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-emerald-600 bg-[var(--surface)] cursor-pointer shrink-0"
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
                            className={`mt-0.5 w-8 h-8 rounded-lg hidden xs:inline-flex items-center justify-center shrink-0 ${
                              isApplianceActive
                                ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40"
                                : "bg-[var(--surface-sunken)] border border-[var(--border)] text-emerald-700 dark:text-emerald-400"
                            }`}
                          >
                            {getApplianceIcon(app.name, 16, "", app.category)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <h3 className="font-bold text-[13.5px] leading-snug text-[var(--text-heading)] ww-wrap-anywhere">
                                {app.name}
                              </h3>
                              {app.room && (
                                <span className="text-[11px] font-sans font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-sunken)] text-[var(--text-muted)] border border-[var(--border)] shrink-0">
                                  {app.room}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-mono text-[var(--text-muted)] mt-0.5">
                              <span>{formatWatts(app.signatureWatts)}</span>
                              <span>·</span>
                              <span>{formatDailyRuntime(dailyHours)}/day</span>
                              {scenarios.hasModes && (
                                <span className="px-1.5 py-0 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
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
                              <span className="text-[11px] font-mono font-semibold text-[var(--text-muted)] block">
                                / month
                              </span>
                            </div>
                            <span
                              className={`w-6 h-6 rounded-md border flex items-center justify-center transition-transform ${
                                isCardExpanded
                                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 rotate-180"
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
                      <div className="mt-2.5 p-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] space-y-2.5 animate-fade-in">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--text-muted)] pb-2 border-b border-[var(--border)]">
                          <span>
                            Uses: <strong className="text-[var(--text-heading)]">~{formatWatts(app.signatureWatts)}</strong>
                          </span>
                          <span>
                            Empty plug: <strong className="text-[var(--text-heading)]">-{formatWatts(app.baselineWatts)}</strong>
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
                            <div className="flex items-center justify-between gap-1 flex-wrap text-[var(--text-muted)]">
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
                                    <span className="text-xs text-[var(--text-muted)]">
                                      {formatPhp(m.hourlyCost)}/hr · {formatDailyRuntime(m.dailyHours)}/day
                                    </span>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="text-xs font-bold text-[var(--text-heading)] block">
                                      {formatPhp(m.monthlyCost)}
                                    </span>
                                    <span className="text-xs text-[var(--text-muted)]">
                                      / month
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-2">
                          {onAnalyzeAppliance && confirmDeleteId !== app.id && (
                            <button
                              type="button"
                              onClick={() => onAnalyzeAppliance(app.id)}
                              className="w-full min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/30 inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <TrendingDownIcon size={13} className="shrink-0" />
                              <span>See Ways to Save on {app.name} →</span>
                            </button>
                          )}
                          {confirmDeleteId === app.id ? (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteAppliance(app.id);
                                  setConfirmDeleteId(null);
                                  setExpandedMobileCardId(null);
                                }}
                                className="btn-danger text-xs !min-h-[44px] !py-1.5 !px-3.5 rounded-lg shadow-sm font-semibold"
                                aria-label={`Confirm delete ${app.name}`}
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="btn-vercel-ghost text-xs !min-h-[44px] !py-1.5 !px-3 rounded-lg"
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
                                  title={`Edit ${app.name}`}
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
                                  className="mobile-compact-action-btn flex-1 gap-1.5 text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 transition-colors active:scale-95 whitespace-nowrap"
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
                                title="Delete appliance"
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
              })}
                </React.Fragment>
              ))
            )}
          </div>

          {/* Desktop Table View (>= 768px): Full 8-column high clarity table */}
          <div
            className="calibrated-table-container w-full max-w-full min-w-0 overflow-x-auto table-responsive rounded-xl min-h-[385px]"
            style={{ minHeight: 385 }}
          >
            <table className="calibrated-appliance-table w-full min-w-[820px] text-left">
              <colgroup>
                <col style={{ width: "36px" }} />
                <col style={{ width: "20%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "19%" }} />
                <col style={{ width: "8%" }} />
                <col style={{ width: "8%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "138px" }} />
              </colgroup>
              <thead>
                <tr className="text-xs font-semibold">
                  <th className="py-2 px-2 text-center">
                    <label
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] lg:min-w-[32px] lg:min-h-[32px] cursor-pointer"
                      aria-label="Select all appliances on this page"
                    >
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
                        className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-emerald-600 bg-[var(--surface)] cursor-pointer align-middle"
                      />
                    </label>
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
              <tbody className="text-sm">
                {paginatedAppliances.length === 0 ? (
                  <tr style={{ height: 340 }}>
                    <td colSpan={8} className="py-20 text-center text-xs text-[var(--text-muted)]">
                      {searchQuery
                        ? `No appliances matching "${searchQuery}"`
                        : "No appliances found in this category filter."}
                    </td>
                  </tr>
                ) : (
                  <>
                    {groupedSections.map((group) => (
                      <React.Fragment key={`dgroup-${group.roomLabel ?? "all"}`}>
                        {group.roomLabel && (
                          <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border)]">
                            <td colSpan={8} className="px-4 py-2 text-xs font-bold text-[var(--text-heading)]">
                              <div className="flex items-center justify-between gap-2">
                                <span>
                                  {group.roomLabel} ({group.items.length}{" "}
                                  {group.items.length === 1 ? "appliance" : "appliances"})
                                </span>
                                <span className="font-sans tabular-nums text-emerald-700 dark:text-emerald-300">
                                  {formatPhp(group.monthlyCost)}/mo
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                        {group.items.map((app, rowIndex) => {
                      const dailyHours = app.dailyHours ?? 4;
                      const isSelected = selectedIds.has(app.id);
                      const estDailyCost =
                        app.modes && app.modes.length > 0
                          ? (app.modes.reduce((sum, m) => sum + m.watts * (m.dailyHours ?? 0), 0) * rate) / 1000
                          : (app.signatureWatts * dailyHours * rate) / 1000;
                      const estWeeklyCost = estDailyCost * 7;
                      const estMonthlyCost = estDailyCost * 30;
                      const costSeverity = getMonthlyCostSeverity(estMonthlyCost);
                      const scenarios = calculateApplianceModeScenarios(app.modes, dailyHours, rate);
                      const isApplianceActive = activeApplianceIds.has(app.id);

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
                          <td className="py-2 px-2 text-center">
                            <label
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] lg:min-w-[32px] lg:min-h-[32px] cursor-pointer"
                              aria-label={`Select ${app.name}`}
                            >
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
                                className="w-4 h-4 rounded border-[var(--btn-secondary-border)] text-emerald-600 bg-[var(--surface)] cursor-pointer align-middle"
                              />
                            </label>
                          </td>
                          {/* Name & Dynamic Icon */}
                          <td className="py-3.5 px-4 overflow-hidden">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center relative shrink-0 ${
                                  isApplianceActive
                                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 shadow-sm"
                                    : "bg-[var(--surface-sunken)] border border-[var(--border)] text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {getApplianceIcon(app.name, 16, "", app.category)}
                                {isApplianceActive && (
                                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className="font-sans font-semibold text-[var(--text-heading)] text-base leading-snug break-words [overflow-wrap:anywhere]"
                                    title={`Saved ${formatCalibratedDate(app.calibratedAt)}`}
                                  >
                                    {app.name}
                                  </span>
                                  {app.room && (
                                    <span className="text-xs font-sans font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-sunken)] text-[var(--text-muted)] border border-[var(--border)] shrink-0">
                                      {app.room}
                                    </span>
                                  )}
                                  {isApplianceActive && (
                                    <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-bold shrink-0 animate-fade-in">
                                      ACTIVE NOW
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Net Power Draw */}
                          <td className="py-3.5 px-4 tabular-nums col-zone-start">
                            <div className="text-base font-bold text-[var(--text-heading)]">
                              {formatWatts(app.signatureWatts)}
                            </div>
                            {app.minWatts > 0 && app.maxWatts > 0 && app.maxWatts - app.minWatts > app.signatureWatts * 0.25 && (
                              <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5 flex-wrap">
                                <span>Range: {formatWatts(app.minWatts)} – {formatWatts(app.maxWatts)}</span>
                                {scenarios.hasModes && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedModeApplianceId(expandedModeApplianceId === app.id ? null : app.id)}
                                    className="ww-touch-btn text-xs font-mono px-2 py-0.5 min-h-[28px] rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    title="Toggle low & high speed calculations"
                                  >
                                    <span>{app.modes?.length || 2} Speeds</span>
                                    <span>{expandedModeApplianceId === app.id ? "▴" : "▾"}</span>
                                  </button>
                                )}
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
                            {scenarios.hasModes && scenarios.lowMode && scenarios.highMode && (
                              <div className="text-xs font-mono text-[var(--text-muted)] mt-1 font-medium">
                                Range: {formatPhp(scenarios.lowMode.monthlyCost)} – {formatPhp(scenarios.highMode.monthlyCost)}
                              </div>
                            )}
                          </td>

                          {/* Actions with Retest & 2-step Confirm Delete */}
                          <td className="py-3.5 px-3 col-zone-start text-right">
                            {confirmDeleteId === app.id ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteAppliance(app.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="btn-danger ww-touch-btn text-xs font-mono py-1 px-2.5 min-h-[30px] rounded-md shadow-sm font-semibold"
                                  aria-label={`Confirm delete ${app.name}`}
                                >
                                  Delete?
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="btn-vercel-ghost ww-touch-btn text-xs font-mono py-1 px-2.5 min-h-[30px] rounded-md"
                                  aria-label="Cancel delete"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {onAnalyzeAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => onAnalyzeAppliance(app.id)}
                                    className="appliance-action-btn text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20"
                                    title={`See ways to save on ${app.name}`}
                                    aria-label={`See ways to save on ${app.name}`}
                                  >
                                    <TrendingDownIcon size={14} />
                                  </button>
                                )}
                                {onEditAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingAppliance(app)}
                                    className="appliance-action-btn text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 hover:border-[var(--border-hover)]"
                                    title={`Edit ${app.name}`}
                                    aria-label={`Edit ${app.name}`}
                                  >
                                    <EditIcon size={14} />
                                  </button>
                                )}
                                {onRetestAppliance && (
                                  <button
                                    type="button"
                                    onClick={() => onRetestAppliance(app)}
                                    className="appliance-action-btn text-amber-700 dark:text-amber-400 hover:bg-[var(--surface-hover)] hover:border-[var(--border-hover)]"
                                    title={`Retest ${app.name} power`}
                                    aria-label={`Retest ${app.name}`}
                                  >
                                    <RotateCwIcon size={14} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(app.id)}
                                  className="appliance-action-btn text-red-600 dark:text-red-400 hover:bg-red-500/15"
                                  title="Delete appliance"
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
                              <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-2.5 font-mono text-xs animate-fade-in shadow-xs">
                                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2 flex-wrap gap-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-[var(--text-heading)] uppercase tracking-wider text-xs">
                                      Speed Modes Comparison ({app.name})
                                    </span>
                                    <span className="text-[var(--text-muted)] font-medium">
                                      Total runtime: {formatDailyRuntime(scenarios.totalDailyHours)}/day
                                    </span>
                                  </div>
                                  <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 font-bold px-2.5 py-0.5 rounded-full text-xs">
                                    Potential Savings: Save up to {formatPhp(scenarios.monthlySavingsDelta)}/month on {scenarios.lowMode?.name}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                                  {scenarios.modes.map((m, idx) => (
                                    <div
                                      key={m.name}
                                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 min-w-0 ${
                                        idx === 0
                                          ? "bg-emerald-500/[0.08] border-emerald-500/30 text-emerald-950 dark:text-emerald-100"
                                          : "bg-amber-500/[0.08] border-amber-500/30 text-amber-950 dark:text-amber-100"
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <strong className="text-xs font-bold">{m.name}</strong>
                                          <span className="text-xs px-1.5 py-0.2 rounded font-bold uppercase bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]">
                                            {idx === 0 ? "Min / Eco" : "Max / Peak"}
                                          </span>
                                        </div>
                                        <div className="text-xs text-[var(--text-muted)] mt-1">
                                          Power: <strong>{formatWatts(m.watts)}</strong> · Rate: <strong>{formatPhp(m.hourlyCost)}/hr</strong>
                                        </div>
                                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                                          Habit split: {formatDailyRuntime(m.dailyHours)}/day
                                        </div>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <span className="text-sm font-extrabold text-[var(--text-heading)] block">
                                          {formatPhp(m.monthlyCost)}/mo
                                        </span>
                                        <span className="text-xs text-[var(--text-muted)] font-medium">
                                          (if 100% {idx === 0 ? "Eco" : "Peak"})
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="text-xs text-[var(--text-muted)] flex items-center justify-between pt-1 flex-wrap gap-2">
                                  <span>
                                    Current habit forecast ({scenarios.modes.map((m) => `${formatDailyRuntime(m.dailyHours)} ${m.name}`).join(" + ")}): <strong className="text-[var(--text-heading)] font-bold">{formatPhp(scenarios.weightedMonthlyCost)}/month</strong> (Weighted Avg: ~{scenarios.effectiveWeightedWatts.toFixed(1)} W)
                                  </span>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    Choosing {scenarios.lowMode?.name} over {scenarios.highMode?.name} reduces continuous load by {formatWatts(Math.max(0, (scenarios.highMode?.watts || 0) - (scenarios.lowMode?.watts || 0)))}
                                  </span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      );
                        })}
                      </React.Fragment>
                    ))}
                    {!isGroupedDisplay &&
                      paginatedAppliances.length < pageSize &&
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
          <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-3 pt-3 border-t border-[var(--border)] text-xs">
            <div className="ww-gradient-badge flex items-center justify-center gap-2 flex-wrap px-3 py-1.5 rounded-lg font-medium text-center">
              <span>
                Showing <span className="font-mono tabular-nums font-semibold">{filteredAppliances.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredAppliances.length)}</span> of <span className="font-mono tabular-nums font-semibold">{filteredAppliances.length}</span> {filteredAppliances.length === 1 ? "appliance" : "appliances"}
              </span>
              {categoryFilter !== "all" && (
                <span className="text-[var(--text-dim)] font-semibold">
                  ({categoryFilter === "high_cost" ? "₱250+/mo" : "Active Now"})
                </span>
              )}
              {selectedIds.size > 0 && (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  · {selectedIds.size} selected
                </span>
              )}
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none min-w-0 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--btn-secondary-border)] bg-[var(--surface-sunken)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex items-center justify-center gap-1 font-semibold"
                aria-label="Previous page"
              >
                <ChevronLeftIcon size={13} className="shrink-0" />
                <span className="xs:hidden">Prev</span>
                <span className="hidden xs:inline">Previous</span>
              </button>
              <span className="px-1.5 sm:px-2 py-1 text-[var(--text-muted)] font-medium text-center shrink-0">
                <span className="xs:hidden font-mono tabular-nums">{safePage}/{totalPages}</span>
                <span className="hidden xs:inline">Page <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">{safePage}</span> of <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">{totalPages}</span></span>
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none min-w-0 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--btn-secondary-border)] bg-[var(--surface-sunken)] text-[var(--text-heading)] hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex items-center justify-center gap-1 font-semibold"
                aria-label="Next page"
              >
                <span>Next</span>
                <ChevronRightIcon size={13} className="shrink-0" />
              </button>
            </div>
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
            className="dialog-box modal-content ww-modal-shell max-w-lg w-full text-left"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-modal-title"
          >
            {/* Sticky Modal Header */}
            <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 flex items-center justify-center shrink-0 shadow-sm">
                  <AlertTriangleIcon size={18} className="stroke-[2.2]" />
                </div>
                <div className="min-w-0">
                  <h2 id="bulk-delete-modal-title" className="text-base sm:text-lg font-bold text-[var(--text-heading)] leading-snug">
                    Delete {selectedIds.size} {selectedIds.size === 1 ? "Appliance" : "Appliances"}?
                  </h2>
                  <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] mt-0.5">
                    Permanent removal · This action cannot be undone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
                aria-label="Close dialog"
              >
                <XIcon size={16} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="ww-modal-body p-4 sm:p-5 space-y-4">
              {/* Contextual Warning Callout */}
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircleIcon size={16} className="text-red-500 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  This will permanently remove the saved appliance profiles, power measurements, and monthly cost forecasts for the selected appliances.
                </div>
              </div>

              {/* Selected Appliance List with Categorized Icons */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-mono flex-wrap gap-1.5">
                  <span className="uppercase tracking-wider text-[var(--text-muted)] font-bold text-xs">
                    Appliances to be deleted ({selectedIds.size}):
                  </span>
                  <span className="text-red-600 dark:text-red-400 font-bold text-xs">
                    ~{formatWatts(appliances.filter((a) => selectedIds.has(a.id)).reduce((sum, a) => sum + a.signatureWatts, 0))} total combined power
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-1.5 p-2 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)]">
                  {appliances
                    .filter((a) => selectedIds.has(a.id))
                    .map((app) => (
                      <div
                        key={app.id}
                        className="flex items-center justify-between p-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-xs font-mono"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <div className="w-6 h-6 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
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
            </div>

            {/* Sticky Modal Actions */}
            <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs font-mono px-4 py-2 rounded-xl justify-center"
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
                className="btn-danger w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs font-mono px-4 py-2 rounded-xl flex items-center justify-center gap-1.5 shadow-sm font-semibold"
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
