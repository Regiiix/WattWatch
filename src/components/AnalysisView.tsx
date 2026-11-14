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
  const [mobileSection, setMobileSection] = useState<"forecast" | "simulator" | "breakdown">("forecast");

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

  const sortedAppliances = useMemo(() => {
    return [...appliances].sort((a, b) => b.signatureWatts - a.signatureWatts);
  }, [appliances]);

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
    <div id="panel-analysis" role="tabpanel" aria-labelledby="tab-analysis" className="ww-page-shell w-full px-2.5 sm:px-6 lg:px-10 xl:px-12 py-2.5 sm:py-4 flex flex-col gap-2.5 sm:gap-4">
      <div className="flex flex-col gap-2.5 sm:gap-4 print-hide">
        {/* ====================================================================
            Appliance Quick-Picker Bar
            ==================================================================== */}
      <section
        className={`bento-card p-3.5 sm:p-4.5 lg:p-5 flex flex-col gap-3 sm:gap-3.5 transition-all border border-sky-500/25 dark:border-sky-500/20 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-sky-500/[0.04] shadow-md shadow-sky-500/5 dark:shadow-sky-500/5 ${
          isApplianceMenuOpen || isComboFilterOpen ? "relative z-30" : "relative z-10"
        }`}
        aria-label="Select appliance to analyze"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <span className="text-xs sm:text-sm font-bold font-mono uppercase tracking-wider text-[var(--text-heading)] shrink-0">
              Analyzing Load:
            </span>
            <div className="relative w-full sm:w-auto" ref={applianceMenuRef}>
              <div className="horizon-switcher horizon-tabs-container w-full sm:w-auto py-0.5" role="group" aria-label="Appliance selector">
                {appliances.length >= 2 && (
                  <button
                    type="button"
                    aria-pressed={isCombined}
                    onClick={() => {
                      setSelectedId("combined");
                      setIsApplianceMenuOpen(false);
                      setIsComboFilterOpen(false);
                    }}
                    className={`horizon-tab ${isCombined ? "active" : ""} inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold`}
                  >
                    <ZapIcon size={14} className="text-amber-400 shrink-0" />
                    <span>Combined ({effectiveComboAppliances.length})</span>
                  </button>
                )}

                {/* Scalable Single Appliance Dropdown Trigger */}
                {appliances.length > 0 && (
                  <button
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
                        <span className="truncate max-w-[115px] sm:max-w-[200px]">{selectedAppliance.name}</span>
                        <span className="text-xs sm:text-sm font-mono text-sky-500 dark:text-sky-400 font-bold hidden xs:inline">
                          ({formatWatts(selectedAppliance.signatureWatts)})
                        </span>
                      </>
                    ) : (
                      <>
                        <SlidersIcon size={14} className="shrink-0" />
                        <span>Select Appliance</span>
                      </>
                    )}
                    <ChevronDownIcon
                      size={13}
                      className={`transition-transform duration-200 shrink-0 ${isApplianceMenuOpen ? "rotate-180 text-sky-400" : "text-[var(--text-muted)]"}`}
                    />
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={selectedId === "live"}
                  onClick={() => {
                    handleSelectAppliance("live");
                    setIsApplianceMenuOpen(false);
                    setIsComboFilterOpen(false);
                  }}
                  className={`horizon-tab flex items-center gap-1.5 text-xs sm:text-sm font-semibold ${selectedId === "live" ? "active" : ""}`}
                  title={isPlugOffline ? "Smart plug is currently offline or unplugged" : "Stream live power readings from smart plug"}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      !isPlugOffline
                        ? "bg-emerald-500 animate-pulse"
                        : selectedId === "live"
                        ? "bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]"
                        : "bg-amber-500"
                    }`}
                  />
                  <span>Live Smart Plug ({formatWatts(Math.max(0, averagePower - baselineWatts))})</span>
                  {isPlugOffline && (
                    <span className="horizon-tab-offline-badge text-[11px] sm:text-xs font-semibold">
                      Offline
                    </span>
                  )}
                </button>
              </div>

              {/* Appliance Popover Dropdown Menu (rendered outside scrollable tab track so never clipped) */}
              {isApplianceMenuOpen && appliances.length > 0 && (
                <div className="absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-[var(--surface-card)] border border-[var(--border)] shadow-2xl p-2 backdrop-blur-xl animate-fade-in font-sans">
                  <div className="flex items-center justify-between pb-2 mb-1.5 border-b border-[var(--border)] px-1.5">
                    <span className="text-xs font-semibold text-[var(--text-heading)]">
                      Select Appliance ({appliances.length})
                    </span>
                    <span className="text-xs font-mono font-bold text-[var(--text-muted)]">
                      Signature Load
                    </span>
                  </div>

                  <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5 custom-scrollbar" role="listbox">
                    {sortedAppliances.map((app) => {
                      const isSelected = selectedId === app.id;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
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
                            <span className="shrink-0 text-sky-400">{getApplianceIcon(app.name, 14, "", app.category)}</span>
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
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 sm:gap-2.5 w-full sm:w-auto pt-1 sm:pt-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowPrintReport(true);
              }}
              className="btn-vercel-primary text-xs sm:text-sm px-2.5 sm:px-3.5 py-1.5 sm:py-2 inline-flex items-center justify-center gap-1.5 sm:gap-2 font-semibold shadow-sm whitespace-nowrap w-full sm:w-auto shrink-0 min-w-0"
              title="Preview executive energy summary report for defense or audit"
              aria-label="Preview Executive Report"
            >
              <FileTextIcon size={14} className="shrink-0" />
              <span className="truncate"><span className="hidden sm:inline">Preview Executive </span>Report</span>
            </button>
            <span className={`text-xs sm:text-sm font-mono px-2.5 sm:px-3 py-1.5 rounded-full border font-bold whitespace-nowrap text-center shrink-0 w-full sm:w-auto truncate ${loadSeverity.badgeClass}`}>
              {formatWatts(netWatts)} · <span className="hidden sm:inline">{loadSeverity.label}</span>
              <span className="sm:hidden">{loadSeverity.label.replace("Low / Eco Draw", "Eco Draw").replace("High Power Draw", "High Draw").replace("Moderate Load", "Moderate").replace("Heavy Load", "Heavy")}</span>
            </span>
          </div>
        </div>

        {/* Compact & Scalable Combo Filter Bar */}
        {isCombined && (
          <div className="pt-2.5 border-t border-[var(--border)] w-full flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm font-mono">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-semibold text-[var(--text-muted)]">Included in Combo:</span>
              <span className="px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-500 dark:text-sky-400 border border-sky-500/30 font-bold text-xs sm:text-sm">
                {selectedComboIds.length} of {appliances.length} appliances active
              </span>
              <span className="text-[var(--text-dim)] hidden sm:inline text-xs sm:text-sm font-medium">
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
                className="btn-vercel-secondary text-xs sm:text-sm px-3 py-1.5 inline-flex items-center gap-1.5 font-semibold"
              >
                <SlidersIcon size={13} className="text-sky-400" />
                <span>Customize Combo ({selectedComboIds.length}/{appliances.length})</span>
                <ChevronDownIcon
                  size={12}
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

      {/* Mobile Section Switcher: Eliminates deep vertical stacking on small screens */}
      <nav className="mobile-analysis-tabs md:hidden" aria-label="Energy analysis sections">
        <button
          type="button"
          onClick={() => setMobileSection("forecast")}
          aria-current={mobileSection === "forecast" ? "page" : undefined}
          className={`mobile-analysis-tab ${mobileSection === "forecast" ? "active" : ""}`}
        >
          <span>Bill &amp; Budget</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileSection("simulator")}
          aria-current={mobileSection === "simulator" ? "page" : undefined}
          className={`mobile-analysis-tab ${mobileSection === "simulator" ? "active" : ""}`}
        >
          <span>Simulator</span>
        </button>
        {applianceBreakdown.length > 0 && (
          <button
            type="button"
            onClick={() => setMobileSection("breakdown")}
            aria-current={mobileSection === "breakdown" ? "page" : undefined}
            className={`mobile-analysis-tab ${mobileSection === "breakdown" ? "active" : ""}`}
          >
            <span>Breakdown ({applianceBreakdown.length})</span>
          </button>
        )}
      </nav>

      {/* ====================================================================
          Household Monthly Electricity Budget Progress Bar
          ==================================================================== */}
      <section
        className={`bento-card p-3 sm:p-5 lg:p-6 ${mobileSection === "forecast" || (mobileSection === "breakdown" && applianceBreakdown.length === 0) ? "flex" : "hidden md:flex"} flex-col gap-2.5 sm:gap-4.5 relative z-10 border border-sky-500/30 dark:border-sky-500/25 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-sky-500/[0.04] shadow-md shadow-sky-500/5 dark:shadow-sky-500/5`}
        aria-label="Monthly electricity budget progress"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`w-3.5 h-3.5 rounded-full shrink-0 ${isBudgetExceeded ? "bg-red-500 animate-pulse shadow-sm shadow-red-500/50" : budgetPct > 80 ? "bg-amber-400 shadow-sm shadow-amber-400/50" : "bg-emerald-400 shadow-sm shadow-emerald-400/50"}`} />
            <div>
              <h2 className="text-sm sm:text-base lg:text-lg font-bold text-[var(--text-heading)] tracking-tight">
                <span className="sm:hidden">Monthly Budget Progress</span>
                <span className="hidden sm:inline">Household Monthly Electricity Budget Progress</span>
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                <span className="sm:hidden">Projected bill vs. monthly budget</span>
                <span className="hidden sm:inline">Compare your projected bill against your monthly electricity budget</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            {isEditingBudget ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 sm:p-2.5 rounded-xl bg-[var(--surface-card)] border border-sky-500/50 shadow-md animate-fade-in w-full sm:w-auto">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-mono font-bold text-sky-600 dark:text-sky-400 pl-1">₱</span>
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
                    className="w-28 px-2.5 py-1.5 rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-sm font-mono font-bold text-[var(--text-heading)] focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                    placeholder="1500"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleBudgetSubmit}
                    className="btn-vercel-primary text-xs px-3.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetInput(String(monthlyBudget));
                      setIsEditingBudget(false);
                    }}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-heading)] px-2.5 py-1.5 cursor-pointer shrink-0"
                  >
                    Cancel
                  </button>
                </div>

                <div className="flex items-center gap-1 pt-2 sm:pt-0 sm:pl-2.5 sm:border-l border-[var(--border)] overflow-x-auto pb-0.5 sm:pb-0">
                  <span className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-bold mr-1 shrink-0">Quick:</span>
                  {[500, 1000, 1500, 2000, 3000, 5000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setBudgetInput(String(preset));
                        if (onBudgetChange) onBudgetChange(preset);
                        setIsEditingBudget(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer shrink-0 ${
                        Math.round(targetBudget) === preset
                          ? "bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40"
                          : "bg-[var(--surface-sunken)] hover:bg-sky-500/10 border border-[var(--border)] hover:border-sky-500/30 text-[var(--text-muted)] hover:text-sky-700 dark:hover:text-sky-300"
                      }`}
                    >
                      ₱{preset.toLocaleString("en-PH")}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingBudget(true)}
                className="group inline-flex items-center gap-2.5 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[var(--surface-sunken)] hover:bg-[var(--surface-hover)] border border-sky-500/30 hover:border-sky-500/60 transition-all shadow-xs cursor-pointer select-none"
                title="Click to change monthly electricity budget"
              >
                <span className="text-xs text-[var(--text-muted)] font-medium">Monthly Budget:</span>
                <strong className="font-mono font-extrabold text-[var(--text-heading)] tabular-nums text-sm sm:text-base">
                  ₱{targetBudget.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-600 dark:text-sky-400 group-hover:underline ml-1">
                  <SlidersIcon size={14} />
                  <span>Set Budget</span>
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Meter progress bar */}
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs sm:text-sm font-mono">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <span className="text-[var(--text-muted)] font-medium">Projected Total:</span>
              <strong className={`text-base sm:text-lg font-bold ${isBudgetExceeded ? "text-red-600 dark:text-red-400" : budgetPct > 80 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                ₱{currentTotalMonthly.toFixed(2)}
              </strong>
              <span className="text-[var(--text-muted)] font-normal">/ mo</span>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-2 text-xs sm:text-sm">
              <span className={`px-2 py-0.5 rounded-full font-bold text-xs ${
                isBudgetExceeded
                  ? "bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30"
                  : budgetPct > 80
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
              }`}>
                {budgetPct}% of Budget
              </span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className={`font-semibold ${isBudgetExceeded ? "text-red-600 dark:text-red-400" : budgetPct > 80 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                ₱{budgetDiff.toFixed(2)} {isBudgetExceeded ? "Over Budget" : "Under Budget"}
              </span>
            </div>
          </div>

          <div className="w-full h-3 sm:h-3.5 rounded-full bg-[var(--surface-sunken)] border border-[var(--border)] overflow-hidden p-0.5 shadow-inner">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isBudgetExceeded
                  ? "bg-gradient-to-r from-red-500 to-rose-600 shadow-sm shadow-red-500/50"
                  : budgetPct > 80
                  ? "bg-gradient-to-r from-amber-400 to-orange-500 shadow-sm shadow-amber-400/50"
                  : "bg-gradient-to-r from-emerald-500 to-teal-400 shadow-sm shadow-emerald-500/50"
              }`}
              style={{ width: `${Math.min(100, Math.max(3, budgetPct))}%` }}
            />
          </div>

          {isBudgetExceeded ? (
            <div className="py-2 px-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2 text-xs sm:text-sm text-red-700 dark:text-red-300">
              <AlertCircleIcon size={16} className="text-red-600 dark:text-red-400 shrink-0" />
              <span>
                <strong className="text-red-600 dark:text-red-400 font-bold mr-1">Budget Exceeded Alert:</strong>
                ₱{currentTotalMonthly.toFixed(2)} is ₱{budgetDiff.toFixed(2)} over your ₱{targetBudget.toFixed(2)} monthly budget. Use savings simulator below to trim runtime.
              </span>
            </div>
          ) : (
            <div className="py-2 px-3.5 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/5 border border-emerald-500/25 flex items-center gap-2 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 font-medium">
              <CheckIcon size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Household spending is on track to stay within your ₱{targetBudget.toFixed(2)} monthly budget.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Multi-Appliance Prompt Shortcut Banner when viewing a single device */}
      {!isCombined && appliances.length >= 2 && (
        <div className={`py-1.5 px-3 rounded-lg bg-sky-500/10 border border-sky-500/25 ${mobileSection === "forecast" || (mobileSection === "breakdown" && applianceBreakdown.length === 0) ? "flex" : "hidden md:flex"} flex-wrap items-center justify-between gap-2`}>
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
      <section className={`${mobileSection === "breakdown" && applianceBreakdown.length > 0 ? "hidden md:grid" : "grid"} grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-4`}>
        {/* Card 1 (Left): Electric Bill Forecast */}
        <div className={`bento-card card-accent-cyan col-span-1 md:col-span-1 lg:col-span-6 p-3 sm:p-4 ${mobileSection === "forecast" || (mobileSection === "breakdown" && applianceBreakdown.length === 0) ? "flex" : "hidden md:flex"} flex-col justify-between`}>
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
          className={`bento-card card-accent-emerald col-span-1 md:col-span-1 lg:col-span-6 p-3 sm:p-4 ${mobileSection === "simulator" ? "flex" : "hidden md:flex"} flex-col justify-between transition-all duration-300 ${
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
        <section className={`${mobileSection === "breakdown" ? "grid" : "hidden md:grid"} grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4.5 items-stretch`} aria-label="Appliance cost breakdown and energy saving recommendations">
          {/* Column 1: Cost Breakdown by Calibrated Appliance */}
          <div
            className={`bento-card p-3 sm:p-5 flex flex-col justify-between h-full border border-emerald-500/25 dark:border-emerald-500/20 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-emerald-500/[0.04] shadow-md shadow-emerald-500/5 dark:shadow-emerald-500/5 ${
              activeTips.length > 0 ? "col-span-1 md:col-span-6 lg:col-span-7" : "col-span-1 md:col-span-12 lg:col-span-12"
            }`}
            aria-label="Monthly bill share by appliance"
          >
            <div className="flex flex-col h-full justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-[var(--border)] pb-3">
                  <div>
                    <h2 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[var(--text-heading)]">
                      Cost Breakdown by Calibrated Appliance
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                      Click any appliance below to focus its runtime and calculate savings
                    </p>
                  </div>
                  <span className={`text-sm sm:text-base font-mono font-bold ${totalSeverity.textClass}`}>
                    Total: {formatPhp(totalAppliancesMonthlyCost)}/mo
                  </span>
                </div>

                <div className="space-y-2 pr-0.5">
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
                        className={`p-3 sm:p-3.5 rounded-xl bg-[var(--surface)] border cursor-pointer transition-all duration-200 ${
                          isSelected
                            ? "border-emerald-500/60 bg-emerald-500/[0.08] shadow-sm ring-1 ring-emerald-500/30"
                            : "border-[var(--border)] hover:border-emerald-500/40 hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-1.5 xs:gap-2 mb-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {getApplianceIcon(item.name, 16, itemSeverity.textClass, item.category)}
                            <strong className="text-sm sm:text-base font-bold text-[var(--text-heading)] truncate">
                              {item.name}
                            </strong>
                            <span className="text-xs sm:text-sm font-mono font-medium text-slate-700 dark:text-slate-300 hidden sm:inline shrink-0">
                              ({formatWatts(item.signatureWatts)} · {item.appHours}h/d)
                            </span>
                            <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full border ${itemSeverity.badgeClass} hidden sm:inline shrink-0`}>
                              {itemSeverity.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between xs:justify-end gap-2 text-xs sm:text-sm font-mono shrink-0 w-full xs:w-auto pt-1 xs:pt-0 border-t xs:border-t-0 border-[var(--border-subtle)]">
                            <span className="text-[var(--text-muted)] hidden md:inline">{formatPhp(item.appDailyCost)}/d ·</span>
                            <strong className={`text-sm sm:text-base font-bold ${itemSeverity.textClass}`}>{formatPhp(item.monthlyCost)}/mo</strong>
                            {onEditAppliance && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingAppliance(item);
                                }}
                                className="p-1.5 rounded-md text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors ml-1"
                                title={`Edit ${item.name} category or profile`}
                                aria-label={`Edit ${item.name}`}
                              >
                                <EditIcon size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="progress-track h-1.5 sm:h-2 rounded-full overflow-hidden bg-[var(--surface-sunken)] border border-[var(--border)]">
                          <div
                            className="progress-fill h-full rounded-full transition-all duration-500"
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
                  className="w-full mt-3 py-2 px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors shadow-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <span className="truncate">
                      {isBreakdownExpanded
                        ? "Showing all calibrated appliances"
                        : `+ ${applianceBreakdown.length - 3} other ${applianceBreakdown.length - 3 === 1 ? "appliance" : "appliances"} (${formatPhp(
                            applianceBreakdown.slice(3).reduce((sum, item) => sum + item.monthlyCost, 0)
                          )}/mo)`}
                    </span>
                  </div>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline shrink-0 ml-2">
                    {isBreakdownExpanded ? "Show Top Cost Drivers ↑" : `View All (${applianceBreakdown.length}) ↓`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Column 2: Energy-Saving Tips (rendered in both combined and single-appliance mode) */}
          {activeTips.length > 0 && (
            <div
              className="bento-card card-accent-cyan col-span-1 md:col-span-6 lg:col-span-5 p-4 sm:p-5 flex flex-col justify-between h-full border border-sky-500/30 dark:border-sky-500/25 bg-gradient-to-br from-[var(--surface-card)] via-[var(--surface-card)] to-sky-500/[0.05] shadow-md shadow-sky-500/5 dark:shadow-sky-500/5"
              aria-label="Smart energy-saving tips"
            >
              <div className="flex flex-col h-full justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3 border-b border-[var(--border)] pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center shrink-0">
                        <SlidersIcon size={16} />
                      </div>
                      <div>
                        <h2 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[var(--text-heading)]">
                          {isCombined
                            ? "Smart Combo Energy-Saving Tips"
                            : `Saving Tips for ${selectedAppliance?.name || "This Device"}`}
                        </h2>
                        <span className="text-xs sm:text-sm text-[var(--text-muted)] block mt-0.5">
                          {isCombined
                            ? "Actionable recommendations for active combination"
                            : "Practical, friendly ways to lower your electricity bill"}
                        </span>
                      </div>
                    </div>
                    <span className="text-xs sm:text-sm font-mono px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold shrink-0">
                      {activeTips.length} Tips
                    </span>
                  </div>

                  <div className="max-h-none lg:max-h-[340px] lg:overflow-y-auto space-y-2.5 pr-0.5 custom-scrollbar">
                    {/* On mobile (< lg), show 1 tip unless expanded */}
                    {(isTipsExpanded ? activeTips : activeTips.slice(0, 1)).map((tip) => (
                      <div
                        key={tip.id}
                        className="p-3.5 sm:p-4 rounded-xl bg-[var(--surface)] border border-sky-500/20 space-y-2 hover:border-sky-500/40 transition-colors shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-1.5 text-xs font-mono">
                          <span className="font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold">
                            {tip.categoryBadge}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400">
                            {tip.impactBadge}
                          </span>
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-[var(--text-heading)] leading-snug">
                          {tip.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                          {tip.description}
                        </p>
                        <p className="text-xs sm:text-sm text-[var(--text-heading)] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
                          <strong className="text-sky-600 dark:text-sky-400 font-bold">Action: </strong>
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
                      className="w-full lg:hidden mt-3 py-2 px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--text-muted)] hover:text-[var(--text-heading)] flex items-center justify-between transition-colors shadow-sm"
                    >
                      <span className="text-sky-600 dark:text-sky-400 font-bold">
                        {isTipsExpanded ? "Show Top Recommendation Only ↑" : `+ ${activeTips.length - 1} More Recommendations ↓`}
                      </span>
                    </button>
                  )}
                </div>

                {/* Symmetrical Bottom Summary Strip */}
                <div className="mt-3 pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-xs sm:text-sm font-mono text-[var(--text-muted)]">
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    <span className="font-semibold">{isCombined ? "Appliance Synergy" : "Device Efficiency"}</span>
                  </span>
                  <span className="text-cyan-600 dark:text-cyan-400 font-bold">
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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)] print-border-light">
                <div>
                  <h1 id="executive-report-title" className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-heading)] print-text-dark">
                    WattWatch Executive Energy Report
                  </h1>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 print-text-dark mt-1">
                    <span>Date: <strong className="font-semibold text-slate-900 dark:text-slate-100 print-text-dark">{new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</strong></span>
                    <span className="text-slate-400 dark:text-slate-600 print-hide select-none">·</span>
                    <span>Node: <strong className="font-semibold text-slate-900 dark:text-slate-100 print-text-dark">smart-wire-01</strong></span>
                    <span className="text-slate-400 dark:text-slate-600 print-hide select-none">·</span>
                    <span>Tariff: <strong className="font-semibold text-slate-900 dark:text-slate-100 print-text-dark">₱{rate.toFixed(2)}/kWh</strong></span>
                    <span className="text-slate-400 dark:text-slate-600 print-hide select-none">·</span>
                    <span>Zero-Out: <strong className="font-semibold text-emerald-600 dark:text-emerald-400 print-text-dark">-{formatWatts(baselineWatts)}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 print-bg-light border border-emerald-500/20 px-2.5 py-1 rounded-md shrink-0 self-start sm:self-center">
                  <ShieldCheckIcon size={13} className="text-emerald-500 print-hide" />
                  <span>Verified Metrology</span>
                </div>
              </div>

              {/* Executive KPI Summary Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono">
                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 print-text-dark block font-semibold">
                    Tracked Devices
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-[var(--text-heading)] print-text-dark mt-1">
                    {appliances.length}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 print-text-dark block mt-0.5 truncate">
                    Calibrated Profiles
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 print-text-dark block font-semibold">
                    Monthly Energy
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-[var(--text-heading)] print-text-dark mt-1">
                    {formatKwh(totalAppliancesMonthlyCost > 0 ? (totalAppliancesMonthlyCost / rate) : projectedMonthlyKwh, 1)}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 print-text-dark block mt-0.5 truncate">
                    Projected Consumption
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 print-text-dark block font-semibold">
                    Projected Bill
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-sky-600 dark:text-sky-400 print-text-dark mt-1">
                    {formatPhp(totalAppliancesMonthlyCost > 0 ? totalAppliancesMonthlyCost : projectedMonthlyCost)}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 print-text-dark block mt-0.5 truncate">
                    @ ₱{rate.toFixed(2)}/kWh
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light">
                  <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 print-text-dark block font-semibold">
                    Monthly Budget
                  </span>
                  <div className={`text-xl sm:text-2xl font-bold mt-1 ${isBudgetExceeded ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                    ₱{targetBudget.toFixed(2)}
                  </div>
                  <span className={`text-[11px] font-semibold block mt-0.5 truncate ${isBudgetExceeded ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} print-text-dark`}>
                    {isBudgetExceeded ? `+₱${budgetDiff.toFixed(2)} Over` : `-₱${budgetDiff.toFixed(2)} Within`}
                  </span>
                </div>
              </div>

              {/* Appliance Breakdown Audit Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] print-text-dark">
                    Appliance Inventory &amp; Cost Contribution
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 print-text-dark">
                    {applianceBreakdown.length} {applianceBreakdown.length === 1 ? "Appliance" : "Appliances"} Tracked
                  </span>
                </div>

                <div className="overflow-x-auto border border-[var(--border)] print-border-light rounded-xl">
                  <table className="w-full min-w-[600px] sm:min-w-0 text-xs">
                    <thead className="bg-[var(--surface-sunken)] print-bg-light border-b border-[var(--border)] print-border-light font-mono text-slate-600 dark:text-slate-300 print-text-dark uppercase font-semibold text-[11px] tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Appliance &amp; Load Profile</th>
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
                            <tr key={item.id} className="hover:bg-[var(--surface-sunken)]/50 print-bg-light transition-colors">
                              <td className="py-2.5 px-3 text-left">
                                <div className="flex items-center gap-2 font-sans font-semibold text-[var(--text-heading)] print-text-dark">
                                  <span className="shrink-0 text-sky-600 dark:text-sky-400 print-text-dark">
                                    {getApplianceIcon(item.name, 14, "", item.category)}
                                  </span>
                                  <span className="text-xs sm:text-sm font-semibold">{item.name}</span>
                                  {item.category && (
                                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--surface-sunken)] border border-[var(--border)] text-slate-500 dark:text-slate-400 print-text-dark">
                                      {item.category}
                                    </span>
                                  )}
                                </div>
                                {item.modes && item.modes.length > 0 && (
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 print-text-dark mt-0.5">
                                    {item.modes.length} Modes: {item.modes.map((mode) => `${mode.name} (${formatWatts(mode.watts)})`).join(" · ")}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-800 dark:text-slate-100 print-text-dark">
                                {formatWatts(item.signatureWatts)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-800 dark:text-slate-100 print-text-dark">
                                {item.appHours}h/day
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-800 dark:text-slate-100 print-text-dark">
                                {formatKwh(item.monthlyKwh, 1)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-xs sm:text-sm text-[var(--text-heading)] print-text-dark">
                                {formatPhp(item.monthlyCost)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-sky-600 dark:text-sky-400 print-text-dark">
                                {pct.toFixed(1)}%
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-5 text-center text-slate-500 dark:text-slate-400 print-text-dark font-sans text-xs">
                            No calibrated appliances yet. Connect and calibrate household appliances in the Calibrate tab.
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
                          <td className="py-2.5 px-3 text-right text-slate-400 print-text-dark font-normal">
                            —
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-400 print-text-dark font-normal">
                            —
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-100 print-text-dark">
                            {formatKwh(totalAppliancesMonthlyKwh, 1)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-xs sm:text-sm text-sky-600 dark:text-sky-400 print-text-dark">
                            {formatPhp(totalAppliancesMonthlyCost)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-sky-600 dark:text-sky-400 print-text-dark">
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
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 print-text-dark font-medium">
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
                            <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 print-text-dark shrink-0">
                              {tip.impactBadge}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-600 dark:text-slate-300 print-text-dark leading-relaxed">
                            {tip.description}
                          </p>
                        </div>

                        {tip.actionableStep && (
                          <div className="text-[11.5px] text-slate-800 dark:text-slate-200 print-text-dark pt-1 border-t border-[var(--border)] print-border-light">
                            <strong className="text-sky-600 dark:text-sky-400 font-semibold print-text-dark">Action: </strong>
                            <span>{tip.actionableStep}</span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="col-span-2 p-3.5 rounded-xl bg-[var(--surface)] print-bg-light border border-[var(--border)] print-border-light text-slate-500 dark:text-slate-400 print-text-dark text-xs">
                      Calibrate household appliances to view automated synergy tips.
                    </div>
                  )}
                </div>
              </div>

              {/* Methodology & Metrology Verification Note */}
              <div className="p-3 rounded-xl bg-[var(--surface-sunken)] print-bg-light border border-[var(--border)] print-border-light text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[var(--text-heading)] print-text-dark text-xs">
                    <ShieldCheckIcon size={13} className="text-sky-500 print-hide shrink-0" />
                    <span>Audit Methodology &amp; Governing Energy &amp; Cost Formulas</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 print-text-dark shrink-0">
                    Academic Defense Ready
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 print-text-dark leading-relaxed text-[11px]">
                  <strong>Hardware Baseline Zero-Out: </strong>All power measurements reflect net load consumption: smart plug idle draw (<strong className="font-semibold text-slate-800 dark:text-slate-200">-{formatWatts(baselineWatts)}</strong>) is subtracted in real time (<span className="font-mono text-[10.5px]">P<sub>net</sub> = P<sub>raw</sub> - P<sub>baseline</sub></span>). Projections calculate monthly consumption via <span className="font-mono text-[10.5px]">E = (P<sub>net</sub> × Hours × 30) / 1,000</span> at ₱{rate.toFixed(2)}/kWh. Certified for reference-meter validation and academic defense.
                </p>
              </div>

              {/* Document Sheet Footer */}
              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border)] print-border-light text-[11px] font-mono text-slate-500 dark:text-slate-400 print-text-dark">
                <span>WattWatch IoT Energy Monitoring System · Appliance Audit Sheet</span>
                <span className="print-hide">Defense Ready</span>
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
