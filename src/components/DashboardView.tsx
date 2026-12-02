"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import type { TelemetryReading, ApplianceRecord, UsageSession } from "@/types";
import type { NilmMatchResult } from "@/lib/nilmEngine";
import type { PresenceState } from "@/hooks/useDeviceTelemetry";
import {
  formatPhp,
  formatWatts,
  formatAmperes,
  getLoadSeverity
} from "@/lib/formatters";
import {
  HARDWARE_CAUTION_LIMIT_WATTS,
  HARDWARE_CRITICAL_LIMIT_WATTS,
  disaggregateActiveLoad,
  getEffectiveMonthlyCost
} from "@/lib/calculations";
import {
  calculateCombinedAppliances,
  getSingleApplianceSavingTips
} from "@/lib/applianceCombos";
import {
  ZapIcon,
  ActivityIcon,
  PlusIcon,
  TrendingDownIcon,
  CheckIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  EditIcon,
  XIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  BellIcon,
  DownloadIcon,
  LightbulbIcon,
  SparklesIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import type { CompletedLockAlert } from "@/lib/manualLockTimer";
import type { SolecoTariffSnapshot, TariffSource } from "@/lib/solecoTariff";

const TariffModal = dynamic(
  () => import("@/components/TariffModal").then((m) => m.TariffModal),
  { ssr: false }
);

interface DashboardViewProps {
  reading: TelemetryReading | null;
  isLive: boolean;
  presenceState?: PresenceState;
  lastPacketAt?: number | null;
  nilmResult?: NilmMatchResult | null;
  rate: number;
  tariffSource?: TariffSource;
  solecoConsumerType?: import("@/lib/solecoTariff").SolecoConsumerType;
  solecoInfo?: SolecoTariffSnapshot;
  isRateConfirmed?: boolean;
  onRateChange?: (
    newRate: number,
    source?: TariffSource,
    consumerType?: import("@/lib/solecoTariff").SolecoConsumerType
  ) => void;
  monthlyBudget: number;
  onBudgetChange?: (newBudget: number) => void;
  baselineWatts?: number;
  isBaselineMeasured?: boolean;
  isPaired?: boolean;
  isPairedByOtherUser?: boolean;
  isQuickPairing?: boolean;
  onQuickPair?: () => Promise<boolean> | void;
  appliancesCount?: number;
  appliances?: ApplianceRecord[];
  activeSessions?: UsageSession[];
  completedLockAlert?: CompletedLockAlert | null;
  onDismissCompletedLockAlert?: (sessionId: string) => void;
  onOpenLockResult?: (sessionId: string) => void;
  isReturningUser?: boolean;
  onOpenPairModal?: () => void;
  onOpenCalibration: () => void;
  onNavigateTab?: (
    tab: "dashboard" | "analysis" | "appliances" | "monitor" | "logs",
    focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline"
  ) => void;
  onAnalyzeAppliance?: (applianceId?: string) => void;
  highlightStep?: number | null;
  onClearHighlightStep?: () => void;
  onOpenTariffModal?: () => void;
  onStartTour?: (step?: 1 | 2 | 3 | 4) => void;
  showInstallBanner?: boolean;
  onInstallApp?: () => void;
  onDismissInstallBanner?: () => void;
  userId?: string | null;
}

function getShowGuideStorageKey(userId?: string | null): string {
  return userId ? `wattwatch-show-guide-${userId}` : "wattwatch-show-guide-guest";
}

export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  reading,
  isLive,
  presenceState,
  lastPacketAt = null,
  nilmResult: nilmResultProp,
  rate,
  tariffSource = "soleco-auto",
  solecoConsumerType = "RR",
  solecoInfo,
  isRateConfirmed = false,
  onRateChange,
  monthlyBudget,
  onBudgetChange,
  baselineWatts = 0,
  isBaselineMeasured = false,
  isPaired = false,
  isPairedByOtherUser = false,
  isQuickPairing = false,
  onQuickPair,
  appliancesCount = 0,
  appliances = [],
  activeSessions = [],
  completedLockAlert = null,
  onDismissCompletedLockAlert,
  onOpenLockResult,
  isReturningUser = false,
  onOpenPairModal,
  onOpenCalibration,
  onNavigateTab,
  onAnalyzeAppliance,
  highlightStep = null,
  onClearHighlightStep,
  onOpenTariffModal,
  onStartTour,
  showInstallBanner = false,
  onInstallApp,
  onDismissInstallBanner,
  userId = null
}) => {
  const { success: toastSuccess } = useToast();
  const canCalibrate = isBaselineMeasured || appliancesCount > 0;
  const effectivePresence: PresenceState = presenceState ?? (isLive ? "ONLINE" : "OFFLINE");
  const showGuideStorageKey = getShowGuideStorageKey(userId);

  // First-time users vs Configured households for onboarding hero collapse
  const isFirstTime = !isReturningUser && appliancesCount === 0 && !isPaired;
  const isConfiguredHousehold = isPaired && appliancesCount > 0;
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    if (isConfiguredHousehold) return false;
    try {
      const savedGuide = localStorage.getItem(showGuideStorageKey);
      if (savedGuide !== null) return savedGuide === "true";
    } catch (_) {
      // Ignore storage access errors
    }
    return isFirstTime;
  });
  const hasUserToggledGuideRef = useRef<boolean>(false);

  // Step 1: In-Place Tariff Rate Dialog State
  const [isTariffModalOpen, setIsTariffModalOpen] = useState<boolean>(false);
  const openTariffDialog = useCallback(() => {
    if (onOpenTariffModal) {
      onOpenTariffModal();
    } else {
      setIsTariffModalOpen(true);
    }
  }, [onOpenTariffModal]);
  const handleCloseTariffModal = useCallback(() => setIsTariffModalOpen(false), []);
  const handleConfirmTariffRate = useCallback(
    (
      newRate: number,
      source?: TariffSource,
      consumerType?: import("@/lib/solecoTariff").SolecoConsumerType
    ) => {
      onRateChange?.(newRate, source, consumerType);
      setIsTariffModalOpen(false);
    },
    [onRateChange]
  );

  // Inline monthly budget editing state
  const [isEditingBudget, setIsEditingBudget] = useState<boolean>(false);
  const [budgetInput, setBudgetInput] = useState<string>(String(monthlyBudget));

  useEffect(() => {
    setBudgetInput(String(monthlyBudget));
  }, [monthlyBudget]);

  useEffect(() => {
    hasUserToggledGuideRef.current = false;
  }, [showGuideStorageKey]);

  useEffect(() => {
    if (hasUserToggledGuideRef.current || highlightStep) return;
    if (isConfiguredHousehold) {
      setShowGuide(false);
      return;
    }
    try {
      const savedGuide = localStorage.getItem(showGuideStorageKey);
      if (savedGuide !== null) {
        setShowGuide(savedGuide === "true");
      } else {
        setShowGuide(isFirstTime);
      }
    } catch (_) {
      // Ignore storage access errors
    }
  }, [isFirstTime, isConfiguredHousehold, highlightStep, showGuideStorageKey]);

  // Reactive guidance: automatically reveal checklist and scroll into view when a step is highlighted
  useEffect(() => {
    if (highlightStep) {
      setShowGuide(true);
      const timer = setTimeout(() => {
        const el = document.getElementById(`setup-step-${highlightStep}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [highlightStep]);

  const handleToggleGuide = (visible: boolean) => {
    hasUserToggledGuideRef.current = true;
    setShowGuide(visible);
    try {
      localStorage.setItem(showGuideStorageKey, String(visible));
    } catch (_) {
      // Ignore storage access errors
    }
  };

  const handleBudgetSubmit = () => {
    const parsed = parseFloat(budgetInput);
    if (!Number.isNaN(parsed) && parsed > 0 && onBudgetChange) {
      onBudgetChange(parsed);
    } else {
      setBudgetInput(String(monthlyBudget));
    }
    setIsEditingBudget(false);
  };

  // Strict UI State Masking: if !isLive, mask all hardware values to 0 so stale DB rows never leak
  const rawPower = isLive && reading ? reading.power : 0;
  const power = isBaselineMeasured ? Math.max(0, rawPower - baselineWatts) : rawPower;
  const voltage = isLive && reading ? reading.voltage : 0;
  const current = isLive && reading ? reading.current : 0;
  const frequency = isLive && reading ? reading.frequency ?? 60 : 0;

  // Lightweight live sparkline ring buffer for Hero Card 2 (Smart Plug)
  const historyRef = useRef<number[]>([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const historyResetRef = useRef<boolean>(true);
  const [history, setHistory] = useState<number[]>(() => historyRef.current);
  const [nilmWindow, setNilmWindow] = useState<number[]>([]);
  const lastSparkTimestampRef = useRef<number>(0);

  useEffect(() => {
    if (!isLive && effectivePresence !== "DELAYED") {
      lastSparkTimestampRef.current = 0;
      if (!historyResetRef.current) {
        const zeroed = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        historyRef.current = zeroed;
        historyResetRef.current = true;
        setHistory(zeroed);
      }
      if (nilmResultProp === undefined) {
        setNilmWindow((prev) => (prev.length === 0 ? prev : []));
      }
      return;
    }
    if (!isLive || !reading) return;
    const pktTs = lastPacketAt || reading.timestamp || Date.now();
    if (pktTs === lastSparkTimestampRef.current) return;
    lastSparkTimestampRef.current = pktTs;
    const nextHistory = [...historyRef.current.slice(-11), power];
    historyRef.current = nextHistory;
    historyResetRef.current = false;
    setHistory(nextHistory);
    if (nilmResultProp === undefined) {
      setNilmWindow((prev) => [...prev.slice(-11), power]);
    }
  }, [power, isLive, effectivePresence, reading, reading?.timestamp, lastPacketAt, nilmResultProp]);

  const costPerMonth = (power * rate * 8 * 30) / 1000;

  // Active Appliance NILM Disaggregation (reuse parent computation when provided; compute locally only for standalone use)
  const previousActiveIds = useMemo(
    () =>
      nilmResultProp === undefined
        ? activeSessions.map((s) => s.applianceId).filter((id): id is string => Boolean(id))
        : [],
    [nilmResultProp, activeSessions]
  );

  const smoothedNilmPower = useMemo(() => {
    if (nilmResultProp !== undefined || nilmWindow.length < 3) return power;
    const w3 = [...nilmWindow.slice(-3)].sort((a, b) => a - b);
    return w3[1];
  }, [nilmResultProp, nilmWindow, power]);

  const localNilmResult = useMemo(() => {
    if (nilmResultProp !== undefined || !isLive) return null;
    return disaggregateActiveLoad(smoothedNilmPower, appliances, null, {
      voltage,
      current,
      pf: reading?.pf,
      frequency,
      previousActiveIds,
      powerHistory: nilmWindow.length > 0 ? nilmWindow : historyRef.current
    });
  }, [
    nilmResultProp,
    isLive,
    smoothedNilmPower,
    appliances,
    voltage,
    current,
    reading?.pf,
    frequency,
    previousActiveIds,
    nilmWindow
  ]);

  const nilmResult = nilmResultProp !== undefined ? nilmResultProp : localNilmResult;
  const matchedAppliance = nilmResult?.primaryMatch ?? null;

  // Total household monthly cost based on calibrated appliances (honoring multi-mode profiles)
  const totalCalibratedMonthlyCost = useMemo(() => {
    if (!appliances || appliances.length === 0) return 0;
    return appliances.reduce((sum, a) => sum + getEffectiveMonthlyCost(a, rate), 0);
  }, [appliances, rate]);

  // Highest-cost saved appliance & immediate saving tips right on Dashboard (0 extra hops)
  const topCostAppliance = useMemo(() => {
    if (!appliances || appliances.length === 0) return null;
    let best = appliances[0];
    let bestCost = getEffectiveMonthlyCost(best, rate);
    for (let i = 1; i < appliances.length; i++) {
      const candidate = appliances[i];
      const cost = getEffectiveMonthlyCost(candidate, rate);
      if (cost > bestCost) {
        best = candidate;
        bestCost = cost;
      }
    }
    return best;
  }, [appliances, rate]);

  const dashboardSavingTips = useMemo(() => {
    if (!appliances || appliances.length === 0) return [];
    if (appliances.length === 1) {
      return getSingleApplianceSavingTips(appliances[0], rate).slice(0, 2);
    }
    return calculateCombinedAppliances(appliances, rate).tips.slice(0, 2);
  }, [appliances, rate]);

  const effectiveMonthlyForecast = totalCalibratedMonthlyCost > 0 ? totalCalibratedMonthlyCost : costPerMonth;
  const budgetPercent = monthlyBudget > 0 ? Math.round((effectiveMonthlyForecast / monthlyBudget) * 100) : 0;
  const isOverBudget = effectiveMonthlyForecast > monthlyBudget;
  const budgetDifference = Math.abs(effectiveMonthlyForecast - monthlyBudget);

  const costMixSegments = useMemo(() => {
    if (!appliances || appliances.length === 0 || totalCalibratedMonthlyCost <= 0) return [];
    const items = appliances
      .map((a) => ({
        id: a.id,
        name: a.name,
        cost: getEffectiveMonthlyCost(a, rate)
      }))
      .filter((x) => x.cost > 0)
      .sort((a, b) => b.cost - a.cost);
    const palette = ["#0d6e52", "#1f8a68", "#c25e1a", "#8f887b"];
    const top = items.slice(0, 3);
    const restCost = items.slice(3).reduce((sum, x) => sum + x.cost, 0);
    const combined = restCost > 0 ? [...top, { id: "__other", name: "Other appliances", cost: restCost }] : top;
    return combined.map((item, idx) => ({
      ...item,
      pct: Math.round((item.cost / totalCalibratedMonthlyCost) * 100),
      color: palette[idx % palette.length]
    }));
  }, [appliances, rate, totalCalibratedMonthlyCost]);

  const isStep1Done = isRateConfirmed;
  const isStep2Done = isPaired && isLive;
  const isNewUser = appliancesCount === 0;
  const isApplianceActive = matchedAppliance !== null;
  const isStep3Done = appliancesCount > 0;
  const isStep4Done = isStep1Done && isStep2Done && isStep3Done;
  const activeStep = !isStep1Done ? 1 : !isStep2Done ? 2 : !isStep3Done ? 3 : 4;
  const completedSteps =
    (isStep1Done ? 1 : 0) +
    (isStep2Done ? 1 : 0) +
    (isStep3Done ? 1 : 0) +
    (isStep4Done ? 1 : 0);

  const step3Title = isNewUser
    ? "Step 3 · Add First Appliance"
    : matchedAppliance
    ? "Step 3 · Device Active"
    : isLive && power > 5
    ? "Step 3 · New Device Detected"
    : "Step 3 · Plug In Appliance";

  const step3Desc = isNewUser
    ? isBaselineMeasured
      ? `Empty plug checked (${baselineWatts > 0 ? `-${formatWatts(baselineWatts)}` : "0.0 W"}) — save your first appliance.`
      : "Run Empty Plug Check first, then save your first appliance."
    : matchedAppliance
    ? `Tracking ${matchedAppliance.name} (~${formatWatts(power)}).`
    : isLive && power > 5
    ? `New ~${formatWatts(power)} device. Tap to save.`
    : "Plug in an appliance to see live power.";

  const handleStep1Click = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation();
    onClearHighlightStep?.();
    openTariffDialog();
  };

  const handleStep2Click = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation();
    onClearHighlightStep?.();
    onOpenPairModal && onOpenPairModal();
  };

  const handleStep3Click = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation();
    onClearHighlightStep?.();
    if (isNewUser || (isLive && power > 5 && !matchedAppliance)) {
      onNavigateTab ? onNavigateTab("appliances", "calibrate") : onOpenCalibration();
    } else {
      onNavigateTab ? onNavigateTab("appliances") : onOpenCalibration();
    }
  };

  const handleStep4Click = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation();
    onClearHighlightStep?.();
    if (onAnalyzeAppliance) {
      onAnalyzeAppliance();
    } else if (onNavigateTab) {
      onNavigateTab("analysis", "simulator");
    }
    if (isStep1Done && isStep2Done && isStep3Done) {
      toastSuccess("All 4 setup steps completed! Explore your electricity savings below.", "Setup Complete");
    }
  };

  const nextStepConfig =
    activeStep === 1
      ? {
          label: "Step 1 of 4",
          title: "Confirm your electric rate per kWh",
          desc: "Check your electric bill so all Peso estimates match what you pay.",
          cta: "Set Electric Rate",
          onAction: () => handleStep1Click()
        }
      : activeStep === 2
      ? {
          label: "Step 2 of 4",
          title: isPaired && !isLive ? "Plug in your smart plug" : "Connect your smart plug",
          desc: isPaired && !isLive
            ? "Your plug is paired but offline. Plug it into a wall outlet to stream live power."
            : "Link your WattWatch smart plug so you can measure appliances in real time.",
          cta: isPaired && !isLive ? "Check Plug Status" : "Connect Smart Plug",
          onAction: () => handleStep2Click()
        }
      : activeStep === 3
      ? {
          label: "Step 3 of 4",
          title: "Save your first appliance",
          desc: "Measure an appliance once so WattWatch can estimate its monthly bill and show ways to save.",
          cta: "Add First Appliance",
          onAction: () => handleStep3Click()
        }
      : {
          label: "Step 4 of 4",
          title: "See how to lower your monthly bill",
          desc: "Try trimming daily usage hours and view tailored saving tips for your saved appliances.",
          cta: "See Ways to Save",
          onAction: () => handleStep4Click()
        };

  return (
    <div id="panel-dashboard" role="tabpanel" aria-labelledby="tab-dashboard" className="ww-page-shell w-full px-2.5 sm:px-6 lg:px-10 xl:px-12 py-2.5 sm:py-6 flex flex-col gap-3 sm:gap-6">
      {/* ====================================================================
          Luminora 1:1 Full Scenic Smart Home Electricity Landscape Container
          ==================================================================== */}
      <div className="luminora-scenic-container" aria-label="Appliance energy intelligence overview">
        {/* Top Hero Masthead & Segmented Meter (Auto-compacts once plug + appliances are configured) */}
        <section className="luminora-hero" aria-label="Appliance energy masthead">
          {isConfiguredHousehold && !showGuide ? (
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-2.5 sm:gap-4 py-0.5 sm:py-1">
              <div className="min-w-0">
                <span className="sr-only">Welcome to WattWatch</span>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="ww-analysis-page-title">Home Overview</h1>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isLive ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                    }`}
                    title={isLive ? "Smart plug live" : "Smart plug standby"}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                {onStartTour && (
                  <button
                    id="start-guided-tour-btn"
                    type="button"
                    onClick={() => onStartTour(completedSteps < 4 ? (activeStep as 1 | 2 | 3 | 4) : 1)}
                    className={
                      completedSteps < 4
                        ? "btn-vercel-primary ww-touch-btn px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        : "setup-toggle-btn shrink-0"
                    }
                    aria-label={completedSteps < 4 ? `Resume 4-step guide on step ${activeStep}` : "Replay 4-step guided tour"}
                    title="Focus on each of the 4 steps one by one"
                  >
                    <SparklesIcon
                      size={14}
                      className={completedSteps < 4 ? "shrink-0" : "text-emerald-700 dark:text-emerald-400 shrink-0"}
                    />
                    <span className={completedSteps < 4 ? "" : "font-semibold text-[var(--text-heading)]"}>
                      {completedSteps < 4
                        ? completedSteps === 0
                          ? "Start 4-Step Guide"
                          : `Resume Step ${activeStep}/4`
                        : "4-Step Guide"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleGuide(true)}
                  className="setup-toggle-btn group shrink-0"
                  aria-expanded={false}
                  aria-controls="setup-checklist-section"
                  aria-label="Setup Guide — click to expand"
                  title="Click to expand the 4-step setup guide"
                >
                  <span className="w-5 h-5 rounded-full bg-emerald-500/15 dark:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckIcon size={12} className="stroke-[2.5]" />
                  </span>
                  <span className="font-semibold text-[var(--text-heading)]">Setup Guide</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border)]">
                    {completedSteps}/4
                  </span>
                  <ChevronDownIcon size={13} className="text-emerald-700 dark:text-emerald-400" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2.5 sm:gap-6">
              <div className="max-w-4xl min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-xs font-sans font-bold bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 mb-1.5 sm:mb-3">
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Welcome to WattWatch</span>
                </div>
                <h1 className="luminora-hero-title">
                  {appliancesCount > 0 ? (
                    <>
                      <span className="sm:hidden">Your Home Energy</span>
                      <span className="hidden sm:inline">
                        Track Your Power &amp; Lower Your Electric Bill
                      </span>
                    </>
                  ) : (
                    <>
                      Track Your Power &amp; Lower Your Electric Bill
                    </>
                  )}
                </h1>
              </div>

              {/* Quick Setup Checklist Collapsible Trigger */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0 max-w-full">
                {onStartTour && (
                  <button
                    id="start-guided-tour-btn"
                    type="button"
                    onClick={() => onStartTour(completedSteps < 4 ? (activeStep as 1 | 2 | 3 | 4) : 1)}
                    className={
                      completedSteps < 4
                        ? "btn-vercel-primary ww-touch-btn px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        : "setup-toggle-btn shrink-0"
                    }
                    aria-label={completedSteps < 4 ? `Start 4-step guide on step ${activeStep}` : "Replay 4-step guided tour"}
                    title="Focus on each of the 4 steps one by one"
                  >
                    <SparklesIcon
                      size={14}
                      className={completedSteps < 4 ? "shrink-0" : "text-emerald-700 dark:text-emerald-400 shrink-0"}
                    />
                    <span className={completedSteps < 4 ? "" : "font-semibold text-[var(--text-heading)]"}>
                      {completedSteps < 4
                        ? completedSteps === 0
                          ? "Start 4-Step Guide"
                          : `Resume Step ${activeStep}/4`
                        : "4-Step Guide"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleGuide(!showGuide)}
                  className="setup-toggle-btn group"
                  aria-expanded={showGuide}
                  aria-controls="setup-checklist-section"
                  aria-label={showGuide ? "Setup Checklist — click to collapse" : "Setup Checklist — click to expand"}
                  title={showGuide ? "Click to collapse setup checklist" : "Click to view 4-step setup checklist"}
                >
                  <span className="w-5 h-5 rounded-full bg-emerald-500/15 dark:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckIcon size={12} className="stroke-[2.5]" />
                  </span>
                  <span className="font-semibold text-[var(--text-heading)]">Setup Checklist</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border)]">
                    {completedSteps}/4<span className="hidden sm:inline"> Ready</span>
                  </span>
                  <span className="w-px h-3.5 bg-[var(--border)] shrink-0 mx-0.5" />
                  <span className="flex items-center gap-1 text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 group-hover:text-emerald-600 transition-colors">
                    <span>{showGuide ? "Hide" : "Show"}</span>
                    {showGuide ? <ChevronUpIcon size={13} /> : <ChevronDownIcon size={13} />}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Mobile Dedicated 1-Tap PWA Install Strip (Shown only when browser is not already running as installed PWA) */}
        {showInstallBanner && onInstallApp && (
          <div
            className="ww-pwa-install-banner md:hidden animate-fade-in"
            role="region"
            aria-label="Install WattWatch app"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <img
                src="/icons/wattwatch-plug-192.png"
                alt="WattWatch App Icon"
                width={38}
                height={38}
                className="w-9 h-9 rounded-xl shadow-sm border border-emerald-500/30 shrink-0"
              />
              <div className="min-w-0">
                <span className="text-xs font-bold text-[var(--text-heading)] block leading-snug">
                  Install WattWatch
                </span>
                <span className="text-xs text-[var(--text-muted)] block leading-snug">
                  Quick access &amp; instant alerts
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onInstallApp}
                className="btn-vercel-primary ww-touch-btn px-3 py-1.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <DownloadIcon size={13} />
                <span>Install</span>
              </button>
              {onDismissInstallBanner && (
                <button
                  type="button"
                  onClick={onDismissInstallBanner}
                  aria-label="Dismiss install app banner"
                  className="touch-target ww-touch-btn rounded-xl text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]"
                >
                  <XIcon size={15} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Prominent 1-Tap Connect Banner whenever live hardware is online nearby while account is unpaired */}
        {!isPaired && isLive && !isPairedByOtherUser && (
          <div
            className="p-3 sm:p-3.5 rounded-2xl border border-amber-500/45 bg-amber-500/[0.1] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 animate-fade-in"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/35 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <ZapIcon size={17} />
              </div>
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-100 block leading-snug">
                  Smart Plug Online ({formatWatts(reading?.power ?? 0)}) — Not Connected Yet
                </span>
                <span className="text-xs text-[var(--text-muted)] block leading-snug">
                  Live watts and bill calculations stay at 0.0 W until you connect this plug to your dashboard.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => (onQuickPair ? void onQuickPair() : onOpenPairModal?.())}
              disabled={isQuickPairing}
              className="btn-vercel-primary ww-touch-btn w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <ZapIcon size={14} />
              <span>{isQuickPairing ? "Connecting..." : "Connect Smart Plug Now"}</span>
            </button>
          </div>
        )}

        {/* Minimalist Collapsible 4-Step Setup Checklist */}
        {showGuide && (
          <section
            id="setup-checklist-section"
            className="setup-checklist-card animate-fade-in"
            aria-label="Setup guide checklist"
          >
            {/* Visual Step Progress Bar */}
            <div className="w-full bg-[var(--border)] h-1.5 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-500"
                style={{ width: `${Math.max(6, (completedSteps / 4) * 100)}%` }}
              />
            </div>

            {/* Focused Single-Action Next Step Prompt (reduces 4-card decision fatigue) */}
            {completedSteps < 4 && (
              <div className="ww-next-step-banner flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07]">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      {nextStepConfig.label}
                    </span>
                    <strong className="text-sm font-bold text-[var(--text-heading)]">
                      {nextStepConfig.title}
                    </strong>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {nextStepConfig.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={nextStepConfig.onAction}
                  className="btn-vercel-primary ww-touch-btn text-xs font-bold px-4 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl shrink-0 w-full sm:w-auto inline-flex items-center justify-center gap-1.5"
                >
                  <span>{nextStepConfig.cta}</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 xs:grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-3">
              {/* Step 1 */}
              <div
                id="setup-step-1"
                role="button"
                tabIndex={0}
                aria-label={`Step 1: Electricity Rate. ${isStep1Done ? "Confirmed at ₱" + rate.toFixed(2) + " per kWh." : "Action required: Confirm electricity rate."}`}
                onClick={handleStep1Click}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleStep1Click();
                  }
                }}
                className={`setup-step-card ${isStep1Done ? "setup-step-done" : activeStep === 1 ? "setup-step-active step-card-active" : "setup-step-pending"} ${
                  highlightStep === 1 ? "step-card-highlighted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className={`text-xs font-mono font-bold flex items-center gap-1.5 min-w-0 ${isStep1Done ? "text-emerald-700 dark:text-emerald-300" : activeStep === 1 ? "text-emerald-800 dark:text-emerald-300 font-extrabold" : "text-[var(--text-muted)]"}`}>
                    {isStep1Done ? <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> : null}
                    <span className="truncate">Step 1 · Rate</span>
                  </span>
                  {(activeStep === 1 && !isStep1Done) || highlightStep === 1 ? (
                    <span className="step-card-beacon animate-pulse shrink-0">NEXT ACTION</span>
                  ) : (
                    <span className="text-xs font-sans tabular-nums font-bold text-[var(--text-heading)] shrink-0">₱{rate.toFixed(2)}/kWh</span>
                  )}
                </div>
                <p className="setup-step-desc">Confirm electricity tariff rate for accurate costs.</p>
              </div>

              {/* Step 2 */}
              <div
                id="setup-step-2"
                role="button"
                tabIndex={0}
                aria-label={`Step 2: Smart Plug. ${isStep2Done ? "Smart plug connected and streaming power." : "Action required: Connect smart plug."}`}
                onClick={handleStep2Click}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleStep2Click();
                  }
                }}
                className={`setup-step-card ${isStep2Done ? "setup-step-done" : activeStep === 2 ? "setup-step-active step-card-active" : "setup-step-pending"} ${
                  highlightStep === 2 ? "step-card-highlighted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className={`text-xs font-mono font-bold flex items-center gap-1.5 min-w-0 ${isStep2Done ? "text-emerald-700 dark:text-emerald-300" : activeStep === 2 ? "text-emerald-800 dark:text-emerald-300 font-extrabold" : "text-[var(--text-muted)]"}`}>
                    {isStep2Done ? <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> : null}
                    <span className="truncate"><span className="sm:hidden">Step 2 · Plug</span><span className="hidden sm:inline">Step 2 · Smart Plug</span></span>
                  </span>
                  {(activeStep === 2 && !isStep2Done) || highlightStep === 2 ? (
                    <span className="step-card-beacon animate-pulse shrink-0">
                      {isPaired && !isLive ? "PLUG IN DEVICE" : isPairedByOtherUser && !isPaired ? "IN USE" : "NEXT ACTION"}
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-[var(--text-heading)] shrink-0">
                      {isStep2Done ? "Paired" : isPaired && !isLive ? "Unplugged" : isPairedByOtherUser && !isPaired ? "In Use" : isLive ? "Online" : "Plug In"}
                    </span>
                  )}
                </div>
                <p className="setup-step-desc">
                  {isStep2Done
                    ? "Plug connected and live."
                    : isPaired && !isLive
                    ? "Smart plug is offline. Plug it into wall outlet to start."
                    : isPairedByOtherUser && !isPaired
                    ? "In use by another account. Unpair original account first."
                    : isLive
                    ? "Plug online. Tap to pair."
                    : "Plug in & connect to Wi-Fi."}
                </p>
              </div>

              {/* Step 3 */}
              <div
                id="setup-step-3"
                role="button"
                tabIndex={0}
                aria-label={`${step3Title}. ${step3Desc}`}
                onClick={handleStep3Click}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleStep3Click();
                  }
                }}
                className={`setup-step-card ${isStep3Done ? "setup-step-done" : activeStep === 3 ? "setup-step-active step-card-active" : "setup-step-pending"} ${
                  highlightStep === 3 ? "step-card-highlighted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className={`text-xs font-mono font-bold flex items-center gap-1.5 min-w-0 ${isStep3Done ? "text-emerald-700 dark:text-emerald-300" : activeStep === 3 ? "text-emerald-800 dark:text-emerald-300 font-extrabold" : "text-[var(--text-muted)]"}`}>
                    {isStep3Done ? <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> : null}
                    <span className="truncate"><span className="sm:hidden">Step 3 · Device</span><span className="hidden sm:inline">{step3Title}</span></span>
                  </span>
                  {isStep3Done ? (
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 shrink-0">Active Match</span>
                  ) : !isNewUser && isLive && power > 5 ? (
                    <span className="step-card-beacon step-beacon-amber animate-pulse shrink-0">SAVE DEVICE</span>
                  ) : (activeStep === 3 && !isStep3Done) || highlightStep === 3 ? (
                    <span className="step-card-beacon animate-pulse shrink-0">{!isNewUser ? "TURN ON DEVICE" : "NEXT ACTION"}</span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-[var(--text-heading)] shrink-0">{appliancesCount} Saved</span>
                  )}
                </div>
                <p className="setup-step-desc">{step3Desc}</p>
              </div>

              {/* Step 4 */}
              <div
                id="setup-step-4"
                role="button"
                tabIndex={0}
                aria-label={`Step 4: Lower Bill. ${isStep4Done ? "Setup complete. Explore electricity savings." : "Analyze and simulate electricity savings."}`}
                onClick={handleStep4Click}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleStep4Click();
                  }
                }}
                className={`setup-step-card ${activeStep === 4 ? "setup-step-active step-card-active" : isStep4Done ? "setup-step-done" : "setup-step-pending"} ${
                  highlightStep === 4 ? "step-card-highlighted" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className={`text-xs font-mono font-bold flex items-center gap-1.5 min-w-0 ${isStep4Done ? "text-emerald-700 dark:text-emerald-300" : activeStep === 4 ? "text-emerald-800 dark:text-emerald-300 font-extrabold" : "text-[var(--text-muted)]"}`}>
                    {isStep4Done ? <CheckIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> : <TrendingDownIcon size={13} className="shrink-0" />}
                    <span className="truncate"><span className="sm:hidden">Step 4 · Save</span><span className="hidden sm:inline">Step 4 · Lower Bill</span></span>
                  </span>
                  {activeStep === 4 || highlightStep === 4 ? (
                    <span className="step-card-beacon animate-pulse shrink-0">FINAL STEP</span>
                  ) : isStep4Done ? (
                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0">Ready</span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-[var(--text-heading)] shrink-0">Simulate</span>
                  )}
                </div>
                <p className="setup-step-desc">Simulate bill savings by trimming daily usage hours.</p>
              </div>
            </div>
          </section>
        )}

        {/* Real-Time Hardware Overload & Thermal Safety Watchdog Banner */}
        {isLive && power >= HARDWARE_CAUTION_LIMIT_WATTS && (
          <div
            role="alert"
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg transition-all animate-fade-in ${
              power >= HARDWARE_CRITICAL_LIMIT_WATTS
                ? "banner-critical-prototype animate-pulse"
                : "banner-caution-prototype"
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="shrink-0 mt-0.5">
                {power >= HARDWARE_CRITICAL_LIMIT_WATTS ? (
                  <AlertCircleIcon size={24} className="text-red-500 dark:text-red-400" />
                ) : (
                  <AlertTriangleIcon size={22} className="text-amber-600 dark:text-amber-400" />
                )}
              </span>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm tracking-wide">
                    {power >= HARDWARE_CRITICAL_LIMIT_WATTS
                      ? "CRITICAL OVERLOAD ALERT (≥2200W)"
                      : "HIGH POWER CAUTION (≥1800W)"}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full font-mono font-semibold bg-[var(--surface-sunken)] border border-current">
                    {formatWatts(power)} · {formatAmperes(current)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed max-w-3xl font-sans opacity-95">
                  {power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? "Critical overload detected (over 2,200 W, ~9.6 A) that can cause overheating of extension cord and wiring. UNPLUG IT IMMEDIATELY."
                    : "Power used is over 1,800 W (~7.8 A), close to extension cord limits. Keep testing brief to prevent overheating."}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right w-full sm:w-auto">
              <span className="text-xs font-mono font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-lg bg-[var(--surface-sunken)] border border-current/40 inline-block">
                {power >= HARDWARE_CRITICAL_LIMIT_WATTS ? "UNPLUG NOW" : "KEEP TESTING BRIEF"}
              </span>
            </div>
          </div>
        )}

        {/* Prominent Manual Lock Completion Banner (Live & Overnight Wake-Up Summary) */}
        {completedLockAlert && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 sm:p-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <BellIcon size={18} />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[var(--text-heading)]">
                    {completedLockAlert.title}
                  </span>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35">
                    {completedLockAlert.usageKwh.toFixed(3)} kWh · {formatPhp(completedLockAlert.cost)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {completedLockAlert.body}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (onOpenLockResult) {
                    onOpenLockResult(completedLockAlert.sessionId);
                  } else {
                    onNavigateTab?.("logs");
                  }
                }}
                className="btn-vercel-primary text-xs font-mono font-bold px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl flex-1 sm:flex-none min-w-0 overflow-hidden"
              >
                <span className="truncate">View Result</span>
              </button>
              {onDismissCompletedLockAlert && (
                <button
                  type="button"
                  onClick={() => onDismissCompletedLockAlert(completedLockAlert.sessionId)}
                  className="btn-vercel-ghost text-xs font-mono font-bold px-3 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl border border-[var(--border)] flex-1 sm:flex-none min-w-0 overflow-hidden"
                >
                  <span className="truncate">Dismiss</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* 3 Simplified Household Summary Cards (Peso & Action First; Technical Readings in 1-Tap Drawer Below) */}
        <section className="luminora-bento-grid luminora-bento-grid--simple" aria-label="Household energy overview cards">
          {/* Card 1: Monthly Bill & Budget */}
          <div className="luminora-card" role="region" aria-label="Estimated monthly bill and budget">
            <div className="ww-card-body-fill space-y-3">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <h2 className="luminora-card-title shrink-0">Monthly Bill</h2>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => (onAnalyzeAppliance ? onAnalyzeAppliance() : onNavigateTab?.("analysis"))}
                      className="overview-action-btn luminora-card-badge text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline inline-flex items-center justify-center gap-0.5 z-10 px-2.5 py-1 min-h-[44px] lg:min-h-[30px] rounded-md hover:bg-emerald-500/10 transition-colors"
                      title="Open savings calculator and monthly breakdown"
                    >
                      <span>Ways to Save →</span>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-2xl sm:text-3xl font-mono font-extrabold tracking-tight text-[var(--text-heading)] tabular-nums block">
                    {formatPhp(effectiveMonthlyForecast)}
                  </span>
                </div>

                {/* Monthly Budget Pacing Ribbon */}
                <div className="ww-budget-ribbon pt-2 border-t border-[var(--border-subtle)]">
                  <div className="ww-budget-ribbon-head">
                    <span className={`ww-budget-ribbon-status ${isOverBudget ? "is-over" : ""}`}>
                      {isOverBudget
                        ? `Over budget (${budgetPercent}%)`
                        : `${budgetPercent}% of ₱${monthlyBudget.toFixed(0)} budget`}
                    </span>
                    <span
                      className={`ww-budget-headroom-badge font-mono tabular-nums ${
                        isOverBudget ? "is-over" : budgetPercent > 80 ? "is-warn" : "is-safe"
                      }`}
                    >
                      {isOverBudget
                        ? `+₱${budgetDifference.toFixed(0)} over`
                        : `₱${Math.max(0, monthlyBudget - effectiveMonthlyForecast).toFixed(0)} left`}
                    </span>
                  </div>
                  <div className="ww-budget-ribbon-track" aria-hidden="true">
                    <div
                      className={`ww-budget-ribbon-fill ${
                        isOverBudget ? "is-over" : budgetPercent > 80 ? "is-warn" : "is-safe"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, budgetPercent))}%` }}
                    />
                    <div className="ww-budget-ribbon-threshold" style={{ left: "80%" }} />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--border)]">
                {isEditingBudget ? (
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">₱</span>
                      <input
                        type="number"
                        min="100"
                        max="50000"
                        value={budgetInput}
                        onChange={(e) => setBudgetInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleBudgetSubmit();
                          if (e.key === "Escape") setIsEditingBudget(false);
                        }}
                        aria-label="Monthly electricity budget in Pesos"
                        className="w-20 min-w-0 flex-1 px-2 py-1 min-h-[44px] sm:min-h-[34px] rounded-lg bg-[var(--surface)] border border-emerald-500 text-xs font-bold font-mono text-[var(--text-heading)]"
                        autoFocus
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleBudgetSubmit}
                      className="btn-vercel-primary text-xs px-3 py-1 min-h-[44px] sm:min-h-[34px] font-mono"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingBudget(false)}
                      className="btn-vercel-ghost text-xs px-2.5 py-1 min-h-[44px] sm:min-h-[34px] font-mono"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsEditingBudget(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline min-h-[44px] sm:min-h-[28px]"
                      title="Change monthly electricity budget goal"
                    >
                      <EditIcon size={11} />
                      <span>Edit Budget</span>
                    </button>
                    <button
                      type="button"
                      onClick={openTariffDialog}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)] hover:text-emerald-600 dark:hover:text-emerald-400 hover:underline min-h-[44px] sm:min-h-[28px]"
                      title="Change electricity rate per kWh"
                    >
                      <EditIcon size={11} />
                      <span>Edit Rate</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Live Smart Plug */}
          <div
            className="luminora-card cursor-pointer group"
            tabIndex={0}
            role="button"
            aria-label={isPaired ? "Live smart plug status card, click to open Live Monitor" : "Live smart plug status card, press Enter to connect smart plug"}
            onClick={() => {
              if (isPaired && onNavigateTab) onNavigateTab("monitor");
              else if (onOpenPairModal) onOpenPairModal();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (isPaired && onNavigateTab) onNavigateTab("monitor");
                else if (onOpenPairModal) onOpenPairModal();
              }
            }}
            title={isPaired ? "Click to open Live Monitor" : "Click to connect smart plug"}
          >
            <div className="ww-card-body-fill space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <h2 className="luminora-card-title truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    Smart Plug
                  </h2>
                  <span className={`luminora-card-badge text-xs px-2.5 py-0.5 rounded-full border font-bold tracking-wide inline-flex items-center gap-1 shrink-0 ${isLive ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35" : "bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border)]"}`}>
                    {isLive ? (
                      <>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                        <span>LIVE</span>
                      </>
                    ) : (
                      <span>{isPaired ? "STANDBY" : "NOT PAIRED"}</span>
                    )}
                  </span>
                </div>

                <div>
                  <span className="text-2xl sm:text-3xl font-mono font-extrabold tracking-tight text-[var(--text-heading)] tabular-nums block">
                    {formatWatts(power)}
                  </span>
                  <span className="luminora-metric-sub block mt-0.5">
                    {matchedAppliance
                      ? `Running: ${matchedAppliance.name}`
                      : isLive && power > 5
                      ? "Unsaved load"
                      : isLive
                      ? "Socket ready"
                      : isPaired
                      ? "Plugged out"
                      : "Not connected"}
                  </span>
                </div>

                {isLive && history.length >= 2 && (() => {
                  const pts = history.slice(-24);
                  const minV = Math.min(...pts);
                  const maxV = Math.max(...pts);
                  const span = Math.max(1, maxV - minV);
                  const coords = pts
                    .map((v, i) => {
                      const x = (i / Math.max(1, pts.length - 1)) * 100;
                      const y = 18 - ((v - minV) / span) * 14;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ");
                  return (
                    <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="ww-mini-sparkline" aria-hidden="true">
                      <polyline fill="none" stroke="var(--accent-live)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={coords} />
                    </svg>
                  );
                })()}
              </div>

              <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] min-h-[28px]">
                {isLive && power > 2 && (
                  <>
                    <span className="font-mono tabular-nums">~{formatPhp((power * rate) / 1000)}/hr</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 group-hover:underline shrink-0">
                  {isPaired ? "Live Monitor →" : "Connect →"}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Saved Appliances & Biggest Cost Driver */}
          <div
            className="luminora-card cursor-pointer group"
            tabIndex={0}
            role="button"
            aria-label="Saved appliances card, click to manage appliances"
            onClick={(e) => {
              e.stopPropagation();
              onNavigateTab ? onNavigateTab("appliances") : onOpenCalibration();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onNavigateTab ? onNavigateTab("appliances") : onOpenCalibration();
              }
            }}
            title="Click to manage your saved appliances"
          >
            <div className="ww-card-body-fill space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <h2 className="luminora-card-title truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                    Appliances
                  </h2>
                  <span className="luminora-card-badge text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-semibold group-hover:bg-emerald-500 group-hover:text-white transition-colors shrink-0">
                    {appliancesCount} Saved
                  </span>
                </div>

                <div>
                  <span className="text-lg sm:text-xl font-sans font-extrabold tracking-tight text-[var(--text-heading)] line-clamp-1 block">
                    {topCostAppliance ? topCostAppliance.name : "No appliances yet"}
                  </span>
                  {topCostAppliance && (
                    <span className="luminora-metric-sub block mt-0.5">
                      <span className="font-mono tabular-nums font-semibold">
                        {formatPhp(getEffectiveMonthlyCost(topCostAppliance, rate))}
                      </span>
                      /mo
                      {totalCalibratedMonthlyCost > 0
                        ? ` · ${Math.round((getEffectiveMonthlyCost(topCostAppliance, rate) / totalCalibratedMonthlyCost) * 100)}% of bill`
                        : ""}
                    </span>
                  )}
                </div>

                {costMixSegments.length >= 2 && (
                  <div className="ww-cost-mix-bar" aria-label="Appliance monthly cost mix">
                    {costMixSegments.map((seg) => (
                      <div
                        key={seg.id}
                        className="ww-cost-mix-seg"
                        style={{ width: `${Math.max(3, seg.pct)}%`, backgroundColor: seg.color }}
                        title={`${seg.name}: ${formatPhp(seg.cost)}/mo (${seg.pct}%)`}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] min-h-[28px]">
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 group-hover:underline shrink-0">
                  {appliancesCount > 0 ? "View All →" : "Add First →"}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* ====================================================================
          Ways to Save Today (Solid Sheet Band below 3 Hero Bento Cards)
          ==================================================================== */}
      {appliances.length > 0 && dashboardSavingTips.length > 0 && (
        <div className="ww-workspace-sheet">
          <section
            className="ww-sheet-band ww-sheet-band--savings space-y-4"
            aria-label="Ways to save on your electric bill"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <LightbulbIcon size={16} />
                </div>
                <h2 className="text-base font-bold tracking-tight text-[var(--text-heading)] min-w-0">
                  Ways to Save on Your Bill
                </h2>
              </div>

              <div className="ww-ways-to-save-actions">
                <button
                  type="button"
                  onClick={() => (onAnalyzeAppliance ? onAnalyzeAppliance() : onNavigateTab?.("analysis", "simulator"))}
                  className="btn-vercel-primary ww-touch-btn text-xs font-bold px-4 py-2 min-h-[44px] sm:min-h-[38px] w-full sm:w-auto rounded-[10px] inline-flex items-center justify-center gap-1.5"
                >
                  <TrendingDownIcon size={14} />
                  <span>Open Savings Calculator →</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-0 md:divide-x md:divide-[var(--border)] pt-4 border-t border-[var(--border-subtle)]">
              {dashboardSavingTips.map((tip, idx) => (
                <div
                  key={tip.id}
                  className={`flex flex-col justify-between gap-2 min-w-0 ${
                    idx === 0 ? "md:pr-6" : "md:pl-6 pt-4 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--text-heading)] leading-snug min-w-0 flex-1" style={{ minWidth: "160px" }}>
                      {tip.title}
                    </h3>
                    <span className="text-xs font-sans tabular-nums font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 shrink-0">
                      {tip.impactBadge}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {tip.actionableStep}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Step 1: In-Place Tariff Rate Dialog */}
      {isTariffModalOpen && onRateChange && (
        <TariffModal
          isOpen={isTariffModalOpen}
          onClose={handleCloseTariffModal}
          rate={rate}
          tariffSource={tariffSource}
          solecoConsumerType={solecoConsumerType}
          solecoInfo={solecoInfo}
          isRateConfirmed={isRateConfirmed}
          onRateChange={handleConfirmTariffRate}
        />
      )}
    </div>
  );
});
DashboardView.displayName = "DashboardView";
