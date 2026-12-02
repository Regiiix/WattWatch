"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import type { ApplianceRecord, UsageSession } from "@/types";
import {
  aggregateSessionAnalytics,
  computeBillingCycleComparison,
  sanitizeBillingCycleDay
} from "@/lib/sessionAnalytics";
import {
  formatPhp,
  formatKwh,
  formatWatts,
  formatDailyRuntime,
  roundDailyHours,
  MIN_DAILY_RUNTIME_HOURS,
  getLoadSeverity,
  getMonthlyCostSeverity
} from "@/lib/formatters";
import {
  calculateMonthlyEnergyKwh,
  calculateMonthlyCost,
  getEffectiveDailyHours,
  getEffectiveDailyKwh,
  getEffectiveMonthlyCost,
  getEffectiveMonthlyKwh,
  getEffectiveWeightedWatts
} from "@/lib/calculations";
import {
  calculateCombinedAppliances,
  generateComboSavingTips,
  getSingleApplianceSavingTips
} from "@/lib/applianceCombos";
import {
  DEFAULT_SOLECO_FALLBACK_PERIOD,
  DEFAULT_SOLECO_FALLBACK_RATE,
  formatExactTariffInput,
  formatServicePeriodLabel,
  type SolecoTariffSnapshot,
  type TariffSource
} from "@/lib/solecoTariff";
import {
  TrendingDownIcon,
  ZapIcon,
  getApplianceIcon,
  CheckIcon,
  SlidersIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  PrinterIcon,
  FileTextIcon,
  ChevronDownIcon,
  EditIcon,
  XIcon,
  ShieldCheckIcon,
  ClockIcon,
  LightbulbIcon,
  HelpCircleIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";

const EditApplianceModal = dynamic(
  () => import("@/components/EditApplianceModal").then((m) => m.EditApplianceModal),
  { ssr: false }
);
const AppliancePickerPopover = dynamic(
  () => import("@/components/ui/AppliancePickerPopover").then((m) => m.AppliancePickerPopover),
  { ssr: false }
);

interface AnalysisViewProps {
  rate: number;
  tariffSource?: TariffSource;
  solecoInfo?: SolecoTariffSnapshot;
  onRateChange: (newRate: number, source?: TariffSource) => void;
  monthlyBudget?: number;
  onBudgetChange?: (newBudget: number) => void;
  billingCycleDay?: number;
  onBillingCycleDayChange?: (day: number) => void;
  householdName?: string;
  averagePower: number;
  baselineWatts: number;
  appliances?: ApplianceRecord[];
  onUpdateApplianceHours?: (id: string, hours: number) => void;
  onEditAppliance?: (appliance: ApplianceRecord) => void;
  focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline" | null;
  onClearFocusTarget?: () => void;
  selectedApplianceId?: string | null;
  onClearSelectedApplianceId?: () => void;
  isLive?: boolean;
  activeSessions?: UsageSession[];
  recentSessions?: UsageSession[];
  onOpenCalibration?: () => void;
}

interface CostShareSliceItem {
  id: string;
  name: string;
  room?: string;
  monthlyCost: number;
}

interface CostShareDonutCardProps {
  applianceBreakdown: CostShareSliceItem[];
  totalAppliancesMonthlyCost: number;
  shareChartMode: "appliance" | "room";
  onShareChartModeChange: (mode: "appliance" | "room") => void;
  onSelectAppliance: (id: string) => void;
}

const CostShareDonutCard: React.FC<CostShareDonutCardProps> = React.memo(
  ({
    applianceBreakdown,
    totalAppliancesMonthlyCost,
    shareChartMode,
    onShareChartModeChange,
    onSelectAppliance
  }) => {
    const { hasAnyRoom, effectiveMode, chartSlices } = useMemo(() => {
      const palette = ["#0d6e52", "#1f8a68", "#c25e1a", "#d97706", "#8f887b"];
      const anyRoom = applianceBreakdown.some((item) => Boolean(item.room && item.room.trim()));
      const mode = anyRoom ? shareChartMode : "appliance";
      let rawSlices: { id: string; label: string; monthlyCost: number; selectable: boolean }[];
      if (mode === "room") {
        const byRoom = new Map<string, number>();
        for (const item of applianceBreakdown) {
          const roomKey = item.room && item.room.trim() ? item.room.trim() : "Unassigned";
          byRoom.set(roomKey, (byRoom.get(roomKey) ?? 0) + item.monthlyCost);
        }
        rawSlices = Array.from(byRoom.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([roomName, cost]) => ({
            id: `room:${roomName}`,
            label: roomName,
            monthlyCost: cost,
            selectable: false
          }));
      } else {
        const sorted = [...applianceBreakdown].sort((a, b) => b.monthlyCost - a.monthlyCost);
        const top = sorted.slice(0, 4).map((item) => ({
          id: item.id,
          label: item.name,
          monthlyCost: item.monthlyCost,
          selectable: true
        }));
        const rest = sorted.slice(4).reduce((acc, s) => acc + s.monthlyCost, 0);
        rawSlices =
          rest > 0
            ? [...top, { id: "__other", label: "Other appliances", monthlyCost: rest, selectable: false }]
            : top;
      }
      const circumference = 2 * Math.PI * 46;
      let runningOffset = 0;
      const slices = rawSlices.map((slice, idx) => {
        const share = totalAppliancesMonthlyCost > 0 ? slice.monthlyCost / totalAppliancesMonthlyCost : 0;
        const dashLength = Math.max(2, share * circumference);
        const strokeDashoffset = -runningOffset;
        runningOffset += share * circumference;
        return {
          ...slice,
          sharePct: share * 100,
          color: palette[idx % palette.length],
          dashLength,
          strokeDashoffset
        };
      });
      return { hasAnyRoom: anyRoom, effectiveMode: mode, chartSlices: slices };
    }, [applianceBreakdown, totalAppliancesMonthlyCost, shareChartMode]);

    if (applianceBreakdown.length < 2 || totalAppliancesMonthlyCost <= 0) {
      return null;
    }

    const radius = 46;
    const circumference = 2 * Math.PI * radius;

    return (
      <figure className="ww-cost-share-figure p-3.5 sm:p-4 my-2.5 rounded-2xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <figcaption className="text-xs font-semibold tracking-tight text-[var(--text-heading)]">
            Monthly Cost Share
          </figcaption>
          {hasAnyRoom && (
            <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] p-0.5 text-[11px]">
              <button
                type="button"
                aria-pressed={effectiveMode === "appliance"}
                onClick={() => onShareChartModeChange("appliance")}
                className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                  effectiveMode === "appliance"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                }`}
              >
                By Appliance
              </button>
              <button
                type="button"
                aria-pressed={effectiveMode === "room"}
                onClick={() => onShareChartModeChange("room")}
                className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                  effectiveMode === "room"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                }`}
              >
                By Room
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-4">
          <svg
            width={116}
            height={116}
            viewBox="0 0 128 128"
            role="img"
            aria-label={`Monthly cost breakdown totaling ${formatPhp(totalAppliancesMonthlyCost)} across ${chartSlices
              .map((s) => `${s.label} ${Math.round(s.sharePct)}%`)
              .join(", ")}`}
            className="shrink-0"
          >
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="var(--border)"
              strokeWidth="14"
            />
            <g transform="rotate(-90 64 64)">
              {chartSlices.map((slice) => (
                <circle
                  key={slice.id}
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="14"
                  strokeDasharray={`${slice.dashLength} ${circumference}`}
                  strokeDashoffset={slice.strokeDashoffset}
                />
              ))}
            </g>
            <text
              x="64"
              y="58"
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="10"
              fontWeight="600"
            >
              Total
            </text>
            <text
              x="64"
              y="74"
              textAnchor="middle"
              fill="var(--text-heading)"
              fontSize="11.5"
              fontWeight="700"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatPhp(totalAppliancesMonthlyCost)}
            </text>
          </svg>

          <ul className="ww-cost-share-legend flex-1 w-full min-w-0 list-none m-0 p-0 space-y-1 text-xs">
            {chartSlices.map((slice) => (
              <li key={`legend-${slice.id}`}>
                {slice.selectable ? (
                  <button
                    type="button"
                    onClick={() => onSelectAppliance(slice.id)}
                    className="ww-cost-share-legend-btn w-full flex items-center justify-between gap-2.5 py-1.5 px-2.5 rounded-lg hover:bg-[var(--surface)] transition-colors text-left"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-[var(--text-heading)]">
                        {slice.label}
                      </span>
                    </span>
                    <span className="font-sans tabular-nums text-[var(--text-muted)] shrink-0">
                      <span>{Math.round(slice.sharePct)}%</span>
                      <span aria-hidden="true" className="mx-1">·</span>
                      <strong className="text-[var(--text-heading)] font-semibold">
                        {formatPhp(slice.monthlyCost)}
                      </strong>
                    </span>
                  </button>
                ) : (
                  <div className="ww-cost-share-legend-row flex items-center justify-between gap-2.5 py-1.5 px-2.5 rounded-lg">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-[var(--text-heading)]">
                        {slice.label}
                      </span>
                    </span>
                    <span className="font-sans tabular-nums text-[var(--text-muted)] shrink-0">
                      <span>{Math.round(slice.sharePct)}%</span>
                      <span aria-hidden="true" className="mx-1">·</span>
                      <strong className="text-[var(--text-heading)] font-semibold">
                        {formatPhp(slice.monthlyCost)}
                      </strong>
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </figure>
    );
  }
);
CostShareDonutCard.displayName = "CostShareDonutCard";

export const AnalysisView: React.FC<AnalysisViewProps> = React.memo(({
  rate,
  tariffSource = "soleco-auto",
  solecoInfo,
  onRateChange,
  monthlyBudget = 500,
  onBudgetChange,
  billingCycleDay = 1,
  onBillingCycleDayChange,
  householdName = "",
  averagePower,
  baselineWatts,
  appliances = [],
  onUpdateApplianceHours,
  onEditAppliance,
  focusTarget = null,
  onClearFocusTarget,
  selectedApplianceId = null,
  onClearSelectedApplianceId,
  isLive = false,
  activeSessions = [],
  recentSessions = [],
  onOpenCalibration
}) => {
  const solecoRate =
    solecoInfo && typeof solecoInfo.rate === "number" && Number.isFinite(solecoInfo.rate) && solecoInfo.rate > 0
      ? solecoInfo.rate
      : DEFAULT_SOLECO_FALLBACK_RATE;
  const solecoPeriodLabel =
    solecoInfo?.periodLabel || formatServicePeriodLabel(DEFAULT_SOLECO_FALLBACK_PERIOD);

  const { error: toastError, success: toastSuccess } = useToast();
  const safeCycleDay = sanitizeBillingCycleDay(billingCycleDay);
  const allUsageSessions = useMemo(
    () => [...activeSessions, ...recentSessions],
    [activeSessions, recentSessions]
  );
  const sessionSummary = useMemo(
    () => aggregateSessionAnalytics(allUsageSessions, appliances, rate),
    [allUsageSessions, appliances, rate]
  );
  const cycleComparison = useMemo(
    () => computeBillingCycleComparison(allUsageSessions, rate, safeCycleDay),
    [allUsageSessions, rate, safeCycleDay]
  );
  // Editable string state for Tariff Rate so user can freely backspace, clear, and type decimals
  const [rateInput, setRateInput] = useState<string>(() => formatExactTariffInput(rate));
  const [isTariffFocused, setIsTariffFocused] = useState(false);
  const [isSimulatorFocused, setIsSimulatorFocused] = useState(false);
  const [editingAppliance, setEditingAppliance] = useState<ApplianceRecord | null>(null);
  const [mobileSection, setMobileSection] = useState<"forecast" | "simulator" | "breakdown">(() =>
    appliances.length > 0 ? "simulator" : "forecast"
  );

  useEffect(() => {
    if (focusTarget === "tariff") {
      setMobileSection("forecast");
      setIsTariffFocused(true);
      let rafId: number;
      const timer = setTimeout(() => {
        rafId = requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const container = document.getElementById("tariff-rate-container");
            if (container) {
              container.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            const input = document.getElementById("tariff-rate-input") as HTMLInputElement;
            if (input) {
              input.focus();
              input.select();
            }
          });
        });
      }, 80);
      const timeout = setTimeout(() => {
        setIsTariffFocused(false);
        onClearFocusTarget?.();
      }, 12000);
      return () => {
        clearTimeout(timer);
        if (rafId) cancelAnimationFrame(rafId);
        clearTimeout(timeout);
      };
    } else if (focusTarget === "simulator") {
      setMobileSection("simulator");
      setIsSimulatorFocused(true);
      let rafId: number;
      const timer = setTimeout(() => {
        rafId = requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const container = document.getElementById("savings-simulator-card");
            if (container) {
              container.scrollIntoView({ behavior: "smooth", block: "center" });
            }
            const slider = document.getElementById("savings-cut-slider") as HTMLInputElement;
            if (slider) {
              slider.focus();
            }
          });
        });
      }, 80);
      const timeout = setTimeout(() => {
        setIsSimulatorFocused(false);
        onClearFocusTarget?.();
      }, 12000);
      return () => {
        clearTimeout(timer);
        if (rafId) cancelAnimationFrame(rafId);
        clearTimeout(timeout);
      };
    }
  }, [focusTarget, onClearFocusTarget]);

  // Executive Report Modal state & Body scroll lock + ESC listener
  const [showPrintReport, setShowPrintReport] = useState<boolean>(false);
  const [shareChartMode, setShareChartMode] = useState<"appliance" | "room">("appliance");
  const reportBackdropMouseDownRef = useRef(false);

  // Deep-link trigger for Executive Report modal
  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.get("report") === "true") {
        setShowPrintReport(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!showPrintReport) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowPrintReport(false);
      }
    };
    document.body.classList.add("modal-open");
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showPrintReport]);

  const handlePrint = () => {
    // Release body scroll lock so browser print engine renders full document height
    document.body.classList.remove("modal-open");
    document.body.style.overflow = "";
    window.print();
    setTimeout(() => {
      if (showPrintReport) {
        document.body.classList.add("modal-open");
      }
    }, 500);
  };

  // Monthly Budget local draft
  const [isEditingBudget, setIsEditingBudget] = useState<boolean>(false);
  const [budgetInput, setBudgetInput] = useState<string>(String(monthlyBudget));

  useEffect(() => {
    setBudgetInput(String(monthlyBudget));
  }, [monthlyBudget]);

  const handleBudgetSubmit = () => {
    const parsed = parseFloat(budgetInput);
    if (!Number.isNaN(parsed) && parsed > 0 && onBudgetChange) {
      onBudgetChange(parsed);
    } else {
      setBudgetInput(String(monthlyBudget));
    }
    setIsEditingBudget(false);
  };

  const handlePresetBudget = (val: number) => {
    setBudgetInput(String(val));
    if (onBudgetChange) onBudgetChange(val);
  };

  useEffect(() => {
    const parsedCurrent = parseFloat(rateInput);
    if (parsedCurrent !== rate) {
      setRateInput(formatExactTariffInput(rate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate]);

  const handleRateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRateInput(e.target.value);
  };

  const handleRateInputBlur = () => {
    const parsed = parseFloat(rateInput);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setRateInput(formatExactTariffInput(rate));
    } else {
      const cleanVal = Math.round(parsed * 10000) / 10000;
      setRateInput(formatExactTariffInput(cleanVal));
    }
  };

  const handleSaveRate = () => {
    setIsTariffFocused(false);
    onClearFocusTarget?.();
    const parsed = parseFloat(rateInput);
    const finalVal = !Number.isNaN(parsed) && parsed > 0 ? parsed : rate;
    const cleanVal = Math.round(finalVal * 10000) / 10000;
    setRateInput(formatExactTariffInput(cleanVal));
    onRateChange(cleanVal, "manual");
  };

  // Multi-selection state for combined appliances mode
  const [selectedComboIds, setSelectedComboIds] = useState<string[]>([]);

  useEffect(() => {
    if (appliances.length > 0) {
      setSelectedComboIds(appliances.map((a) => a.id));
    }
  }, [appliances]);

  // Selected appliance to analyze: always prioritize saved appliances so saving tips show immediately
  const hasUserPickedSelectionRef = useRef<boolean>(false);
  const [selectedId, setSelectedId] = useState<string>(() =>
    selectedApplianceId && appliances.some((a) => a.id === selectedApplianceId)
      ? selectedApplianceId
      : appliances.length >= 2
      ? "combined"
      : appliances[0]?.id || "live"
  );

  const isPlugOffline = !isLive || (averagePower - baselineWatts <= 0.05 && averagePower <= 0.05);

  // Honor 1-tap deep links from Dashboard / My Appliances ("See Ways to Save")
  useEffect(() => {
    if (!selectedApplianceId) return;
    const match = appliances.find((a) => a.id === selectedApplianceId);
    if (match) {
      hasUserPickedSelectionRef.current = true;
      setSelectedId(match.id);
      setMobileSection("simulator");
      const effHours = getEffectiveDailyHours(match);
      setHours(effHours);
      setUsageUnit(effHours < 1 ? "min" : "hr");
    }
    onClearSelectedApplianceId?.();
  }, [selectedApplianceId, appliances, onClearSelectedApplianceId]);

  // Auto-upgrade from "live" to saved appliances once cloud appliances hydrate (unless user manually picked "live")
  useEffect(() => {
    if (!hasUserPickedSelectionRef.current && selectedId === "live" && appliances.length > 0) {
      setSelectedId(appliances.length >= 2 ? "combined" : appliances[0].id);
      setMobileSection("simulator");
    }
  }, [appliances, selectedId]);

  // Fall back safely if the currently selected appliance was removed from the database
  useEffect(() => {
    if (selectedId !== "live" && selectedId !== "combined") {
      const exists = appliances.some((a) => a.id === selectedId);
      if (!exists && appliances.length > 0) {
        setSelectedId(appliances.length >= 2 ? "combined" : appliances[0].id);
      }
    }
  }, [appliances, selectedId]);

  const isCombined = selectedId === "combined" && appliances.length >= 2;
  const activeComboAppliances = useMemo(() => {
    const selectedSet = new Set(selectedComboIds);
    return appliances.filter((a) => selectedSet.has(a.id));
  }, [appliances, selectedComboIds]);

  const effectiveComboAppliances = useMemo(() => {
    return activeComboAppliances.length > 0 ? activeComboAppliances : appliances;
  }, [activeComboAppliances, appliances]);

  const comboSummary = useMemo(() => {
    return calculateCombinedAppliances(effectiveComboAppliances, rate);
  }, [effectiveComboAppliances, rate]);

  const isLivePlugSelected = selectedId === "live";
  const selectedAppliance =
    isCombined || isLivePlugSelected
      ? null
      : appliances.find((a) => a.id === selectedId) || null;

  // Compute active tips: If an individual appliance is selected, generate friendly tailored tips for it.
  // If combined or live mode is selected, show household combo tips when >= 2 appliances exist.
  const activeTips = useMemo(() => {
    if (selectedAppliance) {
      return getSingleApplianceSavingTips(selectedAppliance, rate);
    }
    if ((isCombined || isLivePlugSelected) && comboSummary.tips.length > 0) {
      return comboSummary.tips;
    }
    if (appliances.length > 0) {
      return getSingleApplianceSavingTips(appliances[0], rate);
    }
    return [];
  }, [selectedAppliance, isCombined, isLivePlugSelected, comboSummary.tips, appliances, rate]);

  // Single unified daily operating hours state (honors multi-mode weighted totals)
  const effectiveSelectedHours = selectedAppliance ? getEffectiveDailyHours(selectedAppliance) : null;
  const [hours, setHours] = useState<number>(effectiveSelectedHours ?? 8);
  const [usageUnit, setUsageUnit] = useState<"min" | "hr">(() =>
    (effectiveSelectedHours ?? 8) < 1 ? "min" : "hr"
  );

  // Synchronize hours whenever the selected appliance changes or its calibrated hours update
  useEffect(() => {
    if (effectiveSelectedHours != null) {
      setHours(effectiveSelectedHours);
      setUsageUnit(effectiveSelectedHours < 1 ? "min" : "hr");
    }
  }, [selectedAppliance?.id, effectiveSelectedHours]);

  const appliancesRef = useRef(appliances);
  appliancesRef.current = appliances;
  const isPlugOfflineRef = useRef(isPlugOffline);
  isPlugOfflineRef.current = isPlugOffline;

  const handleSelectAppliance = useCallback(
    (id: string) => {
      hasUserPickedSelectionRef.current = true;
      setSelectedId(id);
      if (id === "live" && isPlugOfflineRef.current) {
        toastError(
          "Smart plug is offline or not plugged in (0.0 W). Connect it to an active wall outlet to stream live power readings.",
          "Smart Plug Offline"
        );
      }
      if (id !== "live" && id !== "combined") {
        const found = appliancesRef.current.find((a) => a.id === id);
        if (found) {
          const effHours = getEffectiveDailyHours(found);
          setHours(effHours);
          setUsageUnit(effHours < 1 ? "min" : "hr");
        }
      }
    },
    [toastError]
  );

  const handleHoursSliderChange = (newHours: number) => {
    const clamped = roundDailyHours(newHours, MIN_DAILY_RUNTIME_HOURS);
    setHours(clamped);
    if (selectedAppliance && onUpdateApplianceHours) {
      onUpdateApplianceHours(selectedAppliance.id, clamped);
    }
  };

  // Popover state for scalable multi-appliance switcher
  const [isApplianceMenuOpen, setIsApplianceMenuOpen] = useState<boolean>(false);
  const [isComboFilterOpen, setIsComboFilterOpen] = useState<boolean>(false);
  const [isBreakdownExpanded, setIsBreakdownExpanded] = useState<boolean>(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(false);
  const [isMobileRateEditorOpen, setIsMobileRateEditorOpen] = useState<boolean>(false);
  const [isTipsExpanded, setIsTipsExpanded] = useState<boolean>(false);
  const [isMeasuredHelpOpen, setIsMeasuredHelpOpen] = useState<boolean>(false);
  const [isMeasuredExpanded, setIsMeasuredExpanded] = useState<boolean>(false);
  const [isMeasuredSectionOpen, setIsMeasuredSectionOpen] = useState<boolean>(false);
  const [selectedBarDateKey, setSelectedBarDateKey] = useState<string | null>(null);

  // Match the two-column CSS Grid breakpoint (768px) so the split breakdown
  // fills the vertical space alongside the taller tips column without extra
  // mobile vertical sprawl.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const syncViewport = () => setIsDesktopViewport(mediaQuery.matches);
    syncViewport();
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", syncViewport);
      return () => mediaQuery.removeEventListener("change", syncViewport);
    }
    mediaQuery.addListener(syncViewport);
    return () => mediaQuery.removeListener(syncViewport);
  }, []);
  const applianceMenuRef = useRef<HTMLDivElement>(null);
  const applianceTriggerRef = useRef<HTMLButtonElement>(null);
  const comboFilterRef = useRef<HTMLDivElement>(null);
  const comboTriggerRef = useRef<HTMLButtonElement>(null);

  // Close popovers on click outside or Escape
  useEffect(() => {
    if (!isApplianceMenuOpen && !isComboFilterOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('[data-appliance-picker-portal="true"]')) return;
      const target = e.target as Node;
      if (
        isApplianceMenuOpen &&
        applianceMenuRef.current &&
        !applianceMenuRef.current.contains(target)
      ) {
        setIsApplianceMenuOpen(false);
      }
      if (
        isComboFilterOpen &&
        comboFilterRef.current &&
        !comboFilterRef.current.contains(target)
      ) {
        setIsComboFilterOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsApplianceMenuOpen(false);
        setIsComboFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isApplianceMenuOpen, isComboFilterOpen]);

  const sortedAppliances = useMemo(() => {
    return [...appliances].sort((a, b) => b.signatureWatts - a.signatureWatts);
  }, [appliances]);

  const netWatts = isCombined
    ? comboSummary.totalWatts
    : selectedAppliance
    ? getEffectiveWeightedWatts(selectedAppliance)
    : averagePower > 0
    ? Math.max(0, averagePower - baselineWatts)
    : 0;

  // Forecast calculations based on daily operating hours or combination
  const dailyKwh = isCombined ? comboSummary.dailyKwh : (netWatts * hours) / 1000;
  const dailyCost = isCombined ? comboSummary.dailyCost : dailyKwh * rate;
  const weeklyKwh = isCombined ? comboSummary.weeklyKwh : dailyKwh * 7;
  const weeklyCost = isCombined ? comboSummary.weeklyCost : dailyCost * 7;
  const projectedMonthlyKwh = isCombined
    ? comboSummary.monthlyKwh
    : calculateMonthlyEnergyKwh(netWatts, hours);
  const projectedMonthlyCost = isCombined
    ? comboSummary.monthlyCost
    : calculateMonthlyCost(projectedMonthlyKwh, rate);
  const annualCost = isCombined ? comboSummary.annualCost : projectedMonthlyCost * 12;

  // Semantic load severity tier
  const loadSeverity = getLoadSeverity(netWatts);

  // Everyday household view: hide electrical jargon (W / kWh) unless toggled on
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  // Target appliance in Whole Home simulator ("top" = highest-cost appliance, "all" = every appliance, or specific ID)
  const [simTargetId, setSimTargetId] = useState<string>("top");

  const sortedComboByCost = useMemo(() => {
    return [...effectiveComboAppliances].sort(
      (a, b) => getEffectiveMonthlyCost(b, rate) - getEffectiveMonthlyCost(a, rate)
    );
  }, [effectiveComboAppliances, rate]);

  const simTargetAppliance = useMemo(() => {
    if (!isCombined || sortedComboByCost.length === 0 || simTargetId === "all") return null;
    if (simTargetId !== "top") {
      const explicit = sortedComboByCost.find((a) => a.id === simTargetId);
      if (explicit) return explicit;
    }
    return sortedComboByCost[0] ?? null;
  }, [isCombined, sortedComboByCost, simTargetId]);

  const topCostAppliance = useMemo(() => {
    if (sortedComboByCost.length > 0) return sortedComboByCost[0];
    return [...appliances].sort(
      (a, b) => getEffectiveMonthlyCost(b, rate) - getEffectiveMonthlyCost(a, rate)
    )[0] ?? null;
  }, [sortedComboByCost, appliances, rate]);

  // Single unified savings slider: hours cut per day
  const [reductionHours, setReductionHours] = useState<number>(2);
  const targetBaselineHours = isCombined
    ? simTargetAppliance
      ? getEffectiveDailyHours(simTargetAppliance)
      : Math.max(0.5, Number(comboSummary.averageHours.toFixed(2)))
    : hours;
  const effectiveCut = Math.min(targetBaselineHours, reductionHours);
  const newDailyHours = Math.max(0, parseFloat((targetBaselineHours - effectiveCut).toFixed(4)));

  const { newMonthlyCost, newMonthlyKwh } = useMemo(() => {
    if (!isCombined) {
      const kwh = calculateMonthlyEnergyKwh(netWatts, newDailyHours);
      return {
        newMonthlyCost: calculateMonthlyCost(kwh, rate),
        newMonthlyKwh: kwh
      };
    }
    let costSum = 0;
    let kwhSum = 0;
    for (let i = 0; i < effectiveComboAppliances.length; i++) {
      const app = effectiveComboAppliances[i];
      const h = getEffectiveDailyHours(app);
      const w = getEffectiveWeightedWatts(app);
      const shouldCutThis = !simTargetAppliance || simTargetAppliance.id === app.id;
      const cut = shouldCutThis ? Math.min(h, effectiveCut) : 0;
      const newH = Math.max(0, h - cut);
      const kwh = calculateMonthlyEnergyKwh(w, newH);
      kwhSum += kwh;
      costSum += calculateMonthlyCost(kwh, rate);
    }
    return { newMonthlyCost: costSum, newMonthlyKwh: kwhSum };
  }, [isCombined, netWatts, newDailyHours, rate, effectiveComboAppliances, simTargetAppliance, effectiveCut]);

  const savedMonthlyKwh = Math.max(0, projectedMonthlyKwh - newMonthlyKwh);
  const savedMonthlyCost = Math.max(0, projectedMonthlyCost - newMonthlyCost);

  // Daily, Weekly, and Monthly cost share breakdown across all calibrated appliances
  const applianceBreakdown = useMemo(() => {
    return appliances.map((app) => {
      const appHours = getEffectiveDailyHours(app);
      const appDailyKwh = getEffectiveDailyKwh(app);
      const appDailyCost = appDailyKwh * rate;
      const appWeeklyCost = appDailyCost * 7;
      const monthlyKwh = getEffectiveMonthlyKwh(app);
      const monthlyCost = getEffectiveMonthlyCost(app, rate);
      return {
        ...app,
        appHours,
        appDailyCost,
        appWeeklyCost,
        monthlyKwh,
        monthlyCost
      };
    });
  }, [appliances, rate]);
  const { totalAppliancesMonthlyCost, totalAppliancesMonthlyKwh } = useMemo(() => {
    let costSum = 0;
    let kwhSum = 0;
    for (let i = 0; i < applianceBreakdown.length; i++) {
      costSum += applianceBreakdown[i].monthlyCost;
      kwhSum += applianceBreakdown[i].monthlyKwh;
    }
    return { totalAppliancesMonthlyCost: costSum, totalAppliancesMonthlyKwh: kwhSum };
  }, [applianceBreakdown]);
  const totalSeverity = getMonthlyCostSeverity(totalAppliancesMonthlyCost);
  const collapsedBreakdownLimit = isDesktopViewport && activeTips.length > 0 ? 5 : 3;
  const hasCollapsibleBreakdown = applianceBreakdown.length > collapsedBreakdownLimit;
  const visibleBreakdownItems = isBreakdownExpanded
    ? applianceBreakdown
    : applianceBreakdown.slice(0, collapsedBreakdownLimit);
  const remainingBreakdownCount = Math.max(0, applianceBreakdown.length - collapsedBreakdownLimit);
  const remainingBreakdownCost = applianceBreakdown
    .slice(collapsedBreakdownLimit)
    .reduce((sum, item) => sum + item.monthlyCost, 0);

  // Household Monthly Budget Tracker Metrics
  const targetBudget = monthlyBudget > 0 ? monthlyBudget : 500;
  const currentTotalMonthly = totalAppliancesMonthlyCost > 0 ? totalAppliancesMonthlyCost : projectedMonthlyCost;
  const budgetPct = Math.round((currentTotalMonthly / targetBudget) * 100);
  const isBudgetExceeded = currentTotalMonthly > targetBudget;
  const budgetDiff = Math.abs(currentTotalMonthly - targetBudget);

  return (
    <div id="panel-analysis" role="tabpanel" aria-labelledby="tab-analysis" className="ww-page-shell w-full min-w-0 max-w-full px-2.5 sm:px-6 lg:px-10 xl:px-12 py-2.5 sm:py-4 flex flex-col gap-2.5 sm:gap-4">
      <div className="flex flex-col gap-2.5 sm:gap-4 print-hide min-w-0 w-full max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="ww-analysis-page-title">Energy Analysis</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            id="toggle-tech-details-btn"
            type="button"
            aria-pressed={showTechnicalDetails}
            onClick={() => setShowTechnicalDetails((prev) => !prev)}
            className={`btn-vercel-secondary text-xs px-3 py-2 inline-flex items-center justify-center gap-1.5 font-semibold whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px] ${
              showTechnicalDetails ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" : ""
            }`}
            title="Show or hide technical Watts (W) and kilowatt-hour (kWh) numbers"
          >
            <SlidersIcon size={13} className="shrink-0" />
            <span>{showTechnicalDetails ? "Hide W & kWh" : "Show W & kWh"}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowPrintReport(true);
            }}
            className="btn-vercel-secondary text-xs sm:text-sm px-3.5 py-2 inline-flex items-center justify-center gap-1.5 font-semibold whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[38px]"
            title="Preview executive energy summary report for printing or PDF"
            aria-label="Preview Executive Report"
          >
            <FileTextIcon size={14} className="shrink-0" />
            <span>Print Report<span className="sr-only"> Preview Executive Report</span></span>
          </button>
        </div>
      </div>

      {appliances.length === 0 && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start sm:items-center gap-2.5 animate-fade-in">
          <LightbulbIcon size={17} className="text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
          <div className="text-xs sm:text-sm">
            <strong className="text-[var(--text-heading)] block">No saved appliances yet</strong>
            <span className="text-[var(--text-muted)]">
              Showing live plug estimates. Visit the <strong>My Appliances</strong> tab to add an appliance and see individual costs.
            </span>
          </div>
        </div>
      )}

      {/* ====================================================================
          Simplified Everyday Selector Bar (Whole Home vs One Appliance)
          ==================================================================== */}
      <section
        className={`analysis-toolbar flex flex-col gap-2 transition-all min-w-0 w-full max-w-full ${
          isApplianceMenuOpen || isComboFilterOpen ? "relative z-30" : "relative z-10"
        }`}
        aria-label="Select appliance to analyze"
      >
        <div className="ww-analysis-toolbar-row">
          <div className="relative w-full sm:w-auto min-w-0" ref={applianceMenuRef}>
            <div className="horizon-switcher horizon-tabs-container w-full sm:w-auto flex-wrap" role="group" aria-label="Appliance selector">
              {appliances.length >= 2 && (
                <button
                  type="button"
                  aria-pressed={isCombined}
                  onClick={() => {
                    hasUserPickedSelectionRef.current = true;
                    setSelectedId("combined");
                    setIsApplianceMenuOpen(false);
                    setIsComboFilterOpen(false);
                  }}
                  className={`horizon-tab ${isCombined ? "active" : ""} inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold`}
                >
                  <ZapIcon size={14} className="text-amber-500 shrink-0" />
                  <span>
                    Whole Home ({effectiveComboAppliances.length})
                    <span className="sr-only"> Combined</span>
                  </span>
                </button>
              )}

              {/* Scalable Single Appliance Dropdown Trigger */}
              {appliances.length > 0 && (
                <button
                  ref={applianceTriggerRef}
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isApplianceMenuOpen}
                  onClick={() => {
                    setIsApplianceMenuOpen(!isApplianceMenuOpen);
                    setIsComboFilterOpen(false);
                  }}
                  className={`horizon-tab ${!isCombined && selectedId !== "live" && selectedAppliance ? "active" : ""} inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold`}
                >
                  {selectedAppliance ? (
                    <>
                      {getApplianceIcon(selectedAppliance.name, 14, "", selectedAppliance.category)}
                      <span className="truncate max-w-[130px] sm:max-w-[220px]">{selectedAppliance.name}</span>
                      {showTechnicalDetails && (
                        <span className="horizon-tab-watts text-xs sm:text-sm font-mono font-bold hidden xs:inline">
                          ({formatWatts(selectedAppliance.signatureWatts)})
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <SlidersIcon size={14} className="shrink-0" />
                      <span className="sm:hidden">One Appliance</span>
                      <span className="hidden sm:inline">Pick One Appliance</span>
                    </>
                  )}
                  <ChevronDownIcon
                    size={13}
                    className={`transition-transform duration-200 shrink-0 ${isApplianceMenuOpen ? "rotate-180" : "opacity-80"}`}
                  />
                </button>
              )}

              {(appliances.length === 0 || showTechnicalDetails || isLivePlugSelected) && (
                <button
                  type="button"
                  aria-pressed={isLivePlugSelected}
                  onClick={() => {
                    handleSelectAppliance("live");
                    setIsApplianceMenuOpen(false);
                    setIsComboFilterOpen(false);
                  }}
                  className={`horizon-tab flex items-center gap-1.5 text-xs sm:text-sm font-semibold ${isLivePlugSelected ? "active" : ""}`}
                  title={isPlugOffline ? "Smart plug is currently offline or unplugged" : "Stream live power readings from smart plug"}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      !isPlugOffline
                        ? "bg-emerald-500 animate-pulse"
                        : isLivePlugSelected
                        ? "bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]"
                        : "bg-amber-500"
                    }`}
                  />
                  <span>
                    <span className="sm:hidden">Live Plug</span>
                    <span className="hidden sm:inline">
                      Live Smart Plug{showTechnicalDetails ? ` (${formatWatts(Math.max(0, averagePower - baselineWatts))})` : ""}
                    </span>
                  </span>
                  {isPlugOffline && (
                    <span className="horizon-tab-offline-badge text-xs font-semibold">
                      Offline
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Searchable Appliance Popover Dropdown Menu */}
            {isApplianceMenuOpen && appliances.length > 0 && (
              <AppliancePickerPopover
                isOpen
                onClose={() => setIsApplianceMenuOpen(false)}
                appliances={sortedAppliances}
                selectedIds={selectedId && selectedId !== "combined" && selectedId !== "live" ? [selectedId] : []}
                onToggleOrSelect={(id) => handleSelectAppliance(id)}
                title="Pick One Appliance"
                trailingLabel="Monthly Est."
                mode="single"
                align="left"
                triggerRef={applianceTriggerRef}
                ariaLabel="Select saved appliance"
              />
            )}
          </div>

          {/* Inline Choose Specific Appliances Filter */}
          {isCombined && (
            <div className="relative shrink-0" ref={comboFilterRef}>
              <button
                ref={comboTriggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isComboFilterOpen}
                onClick={() => {
                  setIsComboFilterOpen(!isComboFilterOpen);
                  setIsApplianceMenuOpen(false);
                }}
                className="btn-vercel-secondary ww-analysis-customize-btn"
              >
                <SlidersIcon size={13} className="text-emerald-700 dark:text-emerald-400" />
                <span>Choose ({selectedComboIds.length}/{appliances.length})</span>
                <ChevronDownIcon
                  size={12}
                  className={`transition-transform duration-200 ${isComboFilterOpen ? "rotate-180" : ""}`}
                />
              </button>

              {isComboFilterOpen && (
                <AppliancePickerPopover
                  isOpen
                  onClose={() => setIsComboFilterOpen(false)}
                  appliances={appliances}
                  selectedIds={selectedComboIds}
                  onToggleOrSelect={(id) => {
                    const isChecked = selectedComboIds.includes(id);
                    if (isChecked && selectedComboIds.length <= 1) return;
                    setSelectedComboIds((prev) =>
                      isChecked ? prev.filter((item) => item !== id) : [...prev, id]
                    );
                  }}
                  title="Active Devices"
                  mode="multi"
                  align="right"
                  triggerRef={comboTriggerRef}
                  minMultiSelected={1}
                  ariaLabel="Customize combined appliances"
                  headerAction={
                    selectedComboIds.length < appliances.length
                      ? {
                          label: "Select All",
                          onClick: () => setSelectedComboIds(appliances.map((a) => a.id))
                        }
                      : {
                          label: "Clear (Keep 1)",
                          onClick: () => setSelectedComboIds(appliances.length > 0 ? [appliances[0].id] : [])
                        }
                  }
                />
              )}
            </div>
          )}
        </div>
      </section>

      {/* Mobile-Only Instant KPI Summary Strip */}
      <div className="sm:hidden grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-center shadow-sm" aria-label="Mobile energy summary glance">
        <div className="p-1 min-w-0">
          <span className="text-xs text-[var(--text-muted)] block font-semibold">Projected</span>
          <strong className="text-xs font-sans tabular-nums font-bold text-[var(--text-heading)] block mt-0.5 truncate">{formatPhp(projectedMonthlyCost)}</strong>
          <span className="text-[11px] text-[var(--text-muted)] block">/ month</span>
        </div>
        <div className="p-1 min-w-0 border-x border-[var(--border)]">
          <span className="text-xs text-emerald-700 dark:text-emerald-300 block font-semibold">You Save</span>
          <strong className="text-xs font-sans tabular-nums font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5 truncate">
            <span style={{ marginRight: "1px" }}>+</span>
            <span>{formatPhp(savedMonthlyCost)}</span>
          </strong>
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 block">/ month</span>
        </div>
        <div className="p-1 min-w-0">
          <span className="text-xs text-[var(--text-muted)] block font-semibold">Budget</span>
          <strong className={`text-xs font-sans tabular-nums font-bold block mt-0.5 truncate ${isBudgetExceeded ? "text-red-500" : budgetPct > 80 ? "text-amber-500" : "text-emerald-500"}`}>
            {budgetPct}%
          </strong>
          <span className="text-xs text-[var(--text-muted)] block truncate">{isBudgetExceeded ? "Over Budget" : "On Track"}</span>
        </div>
      </div>

      {/* Mobile Section Switcher (Savings First, compact labels for 320px–375px fit) */}
      <nav className="mobile-analysis-tabs md:hidden" aria-label="Energy analysis sections">
        <button
          type="button"
          onClick={() => setMobileSection("simulator")}
          aria-current={mobileSection === "simulator" ? "page" : undefined}
          aria-label="How to save"
          className={`mobile-analysis-tab ${mobileSection === "simulator" ? "is-active active" : ""}`}
        >
          <span>Save</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileSection("forecast")}
          aria-current={mobileSection === "forecast" ? "page" : undefined}
          aria-label="Bill and budget"
          className={`mobile-analysis-tab ${mobileSection === "forecast" ? "is-active active" : ""}`}
        >
          <span>Bill</span>
        </button>
        {applianceBreakdown.length > 0 && (
          <button
            type="button"
            onClick={() => setMobileSection("breakdown")}
            aria-current={mobileSection === "breakdown" ? "page" : undefined}
            aria-label="Breakdown and tips"
            className={`mobile-analysis-tab ${mobileSection === "breakdown" ? "is-active active" : ""}`}
          >
            <span>Breakdown</span>
          </button>
        )}
      </nav>

      <div className="ww-workspace-sheet">
      {/* ====================================================================
          SURFACE 1: Solid Split-Ledger Sheet Band (Forecast & Savings Simulator)
          ==================================================================== */}
      <section
        className={`ww-sheet-band ${mobileSection === "breakdown" && applianceBreakdown.length > 0 ? "hidden md:block" : "block"}`}
        aria-label="Electric bill forecast and savings simulator"
      >
        <div className="analysis-split-grid">
          {/* Left Pane: Electric Bill Forecast & Integrated Monthly Budget */}
          <div className={`${mobileSection === "forecast" || (mobileSection === "breakdown" && applianceBreakdown.length === 0) ? "block" : "hidden md:block"} analysis-split-left flex flex-col justify-between`}>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="ww-section-heading text-base font-bold tracking-tight text-[var(--text-heading)]">
                  {isCombined ? "Estimated Monthly Home Bill" : "Electric Bill Forecast"}
                  {isCombined && <span className="sr-only"> Electric Bill Forecast</span>}
                </h2>
                {showTechnicalDetails && (
                  <span className={`text-xs font-mono px-2.5 py-0.5 rounded-full border font-semibold shrink-0 ${loadSeverity.badgeClass}`}>
                    {netWatts.toFixed(1)} W
                  </span>
                )}
              </div>

              {isLivePlugSelected && isPlugOffline && (
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 mb-3">
                  <AlertTriangleIcon size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>Smart plug is offline or unplugged (0.0 W). Plug it in to see live readings.</span>
                </div>
              )}

              {/* Hero Monthly Bill directly on Open Canvas + Quiet Daily/Weekly/Yearly Reference */}
              <div className="py-1 mb-3 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-3xl sm:text-4xl font-sans font-extrabold tabular-nums tracking-tight text-[var(--text-heading)]">
                    {formatPhp(projectedMonthlyCost)}
                  </div>
                  <span className="text-xs font-sans text-[var(--text-muted)] tabular-nums">
                    {showTechnicalDetails
                      ? `${formatKwh(projectedMonthlyKwh, 1)} / 30 days`
                      : isCombined
                      ? "Est. per month (30 days)"
                      : `At ${formatDailyRuntime(hours)} / day`}
                  </span>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                  <span>Day: <strong className="font-mono tabular-nums text-[var(--text-heading)]">{formatPhp(dailyCost)}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Week: <strong className="font-mono tabular-nums text-[var(--text-heading)]">{formatPhp(weeklyCost)}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>Year: <strong className="font-mono tabular-nums text-[var(--text-heading)]">{formatPhp(annualCost)}</strong></span>
                </div>
              </div>

              {/* Daily Usage Slider (Minutes or Hours) */}
              {!isCombined && (
                <div className="py-2 border-t border-[var(--border)]">
                  <div className="flex justify-between items-center gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <label htmlFor="daily-hours-slider" className="text-xs text-[var(--text-muted)] font-semibold">
                        Daily Usage
                      </label>
                      <div className="inline-flex gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-0.5">
                        {(["min", "hr"] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => {
                              if (unit === usageUnit) return;
                              setUsageUnit(unit);
                              if (unit === "min" && hours >= 1) {
                                handleHoursSliderChange(0.5);
                              } else if (unit === "hr" && hours < 0.5) {
                                handleHoursSliderChange(1);
                              }
                            }}
                            className={`unit-toggle-btn px-2.5 py-1 min-h-[44px] lg:min-h-[32px] rounded text-xs font-semibold transition-colors ${
                              usageUnit === unit
                                ? "bg-emerald-600 text-white"
                                : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                            }`}
                          >
                            {unit}
                          </button>
                        ))}
                      </div>
                    </div>
                    <span className="text-xs sm:text-sm font-mono tabular-nums font-bold text-[var(--text-heading)]">
                      {formatDailyRuntime(hours)} / day
                    </span>
                  </div>
                  {usageUnit === "min" ? (
                    <>
                      <input
                        id="daily-hours-slider"
                        type="range"
                        min="1"
                        max="60"
                        step="1"
                        value={Math.min(60, Math.max(1, Math.round(hours * 60)))}
                        onChange={(e) => handleHoursSliderChange((parseFloat(e.target.value) || 5) / 60)}
                        className="analysis-slider w-full cursor-pointer h-1.5"
                        style={{
                          "--slider-pct": `${Math.min(100, Math.max(0, ((Math.min(60, Math.max(1, Math.round(hours * 60))) - 1) / 59) * 100))}%`
                        } as React.CSSProperties}
                        aria-label="Assumed Daily Operating Minutes"
                      />
                      <div className="flex justify-between items-center text-xs font-mono text-[var(--text-muted)] mt-0.5">
                        <span>1m</span>
                        <span>30m</span>
                        <span>60m</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <input
                        id="daily-hours-slider"
                        type="range"
                        min="0.5"
                        max="24"
                        step="0.5"
                        value={Math.min(24, Math.max(0.5, hours))}
                        onChange={(e) => handleHoursSliderChange(parseFloat(e.target.value) || 1)}
                        className="analysis-slider w-full cursor-pointer h-1.5"
                        style={{
                          "--slider-pct": `${Math.min(100, Math.max(0, ((Math.min(24, Math.max(0.5, hours)) - 0.5) / (24 - 0.5)) * 100))}%`
                        } as React.CSSProperties}
                        aria-label="Assumed Daily Operating Hours"
                      />
                      <div className="flex justify-between items-center text-xs font-mono text-[var(--text-muted)] mt-0.5">
                        <span>0.5h</span>
                        <span>12h</span>
                        <span>24h</span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Compact Tariff Rate Row */}
              <div
                id="tariff-rate-container"
                className={`pt-2.5 mt-1 border-t transition-all duration-300 ${
                  isTariffFocused
                    ? "p-2.5 rounded-xl border border-emerald-500 bg-emerald-500/10"
                    : "border-[var(--border)]"
                }`}
              >
                {isTariffFocused && (
                  <div className="mb-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2 font-medium">
                    <span>
                      <strong>Step 1:</strong> Enter your electricity rate per kWh, then click <strong>Save Rate</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsTariffFocused(false);
                        onClearFocusTarget?.();
                      }}
                      className="text-emerald-700 dark:text-emerald-300 hover:opacity-80 p-0.5"
                      aria-label="Dismiss guide"
                    >
                      <XIcon size={13} />
                    </button>
                  </div>
                )}

                {!isTariffFocused && !isMobileRateEditorOpen && (
                  <div className="flex items-center justify-between gap-2 py-0.5 text-xs">
                    <span className="text-[var(--text-muted)] font-sans tabular-nums">
                      Electric Rate:{" "}
                      <strong className="font-sans tabular-nums text-[var(--text-heading)]">
                        ₱{rate.toFixed(2)}/kWh
                      </strong>{" "}
                      <span className="text-[11px] text-[var(--text-muted)]">
                        ({tariffSource === "soleco-auto" ? `SOLECO Auto · ${solecoPeriodLabel}` : "Custom"})
                      </span>
                      <span className="sr-only">Tariff Rate</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsMobileRateEditorOpen(true)}
                      className="inline-flex items-center min-h-[44px] sm:min-h-[32px] px-2 text-xs text-emerald-700 dark:text-emerald-300 font-semibold hover:underline shrink-0"
                    >
                      Change Rate
                    </button>
                  </div>
                )}

                <div className={`${!isTariffFocused && !isMobileRateEditorOpen ? "hidden" : "block"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center justify-between w-full sm:w-auto gap-2">
                      <label htmlFor="tariff-rate-input" className="text-xs font-semibold text-[var(--text-muted)] inline-flex items-center gap-1.5 flex-wrap">
                        <span>Electric Rate (₱/kWh)</span>
                        {tariffSource === "soleco-auto" ? (
                          <span className="text-[11px] font-sans tabular-nums font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                            SOLECO Auto · {solecoPeriodLabel}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRateInput(formatExactTariffInput(solecoRate));
                              onRateChange(solecoRate, "soleco-auto");
                              setIsTariffFocused(false);
                              setIsMobileRateEditorOpen(false);
                            }}
                            className="text-[11px] font-sans font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            Use SOLECO Auto
                          </button>
                        )}
                        <span className="sr-only">Tariff Rate</span>
                      </label>
                      {!isTariffFocused && isMobileRateEditorOpen && (
                        <button
                          type="button"
                          onClick={() => setIsMobileRateEditorOpen(false)}
                          className="btn-vercel-ghost ww-touch-btn text-xs px-2.5 py-1 rounded"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex items-center">
                        <span className="absolute left-2.5 text-xs font-sans tabular-nums font-semibold text-[var(--text-muted)] select-none">₱</span>
                        <input
                          id="tariff-rate-input"
                          type="text"
                          inputMode="decimal"
                          placeholder={formatExactTariffInput(solecoRate)}
                          className="form-input text-base sm:text-xs font-sans tabular-nums w-28 pl-6 pr-2 py-0.5 min-h-[44px] sm:min-h-[36px] rounded-md"
                          value={rateInput}
                          onChange={handleRateInputChange}
                          onBlur={handleRateInputBlur}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSaveRate();
                              setIsMobileRateEditorOpen(false);
                            }
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleSaveRate();
                          setIsMobileRateEditorOpen(false);
                        }}
                        className="btn-vercel-primary ww-touch-btn text-xs px-3.5 min-h-[36px] shrink-0 font-semibold"
                      >
                        Save Rate →
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Integrated Monthly Budget Pacing Ribbon & Inline Goal Editor */}
            <div className="ww-budget-ribbon mt-2.5 pt-2.5 border-t border-[var(--border)]" aria-label="Monthly electricity budget progress">
              <div className="ww-budget-ribbon-head flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0 text-xs">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${isBudgetExceeded ? "bg-red-500 animate-pulse" : budgetPct > 80 ? "bg-amber-500" : "bg-emerald-500"}`} />
                  <span className="font-semibold text-[var(--text-heading)]">Monthly Budget:</span>
                  <span className="font-mono tabular-nums text-[var(--text-muted)]">₱{targetBudget.toLocaleString("en-PH")}</span>
                  <span
                    className={`ww-budget-headroom-badge font-mono tabular-nums ${
                      isBudgetExceeded ? "is-over" : budgetPct > 80 ? "is-warn" : "is-safe"
                    }`}
                  >
                    {budgetPct}% · ₱{budgetDiff.toFixed(0)} {isBudgetExceeded ? "Over" : "Under"}
                  </span>
                </div>

                {!isEditingBudget && (
                  <button
                    type="button"
                    onClick={() => setIsEditingBudget(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline min-h-[44px] sm:min-h-[28px]"
                    title="Change monthly electricity budget"
                  >
                    <SlidersIcon size={11} />
                    <span>Set Budget</span>
                  </button>
                )}
              </div>

              <div className="ww-budget-ribbon-track" aria-hidden="true">
                <div
                  className={`ww-budget-ribbon-fill ${
                    isBudgetExceeded ? "is-over" : budgetPct > 80 ? "is-warn" : "is-safe"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(3, budgetPct))}%` }}
                />
                <div className="ww-budget-ribbon-threshold" style={{ left: "80%" }} />
              </div>

              {isBudgetExceeded && topCostAppliance && !isEditingBudget && (
                <p className="text-[11.5px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5 mt-2 font-sans leading-snug">
                  To fit your ₱{targetBudget.toLocaleString("en-PH")} budget, cut about{" "}
                  <strong className="tabular-nums">{formatPhp(budgetDiff)}/month</strong> — start with{" "}
                  <strong>{topCostAppliance.name}</strong>.
                </p>
              )}

              {isEditingBudget && (
                <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-[var(--surface-sunken)] border border-emerald-500/40 animate-fade-in">
                  <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 pl-1">₱</span>
                  <input
                    type="number"
                    min="100"
                    max="50000"
                    step="100"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleBudgetSubmit();
                      if (e.key === "Escape") {
                        setBudgetInput(String(monthlyBudget));
                        setIsEditingBudget(false);
                      }
                    }}
                    aria-label="Monthly electricity budget in Pesos"
                    className="w-24 px-2 py-1 min-h-[44px] sm:min-h-[32px] rounded bg-[var(--surface)] border border-[var(--border)] text-base sm:text-xs font-mono font-bold text-[var(--text-heading)] focus-visible:ring-2"
                    placeholder="1500"
                    autoFocus
                  />
                  <button type="button" onClick={handleBudgetSubmit} className="btn-vercel-primary ww-touch-btn text-xs px-3 min-h-[32px] rounded font-bold">
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetInput(String(monthlyBudget));
                      setIsEditingBudget(false);
                    }}
                    className="btn-vercel-ghost ww-touch-btn text-xs min-h-[32px] px-2.5 py-1 rounded"
                  >
                    Cancel
                  </button>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[var(--border)] w-full">
                    {[500, 1000, 1500, 3000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setBudgetInput(String(preset));
                          if (onBudgetChange) onBudgetChange(preset);
                          setIsEditingBudget(false);
                        }}
                        className="btn-vercel-secondary ww-touch-btn px-2.5 min-h-[34px] rounded text-xs font-mono font-bold"
                      >
                        ₱{preset.toLocaleString("en-PH")}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Lower Your Bill · Savings Simulator */}
          <div
            id="savings-simulator-card"
            className={`${mobileSection === "simulator" ? "block" : "hidden md:block"} analysis-split-right flex flex-col justify-between transition-all duration-300 ${
              isSimulatorFocused
                ? "rounded-xl p-2.5 border border-emerald-500 ring-2 ring-emerald-500/30 bg-emerald-500/10"
                : ""
            }`}
          >
            <div>
              {isSimulatorFocused && (
                <div className="mb-2.5 p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2 font-medium">
                  <span>
                    <strong>Step 4:</strong> Pick a quick button or drag the slider to see how using less lowers your bill.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSimulatorFocused(false);
                      onClearFocusTarget?.();
                    }}
                    className="text-emerald-600 dark:text-emerald-300 hover:opacity-80 p-0.5"
                    aria-label="Dismiss guide"
                  >
                    <XIcon size={13} />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold text-sm sm:text-base">
                  <TrendingDownIcon size={16} />
                  <span>Lower Your Bill</span>
                </div>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                  Savings Simulator
                </span>
              </div>

              {isCombined && sortedComboByCost.length >= 2 && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <label htmlFor="sim-target-appliance-select" className="text-[var(--text-muted)] font-medium">
                    What if you use
                  </label>
                  <select
                    id="sim-target-appliance-select"
                    aria-label="Choose appliance to reduce hours"
                    value={simTargetAppliance ? simTargetAppliance.id : "all"}
                    onChange={(e) => setSimTargetId(e.target.value)}
                    className="form-input text-xs font-semibold min-h-[36px] py-1 px-2 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] max-w-full"
                  >
                    {sortedComboByCost.map((app) => (
                      <option key={app.id} value={app.id}>
                        {app.name} ({formatDailyRuntime(getEffectiveDailyHours(app))}/day)
                      </option>
                    ))}
                    <option value="all">All appliances at once</option>
                  </select>
                  <span className="text-[var(--text-muted)] font-medium">less each day?</span>
                </div>
              )}

              {/* Turn Off Earlier Slider + 1-Tap Quick-Save Presets */}
              <div className="pb-3 border-b border-[var(--border)]">
                <div className="flex flex-wrap items-center justify-between text-xs mb-1.5 gap-1">
                  <label htmlFor="savings-cut-slider" className="text-[var(--text-muted)] font-semibold">
                    {isCombined && !simTargetAppliance ? "Cut daily use by" : "Use less per day"}
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[var(--text-heading)] font-sans tabular-nums font-bold text-xs sm:text-sm">
                      {formatDailyRuntime(effectiveCut)} less
                    </span>
                    {(!isCombined || Boolean(simTargetAppliance)) && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full font-sans tabular-nums">
                        New: {formatDailyRuntime(newDailyHours)}/day
                      </span>
                    )}
                  </div>
                </div>

                {/* 1-Tap Quick Cut Chips for effortless mobile & everyday use */}
                <div className="flex flex-wrap items-center gap-1.5 mb-2.5" role="group" aria-label="Quick daily reduction presets">
                  {[
                    { label: "30 min less", hoursVal: 0.5 },
                    { label: "1 hr less", hoursVal: 1 },
                    { label: "2 hrs less", hoursVal: 2 },
                    { label: "4 hrs less", hoursVal: 4 }
                  ].map((preset) => {
                    const maxAllowed = Math.max(MIN_DAILY_RUNTIME_HOURS, targetBaselineHours);
                    if (preset.hoursVal > maxAllowed + 0.01) return null;
                    const isActive = Math.abs(effectiveCut - preset.hoursVal) < 0.05;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setReductionHours(preset.hoursVal)}
                        className={`ww-quick-cut-chip ${isActive ? "is-active" : ""}`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                {(() => {
                  const useMinuteCut = targetBaselineHours < 1;
                  const maxCut = Math.max(MIN_DAILY_RUNTIME_HOURS, targetBaselineHours);
                  const minCut = useMinuteCut ? MIN_DAILY_RUNTIME_HOURS : Math.min(0.5, maxCut);
                  const stepCut = useMinuteCut ? MIN_DAILY_RUNTIME_HOURS : 0.5;
                  const pct =
                    maxCut <= minCut
                      ? 100
                      : Math.min(100, Math.max(0, ((effectiveCut - minCut) / (maxCut - minCut)) * 100));
                  return (
                    <>
                      <input
                        id="savings-cut-slider"
                        type="range"
                        min={minCut}
                        max={maxCut}
                        step={stepCut}
                        value={effectiveCut}
                        onChange={(e) => setReductionHours(parseFloat(e.target.value) || minCut)}
                        className="analysis-slider w-full cursor-pointer h-1.5"
                        style={{ "--slider-pct": `${pct}%` } as React.CSSProperties}
                        aria-label="Duration to reduce daily usage"
                      />
                      <div className="flex justify-between items-center text-xs font-sans tabular-nums text-[var(--text-muted)] mt-0.5">
                        <span>{formatDailyRuntime(minCut)}</span>
                        <span>{formatDailyRuntime((maxCut + minCut) / 2)}</span>
                        <span>{formatDailyRuntime(maxCut)}</span>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Single Focal Savings Payoff Highlight */}
              <div className="mt-3 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                  <span>Current: <span className="font-sans tabular-nums line-through">{formatPhp(projectedMonthlyCost)}</span></span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold" aria-hidden="true">→</span>
                  <span>New Bill: <strong className="font-sans tabular-nums text-[var(--text-heading)]">{formatPhp(newMonthlyCost)}/mo</strong></span>
                </div>
                <div className="flex items-end justify-between gap-2 pt-1.5 border-t border-emerald-500/20">
                  <div>
                    <span className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold block">
                      You Save Every Month
                    </span>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-xl sm:text-2xl font-sans tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                        +{formatPhp(savedMonthlyCost)}
                      </span>
                      <span className="text-xs font-sans tabular-nums text-emerald-700 dark:text-emerald-300 font-semibold">
                        (+{formatPhp(savedMonthlyCost * 12)}/yr)
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-sans tabular-nums">
                    {showTechnicalDetails ? (
                      <>
                        <span className="text-xs text-[var(--text-muted)] font-medium block">Energy Saved</span>
                        <strong className="text-sm font-bold text-[var(--text-heading)]">{formatKwh(savedMonthlyKwh, 1)}</strong>
                      </>
                    ) : isBudgetExceeded && newMonthlyCost <= targetBudget ? (
                      <>
                        <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold block">Goal</span>
                        <strong className="text-sm font-bold text-emerald-700 dark:text-emerald-300">Fits Budget!</strong>
                      </>
                    ) : (
                      <>
                        <span className="text-xs text-[var(--text-muted)] font-medium block">Bill Drop</span>
                        <strong className="text-sm font-bold text-[var(--text-heading)]">
                          {projectedMonthlyCost > 0 ? Math.round((savedMonthlyCost / projectedMonthlyCost) * 100) : 0}% lower
                        </strong>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile-only #1 Actionable Tip Preview inside Savings tab (Desktop shows full tips right below in Surface 2) */}
            {activeTips.length > 0 && (
              <div className="md:hidden mt-3 p-2.5 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-heading)]">
                    <LightbulbIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{activeTips[0].title}</span>
                  </span>
                  <span className="text-xs font-sans tabular-nums font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    {activeTips[0].impactBadge}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {activeTips[0].actionableStep}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ====================================================================
          SURFACE 2: Cost Breakdown & Practical Saving Tips (Full-Width Hairline Split)
          ==================================================================== */}
      {applianceBreakdown.length > 0 && (
        <section
          className={`ww-sheet-band ww-sheet-band--breakdown perf-contain-section ${mobileSection === "breakdown" ? "block" : "hidden md:block"}`}
          aria-label="Appliance cost breakdown and energy saving recommendations"
        >
          <div className={activeTips.length > 0 ? "analysis-split-grid analysis-split-grid--breakdown" : ""}>
            {/* Left: Clean Ranked Cost Breakdown List (No Box-Inside-Box Cards) */}
            <div className={activeTips.length > 0 ? "analysis-split-left flex flex-col" : "flex flex-col"}>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)] mb-1">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-heading)]">
                    Cost Breakdown by Appliance
                  </h2>
                  <span className={`text-sm font-mono tabular-nums font-bold ${totalSeverity.textClass}`}>
                    Total: {formatPhp(totalAppliancesMonthlyCost)}/mo
                  </span>
                </div>

                <CostShareDonutCard
                  applianceBreakdown={applianceBreakdown}
                  totalAppliancesMonthlyCost={totalAppliancesMonthlyCost}
                  shareChartMode={shareChartMode}
                  onShareChartModeChange={setShareChartMode}
                  onSelectAppliance={handleSelectAppliance}
                />

                <div className={isBreakdownExpanded && hasCollapsibleBreakdown ? "analysis-breakdown-scroll pr-1" : ""}>
                  {visibleBreakdownItems.map((item) => {
                    const sharePct =
                      totalAppliancesMonthlyCost > 0
                        ? (item.monthlyCost / totalAppliancesMonthlyCost) * 100
                        : 0;
                    const isSelected = selectedId === item.id;
                    const itemSeverity = getMonthlyCostSeverity(item.monthlyCost);
                    return (
                      <div
                        key={item.id}
                        className={`analysis-breakdown-row flex items-center gap-2 ${isSelected ? "is-selected" : ""}`}
                      >
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={`Select ${item.name}, ${formatPhp(item.monthlyCost)} per month (${sharePct.toFixed(0)}% of bill)`}
                          onClick={() => handleSelectAppliance(item.id)}
                          className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2.5 mb-1.5">
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <span className="mt-0.5 shrink-0">
                                {getApplianceIcon(item.name, 15, itemSeverity.textClass, item.category)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <strong className="text-xs sm:text-sm font-semibold text-[var(--text-heading)] block leading-snug break-words">
                                  {item.name}
                                </strong>
                                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mt-0.5">
                                  <span className="text-xs font-sans tabular-nums text-[var(--text-muted)]">
                                    {showTechnicalDetails ? `${formatWatts(item.signatureWatts)} · ` : ""}
                                    Used {formatDailyRuntime(item.appHours)}/day · {Math.round(sharePct)}% of bill
                                    {item.room ? ` · ${item.room}` : ""}
                                  </span>
                                  <strong className={`sm:hidden text-xs font-sans tabular-nums font-bold ${itemSeverity.textClass}`}>
                                    {formatPhp(item.monthlyCost)}/mo
                                  </strong>
                                </div>
                              </div>
                            </div>
                            <strong className={`hidden sm:inline text-xs sm:text-sm font-sans tabular-nums font-bold shrink-0 ${itemSeverity.textClass}`}>
                              {formatPhp(item.monthlyCost)}/mo
                            </strong>
                          </div>
                          <div className="progress-track h-1.5 rounded-full overflow-hidden bg-[var(--surface-sunken)]">
                            <div
                              className="progress-fill h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.max(4, sharePct)}%`,
                                backgroundColor: itemSeverity.color
                              }}
                            />
                          </div>
                        </button>
                        {onEditAppliance && (
                          <button
                            type="button"
                            onClick={() => setEditingAppliance(item)}
                            className="ww-touch-btn inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-2 rounded-md text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors shrink-0"
                            title={`Edit ${item.name}`}
                            aria-label={`Edit ${item.name}`}
                          >
                            <EditIcon size={14} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {hasCollapsibleBreakdown && (
                <button
                  type="button"
                  onClick={() => setIsBreakdownExpanded((prev) => !prev)}
                  className="ww-touch-btn w-full mt-2 pt-2 border-t border-[var(--border)] text-xs text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors"
                >
                  <span>
                    {isBreakdownExpanded
                      ? "Showing all saved appliances"
                      : `+ ${remainingBreakdownCount} more (${formatPhp(remainingBreakdownCost)}/mo)`}
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline">
                    {isBreakdownExpanded ? "Show Less ↑" : `View All (${applianceBreakdown.length}) ↓`}
                  </span>
                </button>
              )}
            </div>

            {/* Right: Everyday 3-Part Saving Cards + 1-Tap Preview */}
            {activeTips.length > 0 && (
              <div className="analysis-split-right flex flex-col justify-between" aria-label="Smart energy-saving tips">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)] mb-2.5">
                    <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-heading)]">
                      {isCombined ? (
                        <>
                          Easiest Ways to Save
                          <span className="sr-only"> Smart Combo Energy-Saving Tips</span>
                        </>
                      ) : isLivePlugSelected ? (
                        comboSummary.tips.length > 0 ? (
                          "Easiest Ways to Save"
                        ) : (
                          `Ways to Save on ${appliances[0]?.name || "Your Smart Plug"}`
                        )
                      ) : (
                        `Ways to Save on ${selectedAppliance?.name || "This Device"}`
                      )}
                    </h2>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold shrink-0">
                      {activeTips.length} {activeTips.length === 1 ? "Tip" : "Tips"}
                    </span>
                  </div>

                  <div className="space-y-2.5 min-w-0">
                    {(isTipsExpanded ? activeTips : activeTips.slice(0, 3)).map((tip) => (
                      <div key={tip.id} className="analysis-tip-item space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-sunken)] text-[var(--text-muted)] border border-[var(--border)] truncate max-w-[200px]">
                            {tip.involvedAppliances.slice(0, 2).join(" + ") || tip.categoryBadge}
                          </span>
                          <span className="text-xs font-sans tabular-nums font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                            {tip.impactBadge}
                          </span>
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] leading-snug min-w-0 break-words">
                          {tip.title}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] leading-relaxed break-words">
                          {tip.actionableStep}
                        </p>
                        {typeof tip.suggestedCutHours === "number" && tip.suggestedCutHours > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isCombined) {
                                setSimTargetId(tip.targetApplianceId || "all");
                              } else if (tip.targetApplianceId) {
                                handleSelectAppliance(tip.targetApplianceId);
                              }
                              setReductionHours(tip.suggestedCutHours!);
                              setMobileSection("simulator");
                              const el = document.getElementById("savings-simulator-card");
                              if (el) {
                                el.scrollIntoView({ behavior: "smooth", block: "center" });
                              }
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline pt-0.5 min-h-[32px]"
                          >
                            <span>Preview savings →</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {activeTips.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setIsTipsExpanded((prev) => !prev)}
                    className="ww-touch-btn w-full mt-2.5 pt-2 border-t border-[var(--border)] text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-between hover:underline min-h-[44px] sm:min-h-[34px]"
                  >
                    <span>
                      {isTipsExpanded ? "Show Top 3 Tips Only ↑" : `Show ${activeTips.length - 3} More Helpful Tips ↓`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ====================================================================
          SURFACE 3: REAL USAGE-BASED ANALYTICS (7-DAY & 30-DAY MEASURED ROLLUP)
          ==================================================================== */}
      {(sessionSummary.totalSessions30d > 0 || cycleComparison.currentSessions > 0 || cycleComparison.previousSessions > 0) && (() => {
        const maxDailyKwh = Math.max(0.001, ...sessionSummary.dailyBuckets7d.map((b) => b.kwh));
        const buckets = sessionSummary.dailyBuckets7d;
        const defaultActiveBucket =
          [...buckets].reverse().find((b) => b.kwh > 0 || b.sessionCount > 0) ??
          buckets[buckets.length - 1] ??
          null;
        const activeBucket =
          (selectedBarDateKey ? buckets.find((b) => b.dateKey === selectedBarDateKey) : undefined) ??
          defaultActiveBucket;
        const collapsedMeasuredLimit = isDesktopViewport ? 4 : 2;
        const totalMeasuredRollups = sessionSummary.applianceRollups.length;
        const hasCollapsibleMeasured = totalMeasuredRollups > collapsedMeasuredLimit;
        const visibleMeasuredRollups = isMeasuredExpanded
          ? sessionSummary.applianceRollups
          : sessionSummary.applianceRollups.slice(0, collapsedMeasuredLimit);
        const remainingMeasuredCount = Math.max(0, totalMeasuredRollups - collapsedMeasuredLimit);

        return (
          <section
            className="ww-sheet-band--flush luminora-section perf-contain-section border-t border-[var(--border)]"
            aria-label="Measured usage history and session rollup"
          >
            <button
              type="button"
              onClick={() => setIsMeasuredSectionOpen((prev) => !prev)}
              aria-expanded={isMeasuredSectionOpen}
              aria-controls="measured-session-analytics-body"
              className="w-full px-4 sm:px-6 py-3.5 min-h-[48px] flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--surface-hover)] transition-colors"
            >
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-heading)]">
                  Actual Plug Usage (History &amp; 7-Day)
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 font-sans tabular-nums">
                  Actual plug spend ({cycleComparison.currentCycleLabel}):{" "}
                  <span className="font-semibold text-[var(--text-heading)]">
                    {formatPhp(cycleComparison.currentCost)}
                    {showTechnicalDetails ? ` (${formatKwh(cycleComparison.currentKwh)})` : ""}
                  </span>{" "}
                  · {cycleComparison.daysRemaining}d left
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                <span>{isMeasuredSectionOpen ? "Hide Details" : "View Details"}</span>
                <ChevronDownIcon
                  size={14}
                  className={`transition-transform duration-200 ${isMeasuredSectionOpen ? "rotate-180" : ""}`}
                />
              </span>
            </button>

            {isMeasuredSectionOpen && (
            <div id="measured-session-analytics-body" className="px-4 sm:px-6 pb-5 pt-3 border-t border-[var(--border)] animate-fade-in">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
              {/* Left: Billing Cycle Comparison + 7d / 30d Measured Totals + 7-Day CSS Daily Bar Chart */}
              <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
                <div className="p-3 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-sans font-bold text-[var(--text-heading)]">
                      This Cycle vs. Last Cycle
                    </span>
                    <span className="text-[11px] font-sans tabular-nums text-[var(--text-muted)] font-semibold">
                      Day {cycleComparison.daysElapsed}/{cycleComparison.totalCycleDays} · {cycleComparison.daysRemaining}d left
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] min-w-0">
                      <span className="text-[11px] text-[var(--text-muted)] block truncate">
                        This Cycle ({cycleComparison.currentCycleLabel})
                      </span>
                      <strong className="text-sm sm:text-base font-sans tabular-nums font-extrabold text-[var(--text-heading)] block mt-0.5 truncate">
                        {formatPhp(cycleComparison.currentCost)}
                      </strong>
                      <span className="text-[11px] font-sans tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold block truncate">
                        {showTechnicalDetails ? `${formatKwh(cycleComparison.currentKwh)} · ` : ""}
                        {cycleComparison.currentSessions} {cycleComparison.currentSessions === 1 ? "run" : "runs"}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] min-w-0">
                      <span className="text-[11px] text-[var(--text-muted)] block truncate">
                        Last Cycle ({cycleComparison.previousCycleLabel})
                      </span>
                      <strong className="text-sm sm:text-base font-sans tabular-nums font-extrabold text-[var(--text-heading)] block mt-0.5 truncate">
                        {formatPhp(cycleComparison.previousCost)}
                      </strong>
                      <span className="text-[11px] font-sans tabular-nums text-[var(--text-muted)] font-semibold block truncate">
                        {showTechnicalDetails ? `${formatKwh(cycleComparison.previousKwh)} · ` : ""}
                        {cycleComparison.previousSessions} {cycleComparison.previousSessions === 1 ? "run" : "runs"}
                      </span>
                    </div>
                  </div>
                  {cycleComparison.deltaPct !== null && (
                    <div className="text-[11.5px] font-sans tabular-nums flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[var(--text-muted)]">Change vs. last cycle:</span>
                      <strong className={cycleComparison.deltaCost <= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}>
                        {cycleComparison.deltaCost >= 0 ? "+" : "-"}{formatPhp(Math.abs(cycleComparison.deltaCost))} ({cycleComparison.deltaPct >= 0 ? "+" : ""}{cycleComparison.deltaPct.toFixed(0)}%)
                      </strong>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)]">
                    <div className="text-xs font-sans uppercase tracking-wider text-[var(--text-muted)] font-bold">
                      Last 7 Days
                    </div>
                    <div className="text-base sm:text-lg font-sans font-extrabold text-[var(--text-heading)] mt-0.5 tabular-nums">
                      {formatPhp(sessionSummary.totalCost7d)}
                    </div>
                    <div className="text-xs font-sans font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {showTechnicalDetails ? `${formatKwh(sessionSummary.totalKwh7d)} · ` : ""}
                      {sessionSummary.totalSessions7d} {sessionSummary.totalSessions7d === 1 ? "run" : "runs"}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)]">
                    <div className="text-xs font-sans uppercase tracking-wider text-[var(--text-muted)] font-bold">
                      Last 30 Days
                    </div>
                    <div className="text-base sm:text-lg font-sans font-extrabold text-[var(--text-heading)] mt-0.5 tabular-nums">
                      {formatPhp(sessionSummary.totalCost30d)}
                    </div>
                    <div className="text-xs font-sans font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {showTechnicalDetails ? `${formatKwh(sessionSummary.totalKwh30d)} · ` : ""}
                      {sessionSummary.totalSessions30d} {sessionSummary.totalSessions30d === 1 ? "run" : "runs"}
                    </div>
                  </div>
                </div>

                {/* Lightweight CSS 7-Day Daily Consumption Bars */}
                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] flex-1 flex flex-col justify-between min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                    <span className="text-xs font-sans font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
                      Daily Plug Spend
                    </span>
                    <span className="text-[11px] font-sans text-[var(--text-muted)] tabular-nums shrink-0">
                      <span className="sm:hidden">Tap bar</span>
                      <span className="hidden sm:inline">
                        {showTechnicalDetails ? `Peak ${formatKwh(maxDailyKwh)}` : "Last 7 days"}
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1 sm:gap-1.5 items-end pt-1 min-w-0">
                    {buckets.map((bucket) => {
                      const heightPct = bucket.kwh > 0 ? Math.max(10, Math.round((bucket.kwh / maxDailyKwh) * 100)) : 0;
                      const isSelected = activeBucket?.dateKey === bucket.dateKey;
                      return (
                        <button
                          key={bucket.dateKey}
                          type="button"
                          onClick={() => setSelectedBarDateKey(bucket.dateKey)}
                          onMouseEnter={() => setSelectedBarDateKey(bucket.dateKey)}
                          onFocus={() => setSelectedBarDateKey(bucket.dateKey)}
                          aria-pressed={isSelected}
                          aria-label={`${bucket.dayLabel} (${bucket.dateKey}): ${formatPhp(bucket.cost)}, ${bucket.sessionCount} ${bucket.sessionCount === 1 ? "run" : "runs"}`}
                          title={`${bucket.dayLabel} (${bucket.dateKey}): ${formatPhp(bucket.cost)} (${bucket.sessionCount} runs)`}
                          className={`daily-bar-btn ${isSelected ? "is-selected" : ""}`}
                        >
                          <div className="daily-bar-track">
                            <div
                              className={`daily-bar-fill ${bucket.kwh > 0 ? "is-active" : ""}`}
                              style={{ height: bucket.kwh > 0 ? `${heightPct}%` : "3px" }}
                            />
                          </div>
                          <span
                            className={`text-[11px] font-sans truncate w-full text-center ${
                              isSelected
                                ? "font-bold text-emerald-700 dark:text-emerald-300"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            {bucket.dayLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {activeBucket && (
                    <div
                      aria-live="polite"
                      className="mt-2.5 pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11.5px] font-sans tabular-nums min-w-0"
                    >
                      <span className="font-bold text-[var(--text-heading)] truncate">
                        {activeBucket.dayLabel} · {activeBucket.dateKey.slice(5)}
                      </span>
                      <span className="text-[var(--text-muted)] tabular-nums truncate">
                        <strong className="text-emerald-600 dark:text-emerald-400">{formatPhp(activeBucket.cost)}</strong>
                        {showTechnicalDetails ? (
                          <>
                            {" · "}
                            <strong className="text-[var(--text-heading)]">{formatKwh(activeBucket.kwh)}</strong>
                          </>
                        ) : null}
                        {" · "}
                        {activeBucket.sessionCount} {activeBucket.sessionCount === 1 ? "run" : "runs"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Per-Appliance Measured vs Forecast + Sync Daily Hours */}
              <div className="lg:col-span-7 flex flex-col gap-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Measured by Appliance (7 Days)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMeasuredHelpOpen((prev) => !prev)}
                    aria-expanded={isMeasuredHelpOpen}
                    aria-controls="measured-appliance-help"
                    className="ww-touch-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-sans font-semibold bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 transition-colors cursor-pointer shrink-0"
                  >
                    <HelpCircleIcon size={13} className="shrink-0" />
                    <span>{isMeasuredHelpOpen ? "Hide Help" : "How this works"}</span>
                  </button>
                </div>

                {isMeasuredHelpOpen && (
                  <div
                    id="measured-appliance-help"
                    role="region"
                    aria-label="How Measured by Appliance works"
                    className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-[var(--text-heading)] space-y-1.5 animate-fade-in"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <HelpCircleIcon size={14} className="shrink-0" />
                        <span>What this section does</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsMeasuredHelpOpen(false)}
                        aria-label="Close help explanation"
                        className="ww-touch-btn inline-flex items-center justify-center p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-emerald-500/15 transition-colors"
                      >
                        <XIcon size={14} />
                      </button>
                    </div>
                    <p className="leading-relaxed text-[var(--text-muted)]">
                      This list shows how much electricity each appliance actually used over the past week while plugged into your smart plug:
                    </p>
                    <ul className="space-y-1 pl-5 text-[var(--text-muted)] leading-relaxed" style={{ listStyleType: "disc" }}>
                      <li>
                        <strong className="text-[var(--text-heading)]">Measured avg vs. Your estimate:</strong>{" "}
                        <em>Measured avg</em> is how many hours a day your appliance really ran this week. <em>Your estimate</em> is the daily hours you guessed when saving it.
                      </li>
                      <li>
                        <strong className="text-[var(--text-heading)]">Use Actual Hrs button:</strong>{" "}
                        Tap this to replace your old guess with your real weekly average so your monthly bill estimate and saving tips match your actual routine.
                      </li>
                    </ul>
                  </div>
                )}

                {totalMeasuredRollups === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]">
                    Sessions recorded in the past 30 days are older than 7 days. Recent 7-day appliance averages will appear automatically on new runs.
                  </div>
                ) : (
                  <div className="min-w-0 flex flex-col">
                    <div
                      className={`rounded-xl border border-[var(--border)] bg-[var(--surface-sunken)] divide-y divide-[var(--border)] min-w-0 ${
                        isMeasuredExpanded && hasCollapsibleMeasured ? "analysis-breakdown-scroll" : "overflow-hidden"
                      }`}
                    >
                      {visibleMeasuredRollups.map((rollup) => {
                        const matchedApp = appliances.find((a) => a.id === rollup.applianceId);
                        const canSync =
                          Boolean(onUpdateApplianceHours && matchedApp) &&
                          Math.abs((matchedApp?.dailyHours ?? 0) - rollup.avgDailyHours) >= 0.1;

                        return (
                          <div
                            key={rollup.applianceId}
                            className="px-3 py-2.5 flex flex-col gap-1 min-w-0"
                          >
                            {/* Row 1: Appliance Name + Runs | Desktop Energy & Cost */}
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
                                <span className="text-xs sm:text-sm font-bold text-[var(--text-heading)] ww-wrap-anywhere line-clamp-1 sm:truncate">
                                  {rollup.applianceName}
                                </span>
                                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] shrink-0">
                                  {rollup.sessionCount7d} {rollup.sessionCount7d === 1 ? "run" : "runs"}
                                </span>
                              </div>
                              <div className="hidden sm:flex text-right font-mono shrink-0 items-center gap-2 tabular-nums">
                                <span className="text-xs font-bold text-[var(--text-heading)]">
                                  {formatKwh(rollup.totalKwh7d)}
                                </span>
                                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                  {formatPhp(rollup.totalCost7d)}
                                </span>
                              </div>
                            </div>

                            {/* Row 2: Energy/Cost + Avg/Est | Sync Action */}
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="sm:hidden text-xs font-mono font-bold tabular-nums flex items-center gap-1.5">
                                  <span className="text-[var(--text-heading)]">{formatKwh(rollup.totalKwh7d)}</span>
                                  <span className="text-[var(--text-muted)]">·</span>
                                  <span className="text-emerald-600 dark:text-emerald-400">{formatPhp(rollup.totalCost7d)}</span>
                                </div>
                                <span className="text-[11.5px] font-mono text-[var(--text-muted)] block truncate">
                                  Avg <strong className="text-[var(--text-heading)]">{rollup.avgDailyHours.toFixed(1)}h/d</strong>
                                  {matchedApp && (
                                    <span> · Est {Number(matchedApp.dailyHours ?? 4).toFixed(1)}h/d</span>
                                  )}
                                </span>
                              </div>

                              {canSync && matchedApp && onUpdateApplianceHours && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateApplianceHours(matchedApp.id, rollup.avgDailyHours);
                                    toastSuccess(
                                      `Updated "${matchedApp.name}" daily runtime estimate to ${rollup.avgDailyHours.toFixed(1)} hrs/day from measured usage.`,
                                      "Daily Hours Synced"
                                    );
                                  }}
                                  className="ww-touch-btn px-2.5 py-1 min-h-[36px] sm:min-h-[30px] rounded-lg text-[11px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer shrink-0"
                                  title={`Update daily hours from ${Number(matchedApp.dailyHours ?? 4).toFixed(1)}h to measured ${rollup.avgDailyHours.toFixed(1)}h/day`}
                                >
                                  Use Actual Hrs
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {hasCollapsibleMeasured && (
                      <button
                        type="button"
                        onClick={() => setIsMeasuredExpanded((prev) => !prev)}
                        className="ww-touch-btn w-full mt-2 pt-2 border-t border-[var(--border)] text-xs text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span>
                          {isMeasuredExpanded
                            ? `Showing all ${totalMeasuredRollups} tested appliances`
                            : `+ ${remainingMeasuredCount} more tested ${remainingMeasuredCount === 1 ? "appliance" : "appliances"}`}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline">
                          {isMeasuredExpanded ? "Show Less ↑" : `View All (${totalMeasuredRollups}) ↓`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            </div>
            )}
          </section>
        );
      })()}
      </div>
      </div>

      {/* ====================================================================
          Executive Energy Audit & Defense Report Preview Modal (Print / PDF)
          ==================================================================== */}
      {showPrintReport && (
        <div
          className="dialog-backdrop modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center p-2 sm:p-6 bg-black/80 backdrop-blur-md print-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="executive-report-title"
          onMouseDown={(e) => {
            reportBackdropMouseDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (reportBackdropMouseDownRef.current && e.target === e.currentTarget) {
              setShowPrintReport(false);
            }
            reportBackdropMouseDownRef.current = false;
          }}
        >
          <div
            className="print-modal-window relative w-full min-w-0 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Preview Toolbar (Hidden in print) */}
            <div className="print-modal-header flex items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3 border-b border-[var(--border)] bg-[var(--bg-subtle)] text-xs print-hide shrink-0 min-w-0">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <FileTextIcon size={14} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="font-semibold text-[var(--text-heading)] truncate">Printable Bill Report<span className="sr-only">Executive Report Preview</span></span>
                    <span className="hidden xs:inline-flex text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                      Print-Ready
                    </span>
                  </div>
                  <span className="print-modal-subtitle text-[11px] sm:text-xs text-[var(--text-muted)] font-mono block leading-snug truncate">
                    A4 / Letter Format · Document Preview
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn-vercel-primary min-h-[44px] sm:min-h-[36px] text-xs px-3 sm:px-3.5 py-2 sm:py-1.5 inline-flex items-center justify-center gap-1.5 font-semibold"
                  title="Print report or save as PDF"
                >
                  <PrinterIcon size={14} className="shrink-0" />
                  <span className="sm:hidden">Save PDF</span>
                  <span className="hidden sm:inline">Print / Save as PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintReport(false)}
                  className="touch-target inline-flex items-center justify-center btn-vercel-ghost text-xs p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] shrink-0"
                  aria-label="Close report preview"
                  title="Close preview"
                >
                  <XIcon size={16} />
                </button>
              </div>
            </div>

            {/* Scrollable Report Content Document Sheet */}
            <div className="print-modal-content flex-1 min-h-0 min-w-0 w-full overflow-y-auto p-3 sm:p-6 lg:p-8 flex flex-col gap-5 sm:gap-7">
              {/* Print Stylesheet Overrides */}
              <style>{`
                @media print {
                  /* Ensure background and text colors print cleanly on paper */
                  html, body {
                    overflow: visible !important;
                    height: auto !important;
                    min-height: 100% !important;
                    background: #ffffff !important;
                    color: #111827 !important;
                    font-size: 11pt !important;
                    margin: 0 !important;
                    padding: 0 !important;
                  }

                  /* Hide all web chrome, navigation, headers, and background canvases */
                  header,
                  nav,
                  footer,
                  .skip-link,
                  a[href="#main-content"],
                  a.skip-link,
                  #dot-canvas,
                  .toast-container,
                  .print-hide,
                  .luminora-ambient-glow,
                  .luminora-spotlight {
                    display: none !important;
                    visibility: hidden !important;
                    opacity: 0 !important;
                  }

                  .print-show {
                    display: block !important;
                  }

                  /* Reset the backdrop from a dark screen overlay into natural print flow */
                  .print-modal-backdrop {
                    position: static !important;
                    inset: auto !important;
                    background: transparent !important;
                    backdrop-filter: none !important;
                    -webkit-backdrop-filter: none !important;
                    padding: 0 !important;
                    margin: 0 !important;
                    display: block !important;
                    width: 100% !important;
                    height: auto !important;
                    overflow: visible !important;
                    z-index: auto !important;
                  }

                  /* Reset modal container to full-width clean paper sheet */
                  .print-modal-window {
                    position: static !important;
                    width: 100% !important;
                    max-width: 100% !important;
                    height: auto !important;
                    max-height: none !important;
                    border: none !important;
                    box-shadow: none !important;
                    border-radius: 0 !important;
                    overflow: visible !important;
                    background: #ffffff !important;
                    color: #111827 !important;
                    display: block !important;
                    padding: 0 !important;
                    margin: 0 !important;
                  }

                  /* Printable content sheet */
                  .print-modal-content {
                    position: static !important;
                    width: 100% !important;
                    max-width: 100% !important;
                    height: auto !important;
                    max-height: none !important;
                    overflow: visible !important;
                    padding: 12px 0 !important;
                    margin: 0 !important;
                    background: #ffffff !important;
                    color: #111827 !important;
                    display: block !important;
                    box-shadow: none !important;
                    border: none !important;
                  }

                  /* Force high-contrast dark text and clean light borders on paper */
                  .print-modal-content * {
                    color: #111827 !important;
                    border-color: #d1d5db !important;
                    box-shadow: none !important;
                    text-shadow: none !important;
                  }

                  .print-bg-light {
                    background-color: #f3f4f6 !important;
                  }

                  .print-text-dark {
                    color: #111827 !important;
                  }

                  .print-border-light {
                    border-color: #e5e7eb !important;
                  }

                  table, tr, td, th {
                    page-break-inside: avoid;
                    break-inside: avoid;
                  }

                  @page {
                    size: A4 portrait;
                    margin: 15mm;
                  }
                }
              `}</style>

              {/* Document Header */}
              <div className="min-w-0 w-full max-w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)] print-border-light">
                <div>
                  <h2 id="executive-report-title" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-heading)] print-text-dark">
                    WattWatch Executive Energy Report
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--text-muted)] print-text-dark mt-1">
                    {householdName.trim() && (
                      <>
                        <span>Household: <strong className="font-semibold text-[var(--text-heading)] print-text-dark">{householdName.trim()}</strong></span>
                        <span className="text-[var(--text-muted)] print-hide select-none">·</span>
                      </>
                    )}
                    <span>Billing Cycle: <strong className="font-semibold text-[var(--text-heading)] print-text-dark">{cycleComparison.currentCycleLabel}</strong></span>
                    <span className="text-[var(--text-muted)] print-hide select-none">·</span>
                    <span>Date: <strong className="font-semibold text-[var(--text-heading)] print-text-dark">{new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</strong></span>
                    <span className="text-[var(--text-muted)] print-hide select-none">·</span>
                    <span>Tariff: <strong className="font-semibold text-[var(--text-heading)] print-text-dark">₱{rate.toFixed(2)}/kWh</strong></span>
                    <span className="text-[var(--text-muted)] print-hide select-none">·</span>
                    <span>Empty Plug: <strong className="font-semibold text-emerald-700 dark:text-emerald-400 print-text-dark">-{formatWatts(baselineWatts)}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 print-bg-light border border-emerald-500/20 px-2.5 py-1 rounded-md shrink-0 self-start sm:self-center">
                  <ShieldCheckIcon size={13} className="text-emerald-500 print-hide" />
                  <span>Verified Plug Accuracy</span>
                </div>
              </div>

              {/* Executive KPI Summary Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono">
                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-xs uppercase tracking-wider text-[var(--text-muted)] print-text-dark block font-semibold">
                    Tracked Devices
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-[var(--text-heading)] print-text-dark mt-1">
                    {appliances.length}
                  </div>
                  <span className="text-xs text-[var(--text-muted)] print-text-dark block mt-0.5 leading-snug">
                    Saved Appliances
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-xs uppercase tracking-wider text-[var(--text-muted)] print-text-dark block font-semibold">
                    Monthly Energy
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-[var(--text-heading)] print-text-dark mt-1">
                    {formatKwh(totalAppliancesMonthlyCost > 0 ? (totalAppliancesMonthlyCost / rate) : projectedMonthlyKwh, 1)}
                  </div>
                  <span className="text-xs text-[var(--text-muted)] print-text-dark block mt-0.5 leading-snug">
                    Projected Use
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-xs uppercase tracking-wider text-[var(--text-muted)] print-text-dark block font-semibold">
                    Projected Bill
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 print-text-dark mt-1">
                    {formatPhp(totalAppliancesMonthlyCost > 0 ? totalAppliancesMonthlyCost : projectedMonthlyCost)}
                  </div>
                  <span className="text-xs text-[var(--text-muted)] print-text-dark block mt-0.5 leading-snug">
                    @ ₱{rate.toFixed(2)}/kWh
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-xs uppercase tracking-wider text-[var(--text-muted)] print-text-dark block font-semibold">
                    Monthly Budget
                  </span>
                  <div className={`text-xl sm:text-2xl font-bold mt-1 ${isBudgetExceeded ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                    ₱{targetBudget.toFixed(2)}
                  </div>
                  <span className={`text-xs font-semibold block mt-0.5 leading-snug ${isBudgetExceeded ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                    {isBudgetExceeded ? `+₱${budgetDiff.toFixed(2)} Over` : `-₱${budgetDiff.toFixed(2)} Within`}
                  </span>
                </div>
              </div>

              {/* Appliance Breakdown Audit Table */}
              <div className="space-y-2 min-w-0 w-full max-w-full">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] print-text-dark">
                    Appliance Inventory &amp; Cost Contribution
                  </h3>
                  <span className="text-xs font-mono text-[var(--text-muted)] print-text-dark">
                    {applianceBreakdown.length} {applianceBreakdown.length === 1 ? "Appliance" : "Appliances"} Tracked
                  </span>
                </div>

                {/* Mobile Stacked Cards (Zero horizontal table overflow inside modal) */}
                <div className="sm:hidden print-hide space-y-2">
                  {applianceBreakdown.length > 0 ? (
                    applianceBreakdown.map((item) => {
                      const pct = totalAppliancesMonthlyCost > 0 ? (item.monthlyCost / totalAppliancesMonthlyCost) * 100 : 0;
                      return (
                        <div
                          key={`report-mob-${item.id}`}
                          className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="shrink-0 text-emerald-700 dark:text-emerald-400">
                                {getApplianceIcon(item.name, 14, "", item.category)}
                              </span>
                              <span className="text-xs font-sans font-bold text-[var(--text-heading)] ww-wrap-anywhere">
                                {item.name}
                              </span>
                            </div>
                            <span className="text-xs font-mono font-bold text-[var(--text-heading)] shrink-0">
                              {formatPhp(item.monthlyCost)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--text-muted)]">
                            <span>{formatWatts(item.signatureWatts)} · {item.appHours}h/d</span>
                            <span>{formatKwh(item.monthlyKwh, 1)} · {pct.toFixed(1)}%</span>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-4 text-center text-xs font-mono text-[var(--text-muted)] rounded-xl border border-[var(--border)]">
                      No saved appliances found in profile.
                    </div>
                  )}
                </div>

                <div className="hidden sm:block print-show w-full max-w-full min-w-0 overflow-x-auto border border-[var(--border)] print-border-light rounded-xl">
                  <table className="w-full min-w-[540px] sm:min-w-0 text-xs">
                    <thead className="bg-[var(--surface-sunken)] print-bg-light border-b border-[var(--border)] print-border-light font-mono text-[var(--text-muted)] print-text-dark uppercase font-semibold text-xs tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Appliance Name &amp; Type</th>
                        <th className="py-2.5 px-3 text-right">Net Power</th>
                        <th className="py-2.5 px-3 text-right">Daily Runtime</th>
                        <th className="py-2.5 px-3 text-right">Monthly kWh</th>
                        <th className="py-2.5 px-3 text-right">Monthly Cost</th>
                        <th className="py-2.5 px-3 text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] print-border-light font-mono">
                      {applianceBreakdown.length > 0 ? (
                        applianceBreakdown.map((item) => {
                          const pct = totalAppliancesMonthlyCost > 0 ? (item.monthlyCost / totalAppliancesMonthlyCost) * 100 : 0;
                          return (
                            <tr key={item.id} className="hover:bg-[var(--surface-hover)] print-bg-light transition-colors">
                              <td className="py-2.5 px-3 text-left">
                                <div className="flex items-center gap-2 font-sans font-semibold text-[var(--text-heading)] print-text-dark">
                                  <span className="shrink-0 text-emerald-700 dark:text-emerald-400 print-text-dark">
                                    {getApplianceIcon(item.name, 14, "", item.category)}
                                  </span>
                                  <span className="text-xs sm:text-sm font-semibold">{item.name}</span>
                                  {item.category && (
                                    <span className="text-xs uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--surface-sunken)] border border-[var(--border)] text-[var(--text-muted)] print-text-dark">
                                      {item.category}
                                    </span>
                                  )}
                                </div>
                                {item.modes && item.modes.length > 0 && (
                                  <div className="text-xs font-mono text-[var(--text-muted)] print-text-dark mt-0.5">
                                    {item.modes.length} Modes: {item.modes.map((mode) => `${mode.name} (${formatWatts(mode.watts)})`).join(" · ")}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-[var(--text-heading)] print-text-dark">
                                {formatWatts(item.signatureWatts)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-[var(--text-heading)] print-text-dark">
                                {item.appHours}h/day
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-[var(--text-heading)] print-text-dark">
                                {formatKwh(item.monthlyKwh, 1)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-xs sm:text-sm text-[var(--text-heading)] print-text-dark">
                                {formatPhp(item.monthlyCost)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 print-text-dark">
                                {pct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-5 text-center text-[var(--text-muted)] print-text-dark font-sans text-xs">
                            No saved appliances yet. Connect and add household appliances in the My Appliances tab.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {applianceBreakdown.length > 0 && (
                      <tfoot className="bg-[var(--surface-sunken)] print-bg-light border-t-2 border-[var(--border)] print-border-light font-mono font-bold text-xs text-[var(--text-heading)] print-text-dark">
                        <tr>
                          <td className="py-2.5 px-3 text-left">
                            Total ({applianceBreakdown.length} {applianceBreakdown.length === 1 ? "Appliance" : "Appliances"})
                          </td>
                          <td className="py-2.5 px-3 text-right text-[var(--text-muted)] print-text-dark font-normal">
                            —
                          </td>
                          <td className="py-2.5 px-3 text-right text-[var(--text-muted)] print-text-dark font-normal">
                            —
                          </td>
                          <td className="py-2.5 px-3 text-right text-[var(--text-heading)] print-text-dark">
                            {formatKwh(totalAppliancesMonthlyKwh, 1)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 print-text-dark">
                            {formatPhp(totalAppliancesMonthlyCost)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400 print-text-dark">
                            100.0%
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* Savings Synergies & Recommendations */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] print-text-dark">
                    Energy Conservation Actions
                  </h3>
                  <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300 print-text-dark font-medium">
                    Recommended Habits
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                  {activeTips.length > 0 ? (
                    activeTips.slice(0, 2).map((tip, idx) => (
                      <div
                        key={tip.id || idx}
                        className="p-3 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between gap-1.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-bold text-[var(--text-heading)] print-text-dark">
                              {tip.title}
                            </h4>
                            <span className="text-xs font-sans tabular-nums font-bold text-emerald-600 dark:text-emerald-400 print-text-dark shrink-0">
                              {tip.impactBadge}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-[var(--text-muted)] print-text-dark leading-relaxed">
                            {tip.description}
                          </p>
                        </div>

                        {tip.actionableStep && (
                          <div className="text-[11.5px] text-[var(--text-heading)] print-text-dark pt-1 border-t border-[var(--border)] print-border-light">
                            <strong className="text-emerald-700 dark:text-emerald-400 font-semibold print-text-dark">Action: </strong>
                            <span>{tip.actionableStep}</span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="col-span-2 p-3.5 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light text-[var(--text-muted)] print-text-dark text-xs">
                      Add household appliances in My Appliances to view automated energy-saving tips.
                    </div>
                  )}
                </div>
              </div>

              {/* Methodology & Verification Note */}
              <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[var(--text-heading)] print-text-dark text-xs">
                    <ShieldCheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 print-hide shrink-0" />
                    <span>How Estimates Are Calculated</span>
                  </div>
                  <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 print-text-dark shrink-0">
                    Verified Plug Accuracy
                  </span>
                </div>
                <div className="text-[var(--text-muted)] print-text-dark leading-relaxed text-xs space-y-1">
                  <p>
                    <strong>Appliance power only: </strong>We automatically subtract the smart plug&apos;s own{" "}
                    <strong className="font-semibold text-[var(--text-heading)]">{formatWatts(baselineWatts)}</strong>{" "}
                    background power so only your appliance&apos;s power is counted.
                  </p>
                  <p>
                    <strong>Monthly cost formula: </strong>
                    <span className="font-mono text-xs">(Watts ÷ 1,000) × Hours/Day × 30 days × ₱{rate.toFixed(2)}/kWh</span>.
                  </p>
                </div>
              </div>

              {/* Document Sheet Footer */}
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border)] print-border-light text-xs font-mono text-[var(--text-muted)] print-text-dark">
                <span>WattWatch IoT Energy Monitoring System · Appliance Audit Sheet</span>
                <span className="print-hide">Audit Ready</span>
              </div>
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
AnalysisView.displayName = "AnalysisView";
