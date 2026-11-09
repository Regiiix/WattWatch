"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import type { ApplianceRecord } from "@/types";
import {
  formatPhp,
  formatKwh,
  formatWatts,
  getLoadSeverity,
  getMonthlyCostSeverity
} from "@/lib/formatters";
import { calculateMonthlyEnergyKwh, calculateMonthlyCost } from "@/lib/calculations";
import {
  calculateCombinedAppliances,
  generateComboSavingTips,
  getSingleApplianceSavingTips
} from "@/lib/applianceCombos";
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
  ClockIcon
} from "@/components/ui/icons";
import { EditApplianceModal } from "@/components/EditApplianceModal";
import { useToast } from "@/components/ui/Toast";

interface AnalysisViewProps {
  rate: number;
  onRateChange: (newRate: number) => void;
  monthlyBudget?: number;
  onBudgetChange?: (newBudget: number) => void;
  averagePower: number;
  baselineWatts: number;
  appliances?: ApplianceRecord[];
  onUpdateApplianceHours?: (id: string, hours: number) => void;
  onEditAppliance?: (appliance: ApplianceRecord) => void;
  focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline" | null;
  onClearFocusTarget?: () => void;
  isLive?: boolean;
}

export const AnalysisView: React.FC<AnalysisViewProps> = React.memo(({
  rate,
  onRateChange,
  monthlyBudget = 500,
  onBudgetChange,
  averagePower,
  baselineWatts,
  appliances = [],
  onUpdateApplianceHours,
  onEditAppliance,
  focusTarget = null,
  onClearFocusTarget,
  isLive = false
}) => {
  const { error: toastError } = useToast();
  // Editable string state for Tariff Rate so user can freely backspace, clear, and type decimals
  const [rateInput, setRateInput] = useState<string>(String(rate));
  const [isTariffFocused, setIsTariffFocused] = useState(false);
  const [isSimulatorFocused, setIsSimulatorFocused] = useState(false);
  const [editingAppliance, setEditingAppliance] = useState<ApplianceRecord | null>(null);

  useEffect(() => {
    if (focusTarget === "tariff") {
      setIsTariffFocused(true);
      const timer = setTimeout(() => {
        const container = document.getElementById("tariff-rate-container");
        if (container) {
          container.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        const input = document.getElementById("tariff-rate-input") as HTMLInputElement;
        if (input) {
          input.focus();
          input.select();
        }
      }, 150);
      const timeout = setTimeout(() => {
        setIsTariffFocused(false);
        onClearFocusTarget?.();
      }, 12000);
      return () => {
        clearTimeout(timer);
        clearTimeout(timeout);
      };
    } else if (focusTarget === "simulator") {
      setIsSimulatorFocused(true);
      const timer = setTimeout(() => {
        const container = document.getElementById("savings-simulator-card");
        if (container) {
          container.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        const slider = document.getElementById("savings-cut-slider") as HTMLInputElement;
        if (slider) {
          slider.focus();
        }
      }, 150);
      const timeout = setTimeout(() => {
        setIsSimulatorFocused(false);
        onClearFocusTarget?.();
      }, 12000);
      return () => {
        clearTimeout(timer);
        clearTimeout(timeout);
      };
    }
  }, [focusTarget, onClearFocusTarget]);

  // Executive Report Modal state & Body scroll lock + ESC listener
  const [showPrintReport, setShowPrintReport] = useState<boolean>(false);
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
      setRateInput(String(rate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate]);

  const handleRateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRateInput(e.target.value);
  };

  const handleRateInputBlur = () => {
    const parsed = parseFloat(rateInput);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setRateInput(String(rate));
    } else {
      setRateInput(parsed.toString());
    }
  };

  const handleSaveRate = () => {
    setIsTariffFocused(false);
    onClearFocusTarget?.();
    const parsed = parseFloat(rateInput);
    const finalVal = !Number.isNaN(parsed) && parsed > 0 ? parsed : rate;
    setRateInput(finalVal.toString());
    onRateChange(finalVal);
  };

  // Multi-selection state for combined appliances mode
  const [selectedComboIds, setSelectedComboIds] = useState<string[]>([]);

  useEffect(() => {
    if (appliances.length > 0) {
      setSelectedComboIds(appliances.map((a) => a.id));
    }
  }, [appliances]);

  // Selected appliance to analyze (defaults to combined when >= 2 appliances, or first appliance)
  const [selectedId, setSelectedId] = useState<string>(
    averagePower > 0
      ? "live"
      : appliances.length >= 2
      ? "combined"
      : appliances[0]?.id || "live"
  );

  const isPlugOffline = !isLive || (averagePower - baselineWatts <= 0.05 && averagePower <= 0.05);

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
    return appliances.filter((a) => selectedComboIds.includes(a.id));
  }, [appliances, selectedComboIds]);

  const effectiveComboAppliances = useMemo(() => {
    return activeComboAppliances.length > 0 ? activeComboAppliances : appliances;
  }, [activeComboAppliances, appliances]);

  const comboSummary = useMemo(() => {
    return calculateCombinedAppliances(effectiveComboAppliances, rate);
  }, [effectiveComboAppliances, rate]);

  const selectedAppliance =
    isCombined || selectedId === "live"
      ? null
      : appliances.find((a) => a.id === selectedId) || null;

  // Compute active tips: If an individual appliance is selected, generate friendly tailored tips for it.
  // If combined mode is selected, use comboSummary.tips.
  const activeTips = useMemo(() => {
    if (selectedAppliance) {
      return getSingleApplianceSavingTips(selectedAppliance, rate);
    }
    if (isCombined && comboSummary.tips.length > 0) {
      return comboSummary.tips;
    }
    if (appliances.length > 0) {
      return getSingleApplianceSavingTips(appliances[0], rate);
    }
    return [];
  }, [selectedAppliance, isCombined, comboSummary.tips, appliances, rate]);

  // Single unified daily operating hours state
  const [hours, setHours] = useState<number>(selectedAppliance?.dailyHours ?? 8);

  // Synchronize hours whenever the selected appliance changes or its calibrated hours update
  useEffect(() => {
    if (selectedAppliance && selectedAppliance.dailyHours != null) {
      setHours(selectedAppliance.dailyHours);
    }
  }, [selectedAppliance?.id, selectedAppliance?.dailyHours]);

  const handleSelectAppliance = (id: string) => {
    setSelectedId(id);
    if (id === "live" && isPlugOffline) {
      toastError(
        "Smart plug is offline or not plugged in (0.0 W). Connect it to an active wall outlet to stream live power readings.",
        "Smart Plug Offline"
      );
    }
    if (id !== "live" && id !== "combined") {
      const found = appliances.find((a) => a.id === id);
      if (found && found.dailyHours != null) {
        setHours(found.dailyHours);
      }
    }
  };

  const handleHoursSliderChange = (newHours: number) => {
    const clamped = Math.min(24, Math.max(0.5, parseFloat(newHours.toFixed(1))));
    setHours(clamped);
    if (selectedAppliance && onUpdateApplianceHours) {
      onUpdateApplianceHours(selectedAppliance.id, clamped);
    }
  };

  // Popover state for scalable multi-appliance switcher
  const [isApplianceMenuOpen, setIsApplianceMenuOpen] = useState<boolean>(false);
  const [isComboFilterOpen, setIsComboFilterOpen] = useState<boolean>(false);
  const [applianceSearchQuery, setApplianceSearchQuery] = useState<string>("");
  const [isBreakdownExpanded, setIsBreakdownExpanded] = useState<boolean>(false);
  const [isMobileRateEditorOpen, setIsMobileRateEditorOpen] = useState<boolean>(false);
  const [isTipsExpanded, setIsTipsExpanded] = useState<boolean>(false);
  const applianceMenuRef = useRef<HTMLDivElement>(null);
  const comboFilterRef = useRef<HTMLDivElement>(null);

  // Close popovers on click outside or Escape
  useEffect(() => {
    if (!isApplianceMenuOpen && !isComboFilterOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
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

  const filteredAppliances = useMemo(() => {
    return [...appliances]
      .filter((a) =>
        a.name.toLowerCase().includes(applianceSearchQuery.toLowerCase().trim())
      )
      .sort((a, b) => b.signatureWatts - a.signatureWatts);
  }, [appliances, applianceSearchQuery]);

  const netWatts = isCombined
    ? comboSummary.totalWatts
    : selectedAppliance
    ? selectedAppliance.signatureWatts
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

  // Semantic severity tiers (Fixes the "Green Means Safe" flaw)
  const loadSeverity = getLoadSeverity(netWatts);
  const monthlySeverity = getMonthlyCostSeverity(projectedMonthlyCost);

  // Single unified savings slider: hours cut per day
  const [reductionHours, setReductionHours] = useState<number>(2);
  const effectiveCut = isCombined
    ? Math.min(Math.max(1, Math.round(comboSummary.averageHours)), reductionHours)
    : Math.min(hours, reductionHours);
  const newDailyHours = Math.max(0, parseFloat((hours - effectiveCut).toFixed(1)));

  const newMonthlyCost = isCombined
    ? effectiveComboAppliances.reduce((sum, app) => {
        const h = app.dailyHours ?? 4;
        const cut = Math.min(h, reductionHours);
        const newH = Math.max(0, h - cut);
        return sum + calculateMonthlyCost(calculateMonthlyEnergyKwh(app.signatureWatts, newH), rate);
      }, 0)
    : calculateMonthlyCost(calculateMonthlyEnergyKwh(netWatts, newDailyHours), rate);

  const newMonthlyKwh = isCombined
    ? effectiveComboAppliances.reduce((sum, app) => {
        const h = app.dailyHours ?? 4;
        const cut = Math.min(h, reductionHours);
        const newH = Math.max(0, h - cut);
        return sum + calculateMonthlyEnergyKwh(app.signatureWatts, newH);
      }, 0)
    : calculateMonthlyEnergyKwh(netWatts, newDailyHours);

  const savedMonthlyKwh = Math.max(0, projectedMonthlyKwh - newMonthlyKwh);
  const savedMonthlyCost = Math.max(0, projectedMonthlyCost - newMonthlyCost);

  // Daily, Weekly, and Monthly cost share breakdown across all calibrated appliances
  const applianceBreakdown = useMemo(() => {
    return appliances.map((app) => {
      const appHours = Number(app.dailyHours) || 4;
      const sigWatts = Number(app.signatureWatts) || 0;
      const appDailyKwh = (sigWatts * appHours) / 1000;
      const appDailyCost = appDailyKwh * rate;
      const appWeeklyCost = appDailyCost * 7;
      const monthlyKwh = calculateMonthlyEnergyKwh(sigWatts, appHours);
      const monthlyCost = calculateMonthlyCost(monthlyKwh, rate);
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
  const totalAppliancesMonthlyCost = applianceBreakdown.reduce((s, a) => s + a.monthlyCost, 0);
  const totalAppliancesMonthlyKwh = applianceBreakdown.reduce((s, a) => s + a.monthlyKwh, 0);
  const totalSeverity = getMonthlyCostSeverity(totalAppliancesMonthlyCost);

  // Household Monthly Budget Tracker Metrics
  const targetBudget = monthlyBudget > 0 ? monthlyBudget : 500;
  const currentTotalMonthly = totalAppliancesMonthlyCost > 0 ? totalAppliancesMonthlyCost : projectedMonthlyCost;
  const budgetPct = Math.round((currentTotalMonthly / targetBudget) * 100);
  const isBudgetExceeded = currentTotalMonthly > targetBudget;
  const budgetDiff = Math.abs(currentTotalMonthly - targetBudget);

  return (
    <div id="panel-analysis" role="tabpanel" aria-labelledby="tab-analysis" className="w-full px-2.5 sm:px-6 lg:px-8 py-2.5 sm:py-4 flex flex-col gap-2.5 sm:gap-4">
      <div className="flex flex-col gap-2.5 sm:gap-4 print-hide">
        {/* ====================================================================
            Appliance Quick-Picker Bar
            ==================================================================== */}
      <section
        className={`bento-card p-2.5 sm:p-3.5 flex flex-col gap-2 sm:gap-2.5 transition-all ${
          isApplianceMenuOpen || isComboFilterOpen ? "relative z-30" : "relative z-10"
        }`}
        aria-label="Select appliance to analyze"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] shrink-0">
              Analyzing Load:
            </span>
            <div className="horizon-switcher w-full sm:w-auto" role="group" aria-label="Appliance selector">
              {appliances.length >= 2 && (
                <button
                  type="button"
                  aria-pressed={isCombined}
                  onClick={() => {
                    setSelectedId("combined");
                    setIsApplianceMenuOpen(false);
                    setIsComboFilterOpen(false);
                  }}
                  className={`horizon-tab ${isCombined ? "active" : ""} inline-flex items-center gap-1.5`}
                >
                  <ZapIcon size={12} className="text-amber-400 shrink-0" />
                  <span>Combined ({effectiveComboAppliances.length})</span>
                </button>
              )}

              {/* Scalable Single Appliance Dropdown Menu */}
              {appliances.length > 0 && (
                <div className="relative" ref={applianceMenuRef}>
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isApplianceMenuOpen}
                    onClick={() => {
                      setIsApplianceMenuOpen(!isApplianceMenuOpen);
                      setIsComboFilterOpen(false);
                    }}
                    className={`horizon-tab ${!isCombined && selectedId !== "live" && selectedAppliance ? "active" : ""} inline-flex items-center gap-1.5`}
                  >
                    {selectedAppliance ? (
                      <>
                        {getApplianceIcon(selectedAppliance.name, 12, "", selectedAppliance.category)}
                        <span className="truncate max-w-[120px] sm:max-w-[180px]">{selectedAppliance.name}</span>
                        <span className="text-xs font-mono text-sky-500 dark:text-sky-400 font-bold hidden xs:inline">
                          ({formatWatts(selectedAppliance.signatureWatts)})
                        </span>
                      </>
                    ) : (
                      <>
                        <SlidersIcon size={12} className="shrink-0" />
                        <span>Single Device</span>
                      </>
                    )}
                    <ChevronDownIcon
                      size={11}
                      className={`transition-transform duration-200 shrink-0 ${isApplianceMenuOpen ? "rotate-180 text-sky-400" : "text-[var(--text-muted)]"}`}
                    />
                  </button>

                  {/* Appliance Popover Dropdown Menu */}
                  {isApplianceMenuOpen && (
                    <div className="absolute left-0 top-full mt-1.5 z-50 w-[calc(100vw-36px)] max-w-xs sm:max-w-none sm:w-88 rounded-xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl p-2.5 backdrop-blur-xl animate-fade-in font-sans">
                      <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[var(--border)] px-1">
                        <span className="text-xs font-semibold text-[var(--text-heading)]">
                          Select Appliance ({appliances.length})
                        </span>
                        <span className="text-xs font-mono font-bold text-[var(--text-muted)]">
                          Appliance Power
                        </span>
                      </div>

                      {appliances.length > 3 && (
                        <div className="mb-2 px-0.5">
                          <input
                            type="text"
                            placeholder="Search calibrated appliances..."
                            value={applianceSearchQuery}
                            onChange={(e) => setApplianceSearchQuery(e.target.value)}
                            className="form-input text-xs w-full py-1.5 px-2.5 rounded-lg font-mono"
                            autoFocus
                          />
                        </div>
                      )}

                      <div className="max-h-64 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                        {filteredAppliances.length === 0 ? (
                          <div className="py-4 text-center text-xs text-[var(--text-muted)] font-mono">
                            No matching appliances found
                          </div>
                        ) : (
                          filteredAppliances.map((app) => {
                            const isSelected = selectedId === app.id;
                            return (
                              <button
                                key={app.id}
                                type="button"
                                onClick={() => {
                                  handleSelectAppliance(app.id);
                                  setIsApplianceMenuOpen(false);
                                }}
                                className={`w-full flex items-center justify-between p-2 rounded-lg text-xs font-mono transition-colors text-left ${
                                  isSelected
                                    ? "bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold"
                                    : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] border border-transparent"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1 mr-3">
                                  <span className="shrink-0">{getApplianceIcon(app.name, 14, "", app.category)}</span>
                                  <span className="truncate block font-medium">{app.name}</span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 text-right">
                                  <span className="text-xs font-bold text-[var(--text-heading)]">
                                    {formatWatts(app.signatureWatts)}
                                  </span>
                                  {isSelected && <CheckIcon size={12} className="text-sky-400 ml-1 shrink-0" />}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                aria-pressed={selectedId === "live"}
                onClick={() => {
                  handleSelectAppliance("live");
                  setIsApplianceMenuOpen(false);
                  setIsComboFilterOpen(false);
                }}
                className={`horizon-tab flex items-center gap-1.5 ${selectedId === "live" ? "active" : ""}`}
                title={isPlugOffline ? "Smart plug is currently offline or unplugged" : "Stream live power readings from smart plug"}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    !isPlugOffline
                      ? "bg-emerald-500 animate-pulse"
                      : selectedId === "live"
                      ? "bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]"
                      : "bg-amber-500"
                  }`}
                />
                <span>Live Smart Plug ({formatWatts(Math.max(0, averagePower - baselineWatts))})</span>
                {isPlugOffline && (
                  <span className="horizon-tab-offline-badge">
                    Offline
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-1 sm:pt-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowPrintReport(true);
              }}
              className="btn-vercel-primary text-xs px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1.5 font-semibold shadow-sm whitespace-nowrap shrink-0"
              title="Preview executive energy summary report for defense or audit"
              aria-label="Preview Executive Report"
            >
              <FileTextIcon size={13} />
              <span><span className="hidden sm:inline">Preview Executive </span>Report</span>
            </button>
            <span className={`text-xs font-mono px-2.5 py-1 rounded-full border font-semibold whitespace-nowrap shrink-0 ${loadSeverity.badgeClass}`}>
              {formatWatts(netWatts)} · <span className="hidden sm:inline">{loadSeverity.label}</span>
              <span className="sm:hidden">{loadSeverity.label.replace("Low / Eco Draw", "Eco Draw").replace("High Power Draw", "High Draw").replace("Moderate Load", "Moderate").replace("Heavy Load", "Heavy")}</span>
            </span>
          </div>
        </div>

        {/* Compact & Scalable Combo Filter Bar */}
        {isCombined && (
          <div className="pt-1.5 border-t border-[var(--border)] w-full flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[var(--text-muted)]">Included in Combo:</span>
              <span className="px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/30 font-semibold text-[11px] sm:text-xs">
                {selectedComboIds.length} of {appliances.length} appliances active
              </span>
              <span className="text-[var(--text-dim)] hidden sm:inline text-[11px]">
                (~{formatWatts(comboSummary.totalWatts)} total combined power)
              </span>
            </div>

            {/* Customize Combo Dropdown */}
            <div className="relative" ref={comboFilterRef}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={isComboFilterOpen}
                onClick={() => {
                  setIsComboFilterOpen(!isComboFilterOpen);
                  setIsApplianceMenuOpen(false);
                }}
                className="btn-vercel-secondary text-xs px-2 py-0.5 inline-flex items-center gap-1.5 font-semibold"
              >
                <SlidersIcon size={12} className="text-sky-400" />
                <span>Customize Combo ({selectedComboIds.length}/{appliances.length})</span>
                <ChevronDownIcon
                  size={11}
                  className={`transition-transform duration-200 ${isComboFilterOpen ? "rotate-180" : ""}`}
                />
              </button>

              {/* Combo Filter Popover Checklist */}
              {isComboFilterOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-[calc(100vw-36px)] max-w-xs sm:max-w-none sm:w-80 rounded-xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl p-2 backdrop-blur-xl animate-fade-in font-sans">
                  <div className="flex items-center justify-between pb-2 mb-1.5 border-b border-[var(--border)] px-1.5">
                    <span className="text-xs font-semibold text-[var(--text-heading)]">
                      Active Contributing Devices
                    </span>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      {selectedComboIds.length < appliances.length ? (
                        <button
                          type="button"
                          onClick={() => setSelectedComboIds(appliances.map((a) => a.id))}
                          className="text-sky-400 hover:underline"
                        >
                          Select All
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedComboIds(appliances.length > 0 ? [appliances[0].id] : [])}
                          className="text-sky-400 hover:underline"
                        >
                          Clear (Keep 1)
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                    {appliances.map((app) => {
                      const isChecked = selectedComboIds.includes(app.id);
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => {
                            if (isChecked && selectedComboIds.length <= 1) return; // Keep at least one
                            setSelectedComboIds((prev) =>
                              isChecked ? prev.filter((id) => id !== app.id) : [...prev, app.id]
                            );
                          }}
                          className={`w-full flex items-center justify-between p-2 rounded-lg text-xs font-mono transition-colors text-left ${
                            isChecked
                              ? "bg-sky-500/10 text-sky-400 border border-sky-500/25 font-semibold"
                              : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] border border-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate pr-2">
                            {getApplianceIcon(app.name, 14, "", app.category)}
                            <span className="truncate">{app.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs font-mono font-bold">{formatWatts(app.signatureWatts)}</span>
                            {isChecked && <CheckIcon size={12} className="text-sky-400 ml-1" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Mobile-Only Instant KPI Summary Strip (Zero Clutter Glance) */}
      <div className="sm:hidden grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] font-mono text-center shadow-sm" aria-label="Mobile energy summary glance">
        <div className="p-1">
          <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block font-semibold">Projected</span>
          <strong className="text-xs font-bold text-[var(--text-heading)] block mt-0.5 truncate">{formatPhp(projectedMonthlyCost)}</strong>
          <span className="text-[9.5px] text-[var(--text-muted)] block">/ month</span>
        </div>
        <div className="p-1 border-x border-[var(--border)]">
          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block font-bold">You Save</span>
          <strong className="text-xs font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5 truncate">+{formatPhp(savedMonthlyCost)}</strong>
          <span className="text-[9.5px] text-emerald-700 dark:text-emerald-300 block">/ month</span>
        </div>
        <div className="p-1">
          <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider block font-semibold">Budget</span>
          <strong className={`text-xs font-bold block mt-0.5 truncate ${isBudgetExceeded ? "text-red-500" : budgetPct > 80 ? "text-amber-500" : "text-emerald-500"}`}>
            {budgetPct}%
          </strong>
          <span className="text-[9.5px] text-[var(--text-muted)] block truncate">{isBudgetExceeded ? "Over Budget" : "On Track"}</span>
        </div>
      </div>

      {/* ====================================================================
          Household Monthly Electricity Budget Progress Bar
          ==================================================================== */}
      <section className="bento-card p-2.5 sm:p-3.5 flex flex-col gap-2 sm:gap-2.5 relative z-10" aria-label="Monthly electricity budget progress">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className={`w-2.5 h-2.5 rounded-full ${isBudgetExceeded ? "bg-red-500 animate-pulse" : budgetPct > 80 ? "bg-amber-400" : "bg-emerald-400"}`} />
            <div>
              <h2 className="text-xs sm:text-sm font-semibold text-[var(--text-heading)]">
                <span className="sm:hidden">Monthly Budget Progress</span>
                <span className="hidden sm:inline">Household Monthly Electricity Budget Progress</span>
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--text-muted)]">
                <span className="sm:hidden">Projected bill vs. monthly budget</span>
                <span className="hidden sm:inline">Compare your projected bill against your monthly electricity budget</span>
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto">
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
              {isEditingBudget ? (
                <div className="flex items-center gap-1 font-mono text-xs">
                  <span>₱</span>
                  <input
                    type="number"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleBudgetSubmit();
                    }}
                    className="w-20 px-1.5 py-0.5 rounded bg-[var(--surface-card)] border border-sky-400 text-xs font-mono text-[var(--text-heading)]"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleBudgetSubmit}
                    className="btn-vercel-primary text-xs px-2 py-0.5"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetInput(String(monthlyBudget));
                      setIsEditingBudget(false);
                    }}
                    className="text-xs text-[var(--text-muted)] hover:underline"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-mono text-[var(--text-muted)]">
                    Budget: <strong className="text-[var(--text-heading)]">₱{targetBudget.toFixed(2)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingBudget(true)}
                    className="text-xs font-mono text-sky-400 hover:underline flex items-center gap-1"
                  >
                    <SlidersIcon size={11} />
                    <span>Set Budget</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quick preset chips - 5 even chips on mobile and desktop */}
            <div className="grid grid-cols-5 sm:flex sm:items-center gap-1 w-full sm:w-auto">
              {[500, 1000, 1500, 2000, 3000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetBudget(preset)}
                  className={`py-1 sm:py-0.5 px-0.5 sm:px-2 min-h-[26px] text-center rounded-md text-[10.5px] sm:text-[11px] font-mono border transition-all active:scale-95 ${
                    targetBudget === preset
                      ? "bg-sky-500/20 text-sky-400 border-sky-400/50 font-bold shadow-sm"
                      : "text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)] bg-[var(--surface)]"
                  }`}
                >
                  ₱{preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Meter progress bar */}
        <div className="space-y-1">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs font-mono">
            <div className="flex items-center justify-between sm:justify-start gap-1.5">
              <span className="text-[var(--text-muted)]">Projected Total:</span>
              <strong className={isBudgetExceeded ? "text-red-400 font-bold" : budgetPct > 80 ? "text-amber-400 font-bold" : "text-emerald-400 font-bold"}>
                ₱{currentTotalMonthly.toFixed(2)}
              </strong>
              <span className="text-[var(--text-muted)] font-normal">/ mo</span>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-1.5 text-[11px] sm:text-xs">
              <span className={`font-semibold ${isBudgetExceeded ? "text-red-400" : budgetPct > 80 ? "text-amber-400" : "text-emerald-400"}`}>
                {budgetPct}% of Budget
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className={`font-medium ${isBudgetExceeded ? "text-red-400" : budgetPct > 80 ? "text-amber-400" : "text-emerald-400"}`}>
                ₱{budgetDiff.toFixed(2)} {isBudgetExceeded ? "Over Budget" : "Under Budget"}
              </span>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-[var(--surface-card)] border border-[var(--border)] overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isBudgetExceeded
                  ? "bg-gradient-to-r from-red-500 to-rose-600"
                  : budgetPct > 80
                  ? "bg-gradient-to-r from-amber-400 to-orange-500"
                  : "bg-gradient-to-r from-emerald-500 to-teal-400"
              }`}
              style={{ width: `${Math.min(100, Math.max(3, budgetPct))}%` }}
            />
          </div>

          {isBudgetExceeded ? (
            <div className="py-1 px-2.5 rounded-md bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-[11px] sm:text-xs text-red-700 dark:text-red-300">
              <AlertCircleIcon size={13} className="text-red-400 shrink-0" />
              <span>
                <strong className="text-red-400 font-semibold mr-1">Budget Exceeded Alert:</strong>
                ₱{currentTotalMonthly.toFixed(2)} is ₱{budgetDiff.toFixed(2)} over your ₱{targetBudget.toFixed(2)} monthly budget. Use savings simulator below to trim runtime.
              </span>
            </div>
          ) : (
            <p className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5 font-medium py-0.5">
              <CheckIcon size={12} className="text-emerald-400 shrink-0" />
              <span>
                Household spending is on track to stay within your ₱{targetBudget.toFixed(2)} monthly budget.
              </span>
            </p>
          )}
        </div>
      </section>

      {/* Multi-Appliance Prompt Shortcut Banner when viewing a single device */}
      {!isCombined && appliances.length >= 2 && (
        <div className="py-1.5 px-3 rounded-lg bg-sky-500/10 border border-sky-500/25 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
            <span>
              You have <strong className="text-[var(--text-heading)]">{appliances.length} calibrated appliances</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedId("combined")}
            className="btn-vercel-secondary text-xs px-2.5 py-0.5 font-semibold inline-flex items-center gap-1.5"
          >
            <ZapIcon size={12} className="text-amber-400 shrink-0" />
            <span>View Combined Appliances ({appliances.length}) →</span>
          </button>
        </div>
      )}

      {/* ====================================================================
          Main 2-Card Row: Electric Bill Forecast & Lower Your Bill
          ==================================================================== */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-4">
        {/* Card 1 (Left): Electric Bill Forecast */}
        <div className="bento-card card-accent-cyan col-span-1 md:col-span-1 lg:col-span-6 p-2.5 sm:p-4 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
              <div>
                <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[var(--text-heading)]">
                  {isCombined ? "Combined Electric Bill Forecast" : "Electric Bill Forecast"}
                </h1>
                <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                  {isCombined
                    ? `Combined cost awareness for ${effectiveComboAppliances.length} calibrated appliances`
                    : `Daily, weekly, and monthly cost awareness for ${selectedAppliance ? selectedAppliance.name : "Current Smart Plug Load"}`}
                </p>
              </div>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-heading)] font-semibold">
                {isCombined ? `Combined: ${netWatts.toFixed(1)} Watts` : `Appliance Power: ${netWatts.toFixed(1)} Watts`}
              </span>
            </div>

            {/* Contextual Warning Banner if Live Smart Plug is selected while unplugged/offline */}
            {selectedId === "live" && isPlugOffline && (
              <div className="p-2 sm:p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 animate-fade-in mb-2.5">
                <AlertTriangleIcon size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-semibold text-amber-900 dark:text-amber-300">
                    Smart Plug Offline or Unplugged (0.0 W)
                  </strong>
                  <span className="text-[var(--text-muted)] mt-0.5 block text-[11px]">
                    WattWatch is not receiving live electricity data. Plug your smart meter into an active wall outlet to view real-time appliance consumption.
                  </span>
                </div>
              </div>
            )}

            {/* If Single: Show daily hours slider */}
            {!isCombined && (
              <div className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] mb-2">
                <div className="flex justify-between items-center mb-1">
                  <label htmlFor="daily-hours-slider" className="text-xs font-mono uppercase text-[var(--text-muted)]">
                    Assumed Daily Operating Hours
                  </label>
                  <span className="text-xs sm:text-sm font-mono font-bold text-[var(--text-heading)]">
                    {hours} hours / day
                  </span>
                </div>
                <input
                  id="daily-hours-slider"
                  type="range"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={hours}
                  onChange={(e) => handleHoursSliderChange(parseFloat(e.target.value) || 1)}
                  className="analysis-slider w-full cursor-pointer h-1.5"
                  style={{
                    "--slider-pct": `${Math.min(100, Math.max(0, ((hours - 0.5) / (24 - 0.5)) * 100))}%`
                  } as React.CSSProperties}
                  aria-label="Assumed Daily Operating Hours"
                />
                <div className="flex justify-between items-center text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 px-0.5 mt-0.5">
                  <span>0.5h (Min)</span>
                  <span>12h (Half-Day)</span>
                  <span>24h (Max)</span>
                </div>
              </div>
            )}

            {/* 4 Clear Forecast Boxes (Day, Week, Month, Year) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 mb-2 font-mono">
              <div className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[11px] uppercase font-bold text-slate-700 dark:text-slate-300 tracking-wider mb-0.5">
                  Per Day
                </div>
                <div className="text-sm sm:text-base font-bold text-[var(--text-heading)]">
                  {formatPhp(dailyCost)}
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-heading)] mt-0.5">
                  {formatKwh(dailyKwh, 1)}/d
                </div>
              </div>

              <div className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[11px] uppercase font-bold text-slate-700 dark:text-slate-300 tracking-wider mb-0.5">
                  Per Week
                </div>
                <div className="text-sm sm:text-base font-bold text-[var(--text-heading)]">
                  {formatPhp(weeklyCost)}
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-heading)] mt-0.5">
                  {formatKwh(weeklyKwh, 1)}/wk
                </div>
              </div>

              <div className={`p-2 sm:p-2.5 rounded-lg border ${monthlySeverity.boxClass}`}>
                <div className="text-[11px] uppercase font-bold text-slate-700 dark:text-slate-300 tracking-wider mb-0.5">
                  Per Month
                </div>
                <div className={`text-sm sm:text-base font-bold ${monthlySeverity.textClass}`}>
                  {formatPhp(projectedMonthlyCost)}
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-heading)] mt-0.5">
                  {formatKwh(projectedMonthlyKwh, 1)}/mo
                </div>
              </div>

              <div className={`p-2 sm:p-2.5 rounded-lg border ${monthlySeverity.boxClass}`}>
                <div className="text-[11px] uppercase font-bold text-slate-700 dark:text-slate-300 tracking-wider mb-0.5">
                  Per Year
                </div>
                <div className={`text-sm sm:text-base font-bold ${monthlySeverity.textClass}`}>
                  {formatPhp(annualCost)}
                </div>
                <div className="text-[11px] font-semibold text-[var(--text-heading)] mt-0.5">
                  {formatKwh(projectedMonthlyKwh * 12, 0)}/yr
                </div>
              </div>
            </div>

            {/* Compact Tariff Rate Input + Regional Quick-Presets */}
            <div
              id="tariff-rate-container"
              className={`p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border transition-all duration-300 space-y-1.5 ${
                isTariffFocused
                  ? "border-sky-500 ring-4 ring-sky-500/30 shadow-xl shadow-sky-500/20"
                  : "border-[var(--border)]"
              }`}
            >
              {isTariffFocused && (
                <div className="p-2 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-800 dark:text-sky-200 text-xs flex items-center justify-between gap-2 animate-fade-in font-medium">
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center font-bold text-xs shrink-0">
                      1
                    </div>
                    <span>
                      <strong>Step 1:</strong> Type your local rate or choose a preset below, then click <strong>Save Rate</strong>.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTariffFocused(false);
                      onClearFocusTarget?.();
                    }}
                    className="text-sky-600 dark:text-sky-300 hover:opacity-80 p-0.5"
                    aria-label="Dismiss guide"
                  >
                    <XIcon size={13} />
                  </button>
                </div>
              )}

              {/* On mobile: if not editing, show a clean summarized 1-line strip */}
              {!isTariffFocused && !isMobileRateEditorOpen && (
                <div className="sm:hidden flex items-center justify-between py-0.5 text-xs font-mono">
                  <span className="text-[var(--text-muted)]">
                    Tariff Rate: <strong className="text-[var(--text-heading)]">₱{rate.toFixed(2)}/kWh</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMobileRateEditorOpen(true)}
                    className="text-xs font-mono text-sky-500 dark:text-sky-400 font-semibold hover:underline"
                  >
                    Edit Rate →
                  </button>
                </div>
              )}

              <div className={`${!isTariffFocused && !isMobileRateEditorOpen ? "hidden sm:block" : "block"} space-y-1.5`}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center justify-between w-full sm:w-auto">
                    <label htmlFor="tariff-rate-input" className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                      Tariff Rate (₱/kWh)
                    </label>
                    {!isTariffFocused && isMobileRateEditorOpen && (
                      <button
                        type="button"
                        onClick={() => setIsMobileRateEditorOpen(false)}
                        className="sm:hidden text-xs text-[var(--text-muted)] hover:underline"
                      >
                        Collapse
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 w-full sm:w-auto">
                    <div className="relative flex items-center">
                      <span className="absolute left-2.5 text-xs font-mono text-[var(--text-muted)] select-none">₱</span>
                      <input
                        id="tariff-rate-input"
                        type="text"
                        inputMode="decimal"
                        placeholder="14.83"
                        className="form-input text-xs font-mono w-24 sm:w-28 pl-6 pr-2 py-0.5 h-7 rounded-md"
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
                      className="btn-vercel-primary text-xs px-2 h-7 min-h-0 shrink-0 font-semibold"
                    >
                      Save Rate →
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border)] leading-relaxed">
                  Enter your electricity tariff rate in ₱/kWh (found on your electric bill or room submeter).
                </p>
              </div>
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono text-[var(--text-muted)]">
            <span>Smart plug idle power deducted: -{formatWatts(baselineWatts)}</span>
            <span>Active rate: ₱{rate.toFixed(2)}/kWh</span>
          </div>
        </div>

        {/* Card 2 (Right): Lower Your Bill · Savings Simulator (Green = True Savings!) */}
        <div
          id="savings-simulator-card"
          className={`bento-card card-accent-emerald col-span-1 md:col-span-1 lg:col-span-6 p-2.5 sm:p-4 flex flex-col justify-between transition-all duration-300 ${
            isSimulatorFocused
              ? "border-emerald-500 ring-4 ring-emerald-500/30 shadow-xl shadow-emerald-500/20"
              : ""
          }`}
        >
          <div>
            {isSimulatorFocused && (
              <div className="mb-2 p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between gap-2 animate-fade-in font-medium">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                    4
                  </div>
                  <span>
                    <strong>Step 4:</strong> Drag the slider below to simulate how reducing operating hours lowers your monthly bill.
                  </span>
                </div>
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
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-sm sm:text-base">
                <TrendingDownIcon size={16} />
                <span>{isCombined ? "Lower Your Combined Bill" : "Lower Your Bill"}</span>
              </div>
              <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                Savings Simulator
              </span>
            </div>

            {/* 1. Turn Off Earlier Slider */}
            <div className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] mb-2">
              <div className="flex flex-wrap items-center justify-between text-xs font-mono mb-1 gap-1">
                <label htmlFor="savings-cut-slider" className="text-[var(--text-muted)] uppercase">
                  {isCombined ? "Turn off this combo earlier by:" : "Turn off earlier by:"}
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[var(--text-heading)] font-bold text-xs sm:text-sm">
                    {effectiveCut} hrs / day
                  </span>
                  {!isCombined && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full inline-flex items-center gap-1 font-mono">
                      <span>New:</span>
                      <strong>{newDailyHours.toFixed(1)} hrs / day</strong>
                    </span>
                  )}
                </div>
              </div>
              <input
                id="savings-cut-slider"
                type="range"
                min="0.5"
                max={isCombined ? 12 : Math.max(0.5, hours)}
                step="0.5"
                value={effectiveCut}
                onChange={(e) => setReductionHours(parseFloat(e.target.value) || 0.5)}
                className="analysis-slider w-full cursor-pointer h-1.5"
                style={{
                  "--slider-pct": `${Math.min(
                    100,
                    Math.max(
                      0,
                      ((effectiveCut - 0.5) /
                        (Math.max(1, isCombined ? 12 : Math.max(0.5, hours)) - 0.5)) *
                        100
                    )
                  )}%`
                } as React.CSSProperties}
                aria-label="Hours to reduce daily usage"
              />
              <div className="flex justify-between items-center text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 px-0.5 mt-0.5">
                <span>0.5h (Light Cut)</span>
                <span>{(((isCombined ? 12 : Math.max(0.5, hours)) + 0.5) / 2).toFixed(1)}h</span>
                <span>{isCombined ? 12 : Math.max(0.5, hours)}h (Max Cut)</span>
              </div>
            </div>

            {/* 2. Before -> After Financial Comparison */}
            <div className="space-y-2">
              <div className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between font-mono text-xs">
                <div>
                  <span className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider block">
                    {isCombined ? "Current Combined Bill" : "Current Monthly Bill"}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-[var(--text-dim)] line-through block">
                    {formatPhp(projectedMonthlyCost)}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 block">
                    {isCombined ? `Avg ${comboSummary.averageHours.toFixed(1)} hrs / day` : `${hours.toFixed(1)} hrs / day`}
                  </span>
                </div>
                <div className="text-center px-1.5">
                  <span className="text-xs text-sky-400 font-bold">→</span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider block">
                    {isCombined ? "New Combined Bill" : "New Monthly Bill"}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-[var(--text-heading)] block">
                    {formatPhp(newMonthlyCost)} / mo
                  </span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5 block">
                    {isCombined
                      ? `Avg ${Math.max(0, comboSummary.averageHours - effectiveCut).toFixed(1)} hrs / day`
                      : `${newDailyHours.toFixed(1)} hrs / day (-${effectiveCut.toFixed(1)}h)`}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between p-2.5 sm:p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                <div>
                  <span className="text-[11px] font-mono uppercase text-emerald-800 dark:text-emerald-300 font-bold tracking-wider block">
                    You Save Every Month
                  </span>
                  <span className="text-xl sm:text-2xl font-mono font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                    +{formatPhp(savedMonthlyCost)}
                  </span>
                  <span className="text-[11px] font-mono text-emerald-800 dark:text-emerald-300 font-bold block mt-0.5">
                    +{formatPhp(savedMonthlyCost * 12)} / year
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-mono uppercase text-[var(--text-muted)] font-bold tracking-wider block">
                    Saved Electricity
                  </span>
                  <span className="text-sm sm:text-base font-mono font-bold text-[var(--text-heading)] block mt-0.5">
                    {formatKwh(savedMonthlyKwh, 1)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-2.5 pt-2 border-t border-[var(--border)] leading-relaxed">
            <strong className="text-[var(--text-heading)]">Tip:</strong>{" "}
            {isCombined ? (
              <>
                Cutting runtime on this combination of {effectiveComboAppliances.length} appliances by {effectiveCut} hrs saves{" "}
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatPhp(savedMonthlyCost * 12)}</strong> per year.
              </>
            ) : (
              <>
                Trimming <strong className="text-[var(--text-heading)]">{selectedAppliance?.name || "appliance"}</strong> daily usage from{" "}
                <strong className="font-mono">{hours.toFixed(1)}h</strong> down to{" "}
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{newDailyHours.toFixed(1)} hrs / day</strong> saves{" "}
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatPhp(savedMonthlyCost)}</strong> every month (
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatPhp(savedMonthlyCost * 12)}</strong> / year).
              </>
            )}
          </p>
        </div>
      </section>

      {/* ====================================================================
          Lower Balanced Grid: Appliance Cost Breakdown (Left) + Smart Combo Energy Tips (Right)
          ==================================================================== */}
      {applianceBreakdown.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-4 items-stretch" aria-label="Appliance cost breakdown and energy saving recommendations">
          {/* Column 1: Cost Breakdown by Calibrated Appliance */}
          <div
            className={`bento-card p-2.5 sm:p-4 flex flex-col justify-between h-full ${
              activeTips.length > 0 ? "col-span-1 md:col-span-6 lg:col-span-7" : "col-span-1 md:col-span-12 lg:col-span-12"
            }`}
            aria-label="Monthly bill share by appliance"
          >
            <div className="flex flex-col h-full justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 border-b border-[var(--border)] pb-2">
                  <div>
                    <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--text-heading)]">
                      Cost Breakdown by Calibrated Appliance
                    </h2>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Click any appliance below to focus its runtime and calculate savings
                    </p>
                  </div>
                  <span className={`text-xs sm:text-sm font-mono font-bold ${totalSeverity.textClass}`}>
                    Total: {formatPhp(totalAppliancesMonthlyCost)}/mo
                  </span>
                </div>

                <div className="space-y-1.5 pr-0.5">
                  {(isBreakdownExpanded ? applianceBreakdown : applianceBreakdown.slice(0, 3)).map((item) => {
                    const sharePct =
                      totalAppliancesMonthlyCost > 0
                        ? (item.monthlyCost / totalAppliancesMonthlyCost) * 100
                        : 0;
                    const isSelected = selectedId === item.id;
                    const itemSeverity = getMonthlyCostSeverity(item.monthlyCost);
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        aria-label={`Select ${item.name}, ${formatPhp(item.monthlyCost)} per month (${sharePct.toFixed(0)}% of bill)`}
                        onClick={() => handleSelectAppliance(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSelectAppliance(item.id);
                          }
                        }}
                        className={`p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border cursor-pointer transition-colors ${
                          isSelected
                            ? "border-[var(--border-active)] bg-[var(--surface-hover)]"
                            : "border-[var(--border)] hover:border-[var(--border-hover)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <div className="flex items-center gap-1.5 truncate">
                            {getApplianceIcon(item.name, 13, itemSeverity.textClass, item.category)}
                            <strong className="text-xs font-semibold text-[var(--text-heading)] truncate">
                              {item.name}
                            </strong>
                            <span className="text-[11px] font-mono font-medium text-slate-700 dark:text-slate-300 hidden sm:inline">
                              ({formatWatts(item.signatureWatts)} · {item.appHours}h/d)
                            </span>
                            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full border ${itemSeverity.badgeClass} hidden xs:inline`}>
                              {itemSeverity.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-mono shrink-0">
                            <span className="text-[var(--text-muted)] hidden md:inline">{formatPhp(item.appDailyCost)}/d ·</span>
                            <strong className={`text-xs sm:text-sm ${itemSeverity.textClass}`}>{formatPhp(item.monthlyCost)}/mo</strong>
                            {onEditAppliance && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingAppliance(item);
                                }}
                                className="p-1 rounded text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors ml-0.5"
                                title={`Edit ${item.name} category or profile`}
                                aria-label={`Edit ${item.name}`}
                              >
                                <EditIcon size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="progress-track h-1">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.max(4, sharePct)}%`,
                              backgroundColor: itemSeverity.color
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scalable Multi-Appliance Expand/Collapse Banner */}
              {applianceBreakdown.length > 3 && (
                <button
                  type="button"
                  onClick={() => setIsBreakdownExpanded((prev) => !prev)}
                  className="w-full mt-2 py-1.5 px-2.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors shadow-sm"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                    <span className="truncate">
                      {isBreakdownExpanded
                        ? "Showing all calibrated appliances"
                        : `+ ${applianceBreakdown.length - 3} other ${applianceBreakdown.length - 3 === 1 ? "appliance" : "appliances"} (${formatPhp(
                            applianceBreakdown.slice(3).reduce((sum, item) => sum + item.monthlyCost, 0)
                          )}/mo)`}
                    </span>
                  </div>
                  <span className="text-sky-600 dark:text-sky-400 font-semibold hover:underline shrink-0 ml-2">
                    {isBreakdownExpanded ? "Show Top Cost Drivers ↑" : `View All (${applianceBreakdown.length}) ↓`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Column 2: Energy-Saving Tips (rendered in both combined and single-appliance mode) */}
          {activeTips.length > 0 && (
            <div
              className="bento-card card-accent-cyan col-span-1 md:col-span-6 lg:col-span-5 p-2.5 sm:p-4 flex flex-col justify-between h-full"
              aria-label="Smart energy-saving tips"
            >
              <div className="flex flex-col h-full justify-between">
                <div>
                  <div className="flex items-center justify-between gap-1.5 mb-2 border-b border-[var(--border)] pb-2">
                    <div className="flex items-center gap-1.5">
                      <div className="w-6 h-6 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0">
                        <SlidersIcon size={13} />
                      </div>
                      <div>
                        <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--text-heading)]">
                          {isCombined
                            ? "Smart Combo Energy-Saving Tips"
                            : `Saving Tips for ${selectedAppliance?.name || "This Device"}`}
                        </h2>
                        <span className="text-[11px] text-[var(--text-muted)] block">
                          {isCombined
                            ? "Actionable recommendations for active combination"
                            : "Practical, friendly ways to lower your electricity bill"}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold shrink-0">
                      {activeTips.length} Tips
                    </span>
                  </div>

                  <div className="max-h-none lg:max-h-[300px] lg:overflow-y-auto space-y-1.5 pr-0.5 custom-scrollbar">
                    {/* On mobile (< lg), show 1 tip unless expanded */}
                    {(isTipsExpanded ? activeTips : activeTips.slice(0, 1)).map((tip) => (
                      <div
                        key={tip.id}
                        className="p-2 sm:p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] space-y-1 hover:border-[var(--border-hover)] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                          <span className="font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold">
                            {tip.categoryBadge}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            {tip.impactBadge}
                          </span>
                        </div>
                        <h3 className="text-xs sm:text-sm font-semibold text-[var(--text-heading)]">
                          {tip.title}
                        </h3>
                        <p className="text-[11px] sm:text-xs text-[var(--text-muted)] leading-relaxed">
                          {tip.description}
                        </p>
                        <p className="text-[11px] sm:text-xs text-[var(--text-heading)] leading-relaxed pt-1 border-t border-[var(--border-subtle)]">
                          <strong className="text-sky-600 dark:text-sky-400 font-semibold">Action: </strong>
                          {tip.actionableStep}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Mobile Tip Expansion Toggle (< lg) */}
                  {activeTips.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setIsTipsExpanded((prev) => !prev)}
                      className="w-full lg:hidden mt-2 py-1.5 px-2.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors shadow-sm"
                    >
                      <span className="text-sky-600 dark:text-sky-400 font-semibold">
                        {isTipsExpanded ? "Show Top Recommendation Only ↑" : `+ ${activeTips.length - 1} More Recommendations ↓`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Symmetrical Bottom Summary Strip */}
                <div className="mt-2 pt-1.5 border-t border-[var(--border)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    <span>{isCombined ? "Appliance Synergy" : "Device Efficiency"}</span>
                  </span>
                  <span className="text-cyan-600 dark:text-cyan-400 font-semibold">
                    {isCombined ? `${effectiveComboAppliances.length} active devices` : (selectedAppliance?.name || "1 device")}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
      </div>

      {/* ====================================================================
          Executive Energy Audit & Defense Report Preview Modal (Print / PDF)
          ==================================================================== */}
      {showPrintReport && (
        <div
          className="dialog-backdrop modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md print-modal-backdrop"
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
            className="print-modal-window relative w-full flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Preview Toolbar (Hidden in print) */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-[var(--border)] bg-[var(--surface)] text-xs print-hide shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0">
                  <FileTextIcon size={14} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[var(--text-heading)] truncate">Executive Report Preview</span>
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                      Print-Ready
                    </span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)] font-mono block truncate">
                    A4 / Letter Format · Document Preview
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn-vercel-primary text-xs px-3 sm:px-3.5 py-1.5 inline-flex items-center gap-1.5 font-semibold"
                  title="Print report or save as PDF"
                >
                  <PrinterIcon size={14} />
                  <span className="hidden sm:inline">Print / Save as PDF</span>
                  <span className="sm:hidden">Print / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintReport(false)}
                  className="btn-vercel-ghost text-xs p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                  aria-label="Close report preview"
                  title="Close preview"
                >
                  <XIcon size={16} />
                </button>
              </div>
            </div>

            {/* Scrollable Report Content Document Sheet */}
            <div className="print-modal-content flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6 sm:gap-7">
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
                  #dot-canvas,
                  .toast-container,
                  .print-hide,
                  .luminora-ambient-glow,
                  .luminora-spotlight {
                    display: none !important;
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
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[var(--border)] print-border-light">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0 print-hide">
                      <ZapIcon size={20} />
                    </div>
                    <div>
                      <h1 id="executive-report-title" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-heading)] print-text-dark">
                        WattWatch Executive Energy Report
                      </h1>
                      <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 print-text-dark">
                        Appliance Electricity Audit &amp; Energy Conservation Report
                      </p>
                    </div>
                  </div>

                  {/* Metadata Chips Strip */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-700 dark:text-slate-200 print-bg-light print-border-light print-text-dark">
                      <ClockIcon size={13} className="text-slate-500 dark:text-slate-400 print-hide" />
                      <span className="text-slate-500 dark:text-slate-400 font-normal">Audit Date:</span>
                      <strong className="font-semibold text-slate-900 dark:text-slate-100 print-text-dark">
                        {new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                      </strong>
                    </span>

                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-700 dark:text-slate-200 print-bg-light print-border-light print-text-dark">
                      <span className="text-slate-500 dark:text-slate-400 font-normal">Device Node:</span>
                      <strong className="font-semibold text-sky-600 dark:text-sky-400 print-text-dark">smart-wire-01</strong>
                    </span>

                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-700 dark:text-slate-200 print-bg-light print-border-light print-text-dark">
                      <span className="text-slate-500 dark:text-slate-400 font-normal">Tariff:</span>
                      <strong className="font-semibold text-slate-900 dark:text-slate-100 print-text-dark">₱{rate.toFixed(2)}/kWh</strong>
                    </span>

                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 print-bg-light print-border-light print-text-dark">
                      <CheckIcon size={13} className="text-emerald-500 print-hide" />
                      <span className="font-normal text-emerald-800 dark:text-emerald-200">Plug Zero-Out:</span>
                      <strong className="font-semibold">-{formatWatts(baselineWatts)}</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 print-bg-light print-border-light print-text-dark">
                    <ShieldCheckIcon size={14} className="text-emerald-500 print-hide" />
                    <span>Verified Real-Time Readings</span>
                  </span>
                </div>
              </div>

              {/* Executive KPI Summary Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
                <div className="p-4 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs uppercase font-mono font-bold tracking-wider text-slate-700 dark:text-slate-300 print-text-dark">
                      Tracked Appliances
                    </span>
                    <span className="w-2 h-2 rounded-full bg-sky-400 print-hide" />
                  </div>
                  <div className="mt-2">
                    <strong className="text-2xl font-bold text-[var(--text-heading)] print-text-dark block">
                      {appliances.length}
                    </strong>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 print-text-dark mt-0.5 block">
                      Active Calibrated Profiles
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs uppercase font-mono font-bold tracking-wider text-slate-700 dark:text-slate-300 print-text-dark">
                      Monthly Energy
                    </span>
                    <span className="w-2 h-2 rounded-full bg-amber-400 print-hide" />
                  </div>
                  <div className="mt-2">
                    <strong className="text-2xl font-bold text-[var(--text-heading)] print-text-dark block">
                      {formatKwh(totalAppliancesMonthlyCost > 0 ? (totalAppliancesMonthlyCost / rate) : projectedMonthlyKwh, 1)}
                    </strong>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 print-text-dark mt-0.5 block">
                      Projected Consumption
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs uppercase font-mono font-bold tracking-wider text-slate-700 dark:text-slate-300 print-text-dark">
                      Projected Bill
                    </span>
                    <span className="w-2 h-2 rounded-full bg-sky-500 print-hide" />
                  </div>
                  <div className="mt-2">
                    <strong className="text-2xl font-bold text-sky-600 dark:text-sky-400 print-text-dark block">
                      {formatPhp(totalAppliancesMonthlyCost > 0 ? totalAppliancesMonthlyCost : projectedMonthlyCost)}
                    </strong>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 print-text-dark mt-0.5 block">
                      Monthly Estimate (@ ₱{rate.toFixed(2)})
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs uppercase font-mono font-bold tracking-wider text-slate-700 dark:text-slate-300 print-text-dark">
                      Monthly Budget
                    </span>
                    <span className={`w-2 h-2 rounded-full ${isBudgetExceeded ? "bg-red-400" : "bg-emerald-400"} print-hide`} />
                  </div>
                  <div className="mt-2">
                    <strong className={`text-2xl font-bold block ${isBudgetExceeded ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                      ₱{targetBudget.toFixed(2)}
                    </strong>
                    <span className={`text-xs font-semibold mt-0.5 block ${isBudgetExceeded ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                      {isBudgetExceeded ? `+₱${budgetDiff.toFixed(2)} Over Budget` : `-₱${budgetDiff.toFixed(2)} Within Budget`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Appliance Breakdown Audit Table */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-heading)] print-text-dark">
                      Calibrated Appliance Inventory &amp; Cost Contribution
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 print-text-dark">
                      Individual appliance power draw with smart plug idle baseline deducted
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-md bg-[var(--surface-sunken)] text-slate-700 dark:text-slate-200 border border-[var(--border)] print-bg-light print-border-light print-text-dark">
                    Net Appliance Watts Only
                  </span>
                </div>

                <div className="overflow-x-auto border border-[var(--border)] print-border-light rounded-xl">
                  <table className="w-full min-w-[620px] sm:min-w-0 text-xs">
                    <thead className="bg-[var(--surface-sunken)] print-bg-light border-b border-[var(--border)] print-border-light font-mono text-slate-700 dark:text-slate-200 print-text-dark uppercase font-bold tracking-wider">
                      <tr>
                        <th className="p-3 text-left">Appliance &amp; Load Profile</th>
                        <th className="p-3 text-right">Net Power</th>
                        <th className="p-3 text-right">Daily Runtime</th>
                        <th className="p-3 text-right">Monthly kWh</th>
                        <th className="p-3 text-right">Monthly Cost</th>
                        <th className="p-3 text-right">Share of Bill</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] print-border-light font-mono">
                      {applianceBreakdown.length > 0 ? (
                        applianceBreakdown.map((item) => {
                          const pct = totalAppliancesMonthlyCost > 0 ? (item.monthlyCost / totalAppliancesMonthlyCost) * 100 : 0;
                          return (
                            <tr key={item.id} className="hover:bg-[var(--surface-sunken)]/50 print-bg-light transition-colors">
                              <td className="p-3 text-left">
                                <div className="flex items-center gap-2 font-sans font-semibold text-[var(--text-heading)] print-text-dark">
                                  <span className="shrink-0 text-sky-600 dark:text-sky-400 print-text-dark">
                                    {getApplianceIcon(item.name, 15, "", item.category)}
                                  </span>
                                  <span className="text-sm font-semibold">{item.name}</span>
                                  {item.category && (
                                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-600 dark:text-slate-300 print-text-dark">
                                      {item.category}
                                    </span>
                                  )}
                                  {item.modes && item.modes.length > 0 && (
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 print-text-dark border border-sky-500/30 font-semibold">
                                      {item.modes.length} Modes
                                    </span>
                                  )}
                                </div>
                                {item.modes && item.modes.length > 0 && (
                                  <div className="text-xs font-mono text-slate-700 dark:text-slate-300 print-text-dark mt-1 flex flex-wrap gap-1">
                                    {item.modes.map((mode, idx) => (
                                      <span key={mode.id || idx} className="px-2 py-0.5 rounded bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light text-[11px] font-mono text-slate-800 dark:text-slate-200 print-text-dark">
                                        {mode.name}: <strong className="font-semibold">{formatWatts(mode.watts)}</strong>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 text-right font-mono font-semibold text-slate-800 dark:text-slate-100 print-text-dark">
                                {formatWatts(item.signatureWatts)}
                              </td>
                              <td className="p-3 text-right font-mono font-semibold text-slate-800 dark:text-slate-100 print-text-dark">
                                {item.appHours} hrs/day
                              </td>
                              <td className="p-3 text-right font-mono font-semibold text-slate-800 dark:text-slate-100 print-text-dark">
                                {formatKwh(item.monthlyKwh, 1)}
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-sm text-[var(--text-heading)] print-text-dark">
                                {formatPhp(item.monthlyCost)}
                              </td>
                              <td className="p-3 text-right font-mono font-bold text-sky-600 dark:text-sky-400 print-text-dark">
                                {pct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-slate-600 dark:text-slate-300 print-text-dark font-sans">
                            No calibrated appliances yet. Connect and calibrate household appliances in the Calibrate tab.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {applianceBreakdown.length > 0 && (
                      <tfoot className="bg-[var(--surface-sunken)] print-bg-light border-t-2 border-[var(--border)] print-border-light font-mono font-bold text-xs text-[var(--text-heading)] print-text-dark">
                        <tr>
                          <td className="p-3 text-left">
                            Total ({applianceBreakdown.length} {applianceBreakdown.length === 1 ? "Appliance" : "Appliances"})
                          </td>
                          <td className="p-3 text-right text-slate-500 dark:text-slate-400 print-text-dark font-normal">
                            —
                          </td>
                          <td className="p-3 text-right text-slate-500 dark:text-slate-400 print-text-dark font-normal">
                            —
                          </td>
                          <td className="p-3 text-right text-slate-900 dark:text-slate-100 print-text-dark">
                            {formatKwh(totalAppliancesMonthlyKwh, 1)}
                          </td>
                          <td className="p-3 text-right text-sm text-sky-600 dark:text-sky-400 print-text-dark">
                            {formatPhp(totalAppliancesMonthlyCost)}
                          </td>
                          <td className="p-3 text-right text-sky-600 dark:text-sky-400 print-text-dark">
                            100.0%
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              {/* Savings Synergies & Recommendations */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-heading)] print-text-dark">
                      Recommended Energy Conservation Actions
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 print-text-dark">
                      Practical operational habits tailored to your calibrated devices
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 print-text-dark">
                    Savings Synergies
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {activeTips.length > 0 ? (
                    activeTips.slice(0, 4).map((tip, idx) => (
                      <div
                        key={tip.id || idx}
                        className="p-3.5 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light flex flex-col justify-between gap-2 hover:border-[var(--border-hover)] transition-colors"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[10px] uppercase font-mono font-bold tracking-wider px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 print-border-light print-text-dark">
                              {tip.categoryBadge || "Energy Tip"}
                            </span>
                            <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 print-text-dark">
                              {tip.impactBadge}
                            </span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] print-text-dark">
                            {tip.title}
                          </h4>
                          <p className="text-xs text-slate-700 dark:text-slate-300 print-text-dark leading-relaxed">
                            {tip.description}
                          </p>
                        </div>

                        {tip.actionableStep && (
                          <div className="pt-2 border-t border-[var(--border)] print-border-light text-xs text-slate-800 dark:text-slate-200 print-text-dark leading-relaxed">
                            <strong className="text-sky-600 dark:text-sky-400 font-semibold print-text-dark">Action: </strong>
                            <span>{tip.actionableStep}</span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="col-span-2 p-4 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light text-slate-600 dark:text-slate-300 print-text-dark text-xs">
                      Calibrate two or more appliances to generate synergy tips and cross-load savings recommendations.
                    </div>
                  )}
                </div>
              </div>

              {/* Defense Integrity Verification Proof */}
              <div className="p-4 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] print-border-light pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-sky-500/15 text-sky-500 border border-sky-500/30 flex items-center justify-center shrink-0 print-hide">
                      <ShieldCheckIcon size={14} />
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] print-text-dark">
                      Smart Plug Calibration &amp; Power Deduction Integrity Proof
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 print-text-dark">
                    Academic Defense Ready
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {/* Card 1: Zero-Out Baseline Principle */}
                  <div className="p-3 rounded-lg bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--text-heading)] print-text-dark">Hardware Baseline Zero-Out</span>
                      <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400 print-text-dark">-{baselineWatts.toFixed(1)} W</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 print-text-dark leading-relaxed">
                      The internal electronics and relay coil of the smart plug consume an idle draw of <strong>{baselineWatts.toFixed(1)} W</strong>. To eliminate phantom monitor bias, this baseline is subtracted in real time from every measurement (<span className="font-mono font-semibold">P<sub>net</sub> = P<sub>raw</sub> - P<sub>baseline</sub></span>).
                    </p>
                  </div>

                  {/* Card 2: Mathematical Formulas */}
                  <div className="p-3 rounded-lg bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light space-y-1">
                    <span className="font-bold text-[var(--text-heading)] print-text-dark block">Governing Energy &amp; Cost Formulas</span>
                    <div className="font-mono text-[11px] space-y-1 text-slate-800 dark:text-slate-200 print-text-dark bg-[var(--surface-sunken)] p-2 rounded border border-[var(--border)]">
                      <div><strong className="text-sky-600 dark:text-sky-400">Energy (kWh): </strong> E = (P<sub>net</sub> × Hours × 30) / 1,000</div>
                      <div><strong className="text-emerald-600 dark:text-emerald-400">Cost (₱/mo): </strong> Cost = E(kWh) × ₱{rate.toFixed(2)}/kWh</div>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-400 print-text-dark leading-relaxed">
                  All appliance signature ratings, monthly kilowatt-hour estimates, and bill forecasts reflect 100% pure net consumption with smart plug hardware consumption eliminated. Certified for capstone defense validation against reference meters.
                </p>
              </div>

              {/* Document Sheet Footer */}
              <div className="flex flex-wrap items-center justify-between pt-4 border-t border-[var(--border)] print-border-light text-xs font-mono text-slate-600 dark:text-slate-300 print-text-dark gap-3">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 print-text-dark">WattWatch IoT Energy Monitoring System</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span>Capstone Research &amp; Appliance Energy Audit Sheet</span>
                </div>
                <div className="flex items-center gap-2.5 print-hide">
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="btn-vercel-primary text-xs px-3.5 py-1.5 inline-flex items-center gap-1.5 font-semibold"
                  >
                    <PrinterIcon size={13} />
                    <span>Print Document</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrintReport(false)}
                    className="btn-vercel-secondary text-xs px-3 py-1.5 font-medium"
                  >
                    Close Preview
                  </button>
                </div>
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
