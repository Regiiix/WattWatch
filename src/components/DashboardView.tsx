"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import type { TelemetryReading, ApplianceRecord, UsageSession, OfflineLogEntry } from "@/types";
import type { NilmMatchResult } from "@/lib/nilmEngine";
import type { PresenceState } from "@/hooks/useDeviceTelemetry";
import {
  formatPhp,
  formatWatts,
  formatVolts,
  formatAmperes,
  getLoadSeverity,
  getMonthlyCostSeverity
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
import { LiveSparkline } from "@/components/LiveSparkline";
import { ActiveSessionsCard } from "@/components/ActiveSessionsCard";
import { OfflineLogsCard } from "@/components/OfflineLogsCard";
import {
  ZapIcon,
  ActivityIcon,
  PlusIcon,
  ShieldCheckIcon,
  TrendingDownIcon,
  CheckIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  SlidersIcon,
  EditIcon,
  XIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  BellIcon,
  LockIcon,
  DownloadIcon,
  LightbulbIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";

const TariffModal = dynamic(
  () => import("@/components/TariffModal").then((m) => m.TariffModal),
  { ssr: false }
);
const AppliancePickerPopover = dynamic(
  () => import("@/components/ui/AppliancePickerPopover").then((m) => m.AppliancePickerPopover),
  { ssr: false }
);
const ManualLockConfirmModal = dynamic(
  () => import("@/components/ManualLockConfirmModal").then((m) => m.ManualLockConfirmModal),
  { ssr: false }
);
import {
  MANUAL_LOCK_DURATION_PRESETS,
  MIN_MANUAL_LOCK_HOURS,
  MAX_MANUAL_LOCK_HOURS,
  MIN_MANUAL_LOCK_MINUTES,
  MAX_MANUAL_LOCK_MINUTES,
  clampManualLockHours,
  clampManualLockMinutes,
  hoursToLockSeconds,
  minutesToLockSeconds,
  sanitizeDurationSeconds,
  formatLockDurationLabel,
  formatRemainingCountdown,
  formatLockEndClock,
  computeTimerProgressPct,
  type CompletedLockAlert
} from "@/lib/manualLockTimer";

interface DashboardViewProps {
  reading: TelemetryReading | null;
  isLive: boolean;
  presenceState?: PresenceState;
  lastPacketAt?: number | null;
  nilmResult?: NilmMatchResult | null;
  rate: number;
  isRateConfirmed?: boolean;
  onRateChange?: (newRate: number) => void;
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
  recentSessions?: UsageSession[];
  onClearSessionHistory?: () => void;
  disambiguatedId?: string | null;
  onDisambiguate?: (id: string | null) => void;
  manualLockedId?: string | null;
  manualLockStartedAtMs?: number | null;
  manualLockDurationSec?: number | null;
  manualLockExpiresAtMs?: number | null;
  onManualLockChange?: (id: string | null, durationSec?: number | null) => Promise<void> | void;
  completedLockAlert?: CompletedLockAlert | null;
  onDismissCompletedLockAlert?: (sessionId: string) => void;
  onOpenLockResult?: (sessionId: string) => void;
  expandHistorySignal?: number;
  lockWizardRequest?: {
    appliance: ApplianceRecord;
    durationSec: number | null;
    nonce: number;
  } | null;
  completionNotificationsArmed?: boolean;
  onEnableCompletionNotifications?: () => Promise<void> | void;
  onExpandApplianceRange?: (applianceId: string, observedMinW: number, observedMaxW: number) => void;
  isReturningUser?: boolean;
  userInitialEnergy?: number;
  userAccumulatedKwh?: number;
  onOpenPairModal?: () => void;
  onOpenCalibration: () => void;
  onNavigateTab?: (
    tab: "dashboard" | "analysis" | "appliances",
    focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline"
  ) => void;
  onAnalyzeAppliance?: (applianceId?: string) => void;
  highlightStep?: number | null;
  onClearHighlightStep?: () => void;
  showInstallBanner?: boolean;
  onInstallApp?: () => void;
  onDismissInstallBanner?: () => void;
  offlineLogs?: OfflineLogEntry[];
  onClearOfflineLogs?: () => void;
  userId?: string | null;
}

function getShowGuideStorageKey(userId?: string | null): string {
  return userId ? `wattwatch-show-guide-${userId}` : "wattwatch-show-guide-guest";
}

function getShowTechDetailsStorageKey(userId?: string | null): string {
  return userId ? `wattwatch-tech-details-${userId}` : "wattwatch-tech-details-guest";
}

interface LiveFreshnessBadgeProps {
  lastPacketTime: number;
  presenceState?: PresenceState;
}

const LiveFreshnessBadge: React.FC<LiveFreshnessBadgeProps> = React.memo(({
  lastPacketTime,
  presenceState = "ONLINE"
}) => {
  const [secondsAgo, setSecondsAgo] = useState<number>(0);

  useEffect(() => {
    const update = () => {
      setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastPacketTime) / 1000)));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [lastPacketTime]);

  const isDelayed = presenceState === "DELAYED";
  const badgeText = isDelayed
    ? `Slow Signal · ${secondsAgo}s`
    : secondsAgo <= 6
    ? "Live"
    : `Live · ${secondsAgo}s ago`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-mono tabular-nums whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-full border font-bold ${
        isDelayed
          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          isDelayed ? "bg-amber-500 animate-pulse" : "bg-emerald-500 animate-ping"
        }`}
      />
      {badgeText}
    </span>
  );
});
LiveFreshnessBadge.displayName = "LiveFreshnessBadge";

function useLockSecondTick(active: boolean): number {
  const [tickMs, setTickMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setTickMs(Date.now());
    const timer = window.setInterval(() => setTickMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return tickMs;
}

const ManualLockButtonLabel = React.memo(function ManualLockButtonLabel({
  lockedName,
  expiresAtMs
}: {
  lockedName: string | null;
  expiresAtMs: number | null | undefined;
}) {
  const tickMs = useLockSecondTick(Boolean(lockedName && expiresAtMs));
  if (!lockedName) {
    return <span className="truncate text-left min-w-0">Mode: Auto</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden text-left">
      <span className="min-w-0 truncate flex-1 font-semibold">Locked: {lockedName}</span>
      {expiresAtMs ? (
        <span className="shrink-0 tabular-nums text-emerald-700 dark:text-emerald-300 font-bold text-[11px] sm:text-xs">
          · {formatRemainingCountdown(expiresAtMs, tickMs)}
        </span>
      ) : null}
    </span>
  );
});

const ManualLockCountdownText = React.memo(function ManualLockCountdownText({
  expiresAtMs,
  fallbackText
}: {
  expiresAtMs: number | null | undefined;
  fallbackText: string;
}) {
  const tickMs = useLockSecondTick(Boolean(expiresAtMs));
  return (
    <>
      {expiresAtMs
        ? `${formatRemainingCountdown(expiresAtMs, tickMs)} · ${formatLockEndClock(expiresAtMs, tickMs)}`
        : fallbackText}
    </>
  );
});

const ManualLockProgressBar = React.memo(function ManualLockProgressBar({
  startedAtMs,
  expiresAtMs,
  durationSec
}: {
  startedAtMs: number | null | undefined;
  expiresAtMs: number;
  durationSec: number | null | undefined;
}) {
  const tickMs = useLockSecondTick(true);
  return (
    <div className="w-full h-1.5 rounded-full bg-emerald-500/20 overflow-hidden">
      <div
        className="h-full bg-emerald-600 transition-all duration-700"
        style={{
          width: `${computeTimerProgressPct(startedAtMs, expiresAtMs, tickMs, durationSec)}%`
        }}
      />
    </div>
  );
});

export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  reading,
  isLive,
  presenceState,
  lastPacketAt = null,
  nilmResult: nilmResultProp,
  rate,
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
  recentSessions = [],
  onClearSessionHistory,
  disambiguatedId,
  onDisambiguate,
  manualLockedId,
  manualLockStartedAtMs = null,
  manualLockDurationSec = null,
  manualLockExpiresAtMs = null,
  onManualLockChange,
  completedLockAlert = null,
  onDismissCompletedLockAlert,
  onOpenLockResult,
  expandHistorySignal = 0,
  lockWizardRequest = null,
  completionNotificationsArmed = false,
  onEnableCompletionNotifications,
  onExpandApplianceRange,
  isReturningUser = false,
  userInitialEnergy = 0,
  userAccumulatedKwh = 0,
  onOpenPairModal,
  onOpenCalibration,
  onNavigateTab,
  onAnalyzeAppliance,
  highlightStep = null,
  onClearHighlightStep,
  showInstallBanner = false,
  onInstallApp,
  onDismissInstallBanner,
  offlineLogs = [],
  onClearOfflineLogs,
  userId = null
}) => {
  const { success: toastSuccess } = useToast();
  const canCalibrate = isBaselineMeasured || appliancesCount > 0;
  const effectivePresence: PresenceState = presenceState ?? (isLive ? "ONLINE" : "OFFLINE");
  const showGuideStorageKey = getShowGuideStorageKey(userId);
  const showTechDetailsStorageKey = getShowTechDetailsStorageKey(userId);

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
  const [showTechDetails, setShowTechDetails] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(showTechDetailsStorageKey);
      if (saved !== null) return saved === "true";
    } catch (_) {
      // Ignore storage access errors
    }
    return false;
  });
  const hasUserToggledGuideRef = useRef<boolean>(false);

  const showTechDetailsRef = useRef<boolean>(showTechDetails);
  showTechDetailsRef.current = showTechDetails;

  const handleToggleTechDetails = (visible: boolean) => {
    setShowTechDetails(visible);
    showTechDetailsRef.current = visible;
    if (visible) {
      setHistory([...historyRef.current]);
    }
    try {
      localStorage.setItem(showTechDetailsStorageKey, String(visible));
    } catch (_) {
      // Ignore storage access errors
    }
  };

  // Derived telemetry freshness & heartbeat timestamp (avoids redundant 1 Hz setState commit pass)
  const lastPacketFallbackRef = useRef<number>(lastPacketAt || reading?.timestamp || 0);
  if (isLive && reading) {
    const incomingTs = lastPacketAt || reading.timestamp || 0;
    if (incomingTs > 0) {
      lastPacketFallbackRef.current = incomingTs;
    }
  }
  useEffect(() => {
    if (lastPacketFallbackRef.current === 0) {
      lastPacketFallbackRef.current = Date.now();
    }
  }, []);
  const lastPacketTime =
    (isLive && reading ? lastPacketAt || reading.timestamp || 0 : 0) ||
    lastPacketAt ||
    lastPacketFallbackRef.current;
  const [showTroubleshoot, setShowTroubleshoot] = useState<boolean>(false);

  // Step 1: In-Place Tariff Rate Dialog State
  const [isTariffModalOpen, setIsTariffModalOpen] = useState<boolean>(false);
  const handleCloseTariffModal = useCallback(() => setIsTariffModalOpen(false), []);
  const handleConfirmTariffRate = useCallback(
    (newRate: number) => {
      onRateChange?.(newRate);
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
    try {
      const savedTech = localStorage.getItem(showTechDetailsStorageKey);
      const nextTech = savedTech === "true";
      setShowTechDetails(nextTech);
      showTechDetailsRef.current = nextTech;
      if (nextTech) {
        setHistory([...historyRef.current]);
      }
    } catch (_) {
      setShowTechDetails(false);
      showTechDetailsRef.current = false;
    }
  }, [showGuideStorageKey, showTechDetailsStorageKey]);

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
  // Subtract baseline only when calibrated by user; uncalibrated state shows raw physical sensor draw
  const power = isBaselineMeasured ? Math.max(0, rawPower - baselineWatts) : rawPower;

  // Per-account isolated energy: subtract user initial energy baseline and add user accumulated kWh
  const rawEnergy = isLive && reading ? reading.energy : 0;
  const userEnergy =
    isLive && rawEnergy > 0
      ? userAccumulatedKwh + Math.max(0, rawEnergy - userInitialEnergy)
      : userAccumulatedKwh;

  const voltage = isLive && reading ? reading.voltage : 0;
  const current = isLive && reading ? reading.current : 0;
  const frequency = isLive && reading ? reading.frequency ?? 60 : 0;

  // Real-time telemetry history ring buffer (only triggers UI re-renders while Technical Details is open)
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
        if (showTechDetailsRef.current) {
          setHistory(zeroed);
        }
      }
      if (nilmResultProp === undefined) {
        setNilmWindow((prev) => (prev.length === 0 ? prev : []));
      }
      return;
    }
    if (!isLive || !reading) return;
    const pktTs = reading.timestamp || Date.now();
    if (pktTs === lastSparkTimestampRef.current) return;
    lastSparkTimestampRef.current = pktTs;
    const nextHistory = [...historyRef.current.slice(-11), power];
    historyRef.current = nextHistory;
    historyResetRef.current = false;
    if (showTechDetailsRef.current) {
      setHistory(nextHistory);
    }
    if (nilmResultProp === undefined) {
      setNilmWindow((prev) => [...prev.slice(-11), power]);
    }
  }, [power, isLive, effectivePresence, reading, reading?.timestamp, nilmResultProp]);

  // User-assisted session disambiguation override for same-wattage appliances
  const [localDisambiguatedId, setLocalDisambiguatedId] = useState<string | null>(null);
  const userDisambiguatedId = disambiguatedId !== undefined ? disambiguatedId : localDisambiguatedId;
  const setUserDisambiguatedId = (id: string | null) => {
    setLocalDisambiguatedId(id);
    if (onDisambiguate) onDisambiguate(id);
  };

  // Manual Single-Appliance Tracking Lock (bypasses ±15% envelope for wide-swing loads)
  const [localManualLockedId, setLocalManualLockedId] = useState<string | null>(null);
  const [localLockDurationSec, setLocalLockDurationSec] = useState<number | null>(null);
  const [localLockStartedAtMs, setLocalLockStartedAtMs] = useState<number | null>(null);
  const [localLockExpiresAtMs, setLocalLockExpiresAtMs] = useState<number | null>(null);

  const effectiveManualLockedId = manualLockedId !== undefined ? manualLockedId : localManualLockedId;
  const effectiveLockStartedAtMs =
    manualLockedId !== undefined ? manualLockStartedAtMs : localLockStartedAtMs;
  const effectiveLockDurationSec =
    manualLockedId !== undefined ? manualLockDurationSec : localLockDurationSec;
  const effectiveLockExpiresAtMs =
    manualLockedId !== undefined ? manualLockExpiresAtMs : localLockExpiresAtMs;

  const setEffectiveManualLockedId = async (id: string | null, durationSec: number | null = null) => {
    const safeDur = id ? sanitizeDurationSeconds(durationSec) : null;
    const now = Date.now();
    setLocalManualLockedId(id);
    setLocalLockDurationSec(safeDur);
    setLocalLockStartedAtMs(id ? now : null);
    setLocalLockExpiresAtMs(id && safeDur ? now + safeDur * 1000 : null);
    if (onManualLockChange) {
      await onManualLockChange(id, safeDur);
    }
  };

  const [isTrackModeMenuOpen, setIsTrackModeMenuOpen] = useState<boolean>(false);
  const [popoverDurationSec, setPopoverDurationSec] = useState<number | null>(null);
  const [pendingConfirmLock, setPendingConfirmLock] = useState<{
    appliance: ApplianceRecord | null;
    initialStep: 1 | 2;
    initialDurationSec: number | null;
    isUpdatingExistingLock: boolean;
  } | null>(null);
  const trackMenuRef = useRef<HTMLDivElement | null>(null);
  const trackMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [observedLockRange, setObservedLockRange] = useState<{ id: string; min: number; max: number } | null>(null);

  const lockedAppliance = useMemo(
    () => (effectiveManualLockedId ? appliances.find((a) => a.id === effectiveManualLockedId) ?? null : null),
    [effectiveManualLockedId, appliances]
  );

  const effectivePopoverDurationSec = sanitizeDurationSeconds(popoverDurationSec);

  const handleOpenLockWizard = () => {
    setIsTrackModeMenuOpen(false);
    setPendingConfirmLock({
      appliance: lockedAppliance,
      initialStep: 1,
      initialDurationSec: sanitizeDurationSeconds(effectiveLockDurationSec) ?? effectivePopoverDurationSec,
      isUpdatingExistingLock: Boolean(lockedAppliance)
    });
  };

  const handleRequestLockConfirm = (appliance: ApplianceRecord, isUpdatingExistingLock = false) => {
    const initialDur = isUpdatingExistingLock
      ? sanitizeDurationSeconds(effectiveLockDurationSec)
      : effectivePopoverDurationSec;
    setIsTrackModeMenuOpen(false);
    setPendingConfirmLock({
      appliance,
      initialStep: 2,
      initialDurationSec: initialDur,
      isUpdatingExistingLock
    });
  };

  useEffect(() => {
    if (!lockWizardRequest) return;
    setIsTrackModeMenuOpen(false);
    setPendingConfirmLock({
      appliance: lockWizardRequest.appliance,
      initialStep: 2,
      initialDurationSec: sanitizeDurationSeconds(lockWizardRequest.durationSec),
      isUpdatingExistingLock: false
    });
  }, [lockWizardRequest]);

  // Close Manual Tracking popover on outside click or Escape key
  useEffect(() => {
    if (!isTrackModeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-appliance-picker-portal="true"]')) return;
      if (trackMenuRef.current && !trackMenuRef.current.contains(target as Node)) {
        setIsTrackModeMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsTrackModeMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isTrackModeMenuOpen]);

  // Reset or update observed live min/max range while a Manual Lock appliance is drawing >= 2W
  useEffect(() => {
    if (!effectiveManualLockedId || !lockedAppliance) {
      setObservedLockRange(null);
      return;
    }
    if (!isLive || power < 2) return;
    setObservedLockRange((prev) => {
      if (!prev || prev.id !== effectiveManualLockedId) {
        return { id: effectiveManualLockedId, min: power, max: power };
      }
      const nextMin = Math.min(prev.min, power);
      const nextMax = Math.max(prev.max, power);
      if (nextMin === prev.min && nextMax === prev.max) return prev;
      return { id: effectiveManualLockedId, min: nextMin, max: nextMax };
    });
  }, [effectiveManualLockedId, lockedAppliance, isLive, power]);

  // Auto-reset manual disambiguation selection when power drops to idle / unplugged (< 2 W)
  useEffect(() => {
    if (power < 2 && userDisambiguatedId !== null) {
      setLocalDisambiguatedId(null);
      if (onDisambiguate) onDisambiguate(null);
    }
  }, [power, userDisambiguatedId, onDisambiguate]);

  // Semantic severity tiers
  const loadSeverity = getLoadSeverity(power);
  const costPerMonth = (power * rate * 8 * 30) / 1000;

  const peakWatts = showTechDetails ? Math.max(...history, power) : 0;
  const avgWatts = showTechDetails && history.length > 0
    ? history.reduce((sum, val) => sum + val, 0) / history.length
    : 0;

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
    return disaggregateActiveLoad(smoothedNilmPower, appliances, userDisambiguatedId, {
      voltage,
      current,
      pf: reading?.pf,
      frequency,
      previousActiveIds,
      powerHistory: nilmWindow.length > 0 ? nilmWindow : historyRef.current,
      manualLockApplianceId: effectiveManualLockedId
    });
  }, [
    nilmResultProp,
    isLive,
    smoothedNilmPower,
    appliances,
    userDisambiguatedId,
    voltage,
    current,
    reading?.pf,
    frequency,
    previousActiveIds,
    nilmWindow,
    effectiveManualLockedId
  ]);

  const nilmResult = nilmResultProp !== undefined ? nilmResultProp : localNilmResult;

  const matchedAppliance = nilmResult?.primaryMatch ?? null;
  const isAmbiguous = nilmResult?.isAmbiguous ?? false;
  const nilmCandidates = nilmResult?.candidates ?? [];
  const nilmConfidence = nilmResult && nilmResult.confidenceScore > 0
    ? `${nilmResult.confidenceScore.toFixed(1)}%`
    : null;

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
  const monthlyBillSeverity = getMonthlyCostSeverity(effectiveMonthlyForecast);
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
    setIsTariffModalOpen(true);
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
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="ww-analysis-page-title">Home Overview</h1>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isLive ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                    }`}
                    title={isLive ? "Smart plug live" : "Smart plug standby"}
                  />
                </div>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                  Welcome to WattWatch · {appliancesCount} {appliancesCount === 1 ? "appliance" : "appliances"} tracked · {isLive ? "Plug online" : "Plug on standby"}
                </p>
              </div>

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
          ) : (
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2.5 sm:gap-6">
              <div className="max-w-4xl min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-xs font-sans font-bold bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 mb-1.5 sm:mb-3">
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Welcome to WattWatch<span className="hidden sm:inline"> · Smart IoT Energy Monitor</span></span>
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
                <p className="luminora-hero-subtitle hidden sm:block">
                  See what is running, how much it costs in Pesos, and simple ways to save every month.
                </p>
              </div>

              {/* Quick Setup Checklist Collapsible Trigger */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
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
                    <span className="text-xs font-mono font-bold text-[var(--text-heading)] shrink-0">₱{rate.toFixed(2)}/kWh</span>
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
                      : "HIGH LOAD CAUTION (≥1800W)"}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full font-mono font-semibold bg-[var(--surface-sunken)] border border-current">
                    {formatWatts(power)} · {formatAmperes(current)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed max-w-3xl font-sans opacity-95">
                  {power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? "Critical overload detected (over 2,200 W, ~9.6 A) that can cause overheating of extension cord and wiring. UNPLUG THE LOAD IMMEDIATELY."
                    : "Continuous power draw exceeds 1,800 W (~7.8 A). Approaching extension cord capacity. Keep testing brief to prevent thermal overload."}
                </p>
              </div>
            </div>
            <div className="shrink-0 text-right w-full sm:w-auto">
              <span className="text-xs font-mono font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-lg bg-[var(--surface-sunken)] border border-current/40 inline-block">
                {power >= HARDWARE_CRITICAL_LIMIT_WATTS ? "UNPLUG LOAD" : "KEEP TESTING BRIEF"}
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
                    const trackerEl = document.getElementById("appliance-usage-tracker");
                    trackerEl?.scrollIntoView({ behavior: "smooth", block: "center" });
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
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-2xl sm:text-3xl font-mono font-extrabold tracking-tight text-[var(--text-heading)] tabular-nums">
                      {formatPhp(effectiveMonthlyForecast)}
                    </span>
                    <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${monthlyBillSeverity.badgeClass}`}>
                      {monthlyBillSeverity.label}
                    </span>
                  </div>
                  <span className="luminora-metric-sub block mt-0.5">
                    Estimated 30-day bill at <span className="font-mono tabular-nums">₱{rate.toFixed(2)}/kWh</span>
                  </span>
                </div>

                {/* Monthly Budget Pacing Ribbon */}
                <div className="ww-budget-ribbon pt-2 border-t border-[var(--border-subtle)]">
                  <div className="ww-budget-ribbon-head">
                    <span className={`ww-budget-ribbon-status ${isOverBudget ? "is-over" : ""}`}>
                      {isOverBudget
                        ? `Over ₱${monthlyBudget.toFixed(0)} budget (${budgetPercent}%)`
                        : `Within ₱${monthlyBudget.toFixed(0)} budget (${budgetPercent}%)`}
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
                      onClick={() => setIsTariffModalOpen(true)}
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
            aria-label="Live smart plug status card, press Enter to manage smart plug"
            onClick={() => {
              if (onOpenPairModal) onOpenPairModal();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (onOpenPairModal) onOpenPairModal();
              }
            }}
            title={isPaired ? (isLive ? "Smart plug connected and live. Click to manage." : "Smart plug paired on standby. Click to manage.") : "Click to connect smart plug"}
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
                      ? "New unsaved appliance detected"
                      : isLive
                      ? "Socket ready — plug in an appliance"
                      : isPaired
                      ? "Plug into wall outlet to see live power"
                      : "Tap to connect your WattWatch plug"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="ww-card-micro-row">
                    {isLive ? (
                      <>
                        <span className="text-[var(--text-muted)] font-medium">Mains</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">
                          {formatVolts(voltage)} · {formatAmperes(current)}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[var(--text-muted)] font-medium">Idle offset</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">
                          {baselineWatts > 0 ? formatWatts(baselineWatts) : "Not set"}
                        </span>
                      </>
                    )}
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
              </div>

              <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] min-h-[28px]">
                <span>
                  {isLive && power > 2
                    ? <span className="font-mono tabular-nums">~{formatPhp((power * rate) / 1000)}/hr</span>
                    : isPaired
                    ? "Paired"
                    : "Setup needed"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 group-hover:underline shrink-0">
                  Manage →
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
                  <span className="luminora-metric-sub block mt-0.5">
                    {topCostAppliance
                      ? <>Biggest cost: <span className="font-mono tabular-nums font-semibold">{formatPhp(getEffectiveMonthlyCost(topCostAppliance, rate))}</span>/month</>
                      : "Add an appliance to see its monthly Peso cost"}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="ww-card-micro-row">
                    {topCostAppliance && totalCalibratedMonthlyCost > 0 ? (
                      <>
                        <span className="text-[var(--text-muted)] font-medium">Top driver share</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">
                          {Math.round((getEffectiveMonthlyCost(topCostAppliance, rate) / totalCalibratedMonthlyCost) * 100)}% of monthly bill
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[var(--text-muted)] font-medium">Profiles</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text-heading)]">
                          Ready to calibrate
                        </span>
                      </>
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
              </div>

              <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] min-h-[28px]">
                <span>
                  {appliancesCount > 0
                    ? `${appliancesCount} ${appliancesCount === 1 ? "profile" : "profiles"}`
                    : "Takes 10s"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300 group-hover:underline shrink-0">
                  {appliancesCount > 0 ? "View All →" : "Add First →"}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="ww-workspace-sheet">
      {/* ====================================================================
          Ways to Save Today (Solid Sheet Band below 3 Hero Bento Cards)
          ==================================================================== */}
      {appliances.length > 0 && dashboardSavingTips.length > 0 && (
        <section
          className="ww-sheet-band ww-sheet-band--savings space-y-4"
          aria-label="Ways to save on your electric bill"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <LightbulbIcon size={16} />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold tracking-tight text-[var(--text-heading)]">
                  Ways to Save on Your Bill
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Simple habits based on your {appliances.length} saved {appliances.length === 1 ? "appliance" : "appliances"}
                </p>
              </div>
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
      )}

      {/* ====================================================================
          Unified Live Appliance Status (Solid Sheet Band)
          ==================================================================== */}
      <section
        className={`ww-sheet-band ${
          appliances.length > 0 && dashboardSavingTips.length > 0
            ? "border-t border-[var(--border)]"
            : ""
        } ${isTrackModeMenuOpen ? "relative z-40" : "relative z-10"}`}
        style={{ overflow: "visible" }}
        aria-label="Real-time appliance detection status"
      >
        <div className="min-w-0 max-w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 sm:pb-3 mb-2.5 sm:mb-3.5 border-b border-[var(--border)] min-w-0 max-w-full">
            <div className="flex items-start justify-between sm:justify-start gap-2.5 min-w-0 w-full sm:w-auto">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                    isLive
                      ? "bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                      : "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-muted)]"
                  }`}
                >
                  <ActivityIcon size={16} />
                </div>
                <div className="min-w-0">
                  <h2 className="ww-section-heading text-base font-bold text-[var(--text-heading)] tracking-tight truncate">
                    Currently Running
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {isLive
                      ? "Live circuit detection and automatic power matching"
                      : "Waiting for load draw above 2 W on your smart plug"}
                  </p>
                </div>
              </div>
              {/* Compact Live Status Badge on mobile header */}
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold shrink-0 sm:hidden ${
                isLive
                  ? power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? "bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/45"
                    : power >= HARDWARE_CAUTION_LIMIT_WATTS
                      ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/45"
                      : "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-500/45"
                  : "ww-gradient-badge"
              }`}>
                {isLive ? <span className="font-mono tabular-nums">{formatWatts(power)}</span> : "Offline"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full justify-start sm:justify-end">
              {/* Full Power Badge on tablet and desktop */}
              <span className={`hidden sm:inline-flex text-xs px-2.5 py-1 rounded-full border font-semibold max-w-full truncate ${
                isLive
                  ? power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35"
                    : power >= HARDWARE_CAUTION_LIMIT_WATTS
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35"
                      : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35"
                  : "ww-gradient-badge"
              }`}>
                {isLive
                  ? power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? `${formatWatts(power)} · Overload Warning (≥2200W)`
                    : power >= HARDWARE_CAUTION_LIMIT_WATTS
                      ? `${formatWatts(power)} · High Power Alert (≥1800W)`
                      : `${formatWatts(power)} · Safe Power Level`
                  : "Plug Offline"}
              </span>

              {appliances.length > 0 && (
                <div className="relative min-w-0 w-full sm:w-auto max-w-full sm:max-w-xs shrink" ref={trackMenuRef}>
                  <button
                    ref={trackMenuTriggerRef}
                    type="button"
                    onClick={handleOpenLockWizard}
                    aria-expanded={Boolean(pendingConfirmLock)}
                    aria-haspopup="dialog"
                    className={`inline-flex items-center justify-between sm:justify-start gap-1.5 text-xs px-3 py-1.5 min-h-[44px] sm:min-h-[38px] w-full sm:w-auto max-w-full min-w-0 rounded-full border font-semibold transition-all overflow-hidden ${
                      lockedAppliance || Boolean(pendingConfirmLock)
                        ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/45"
                        : "bg-[var(--surface)] text-[var(--text-heading)] border-[var(--border)] hover:border-[var(--border-hover)]"
                    }`}
                    title="Choose Auto Detect or lock tracking to one specific saved appliance"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
                      {lockedAppliance ? <LockIcon size={13} className="shrink-0 text-emerald-700 dark:text-emerald-300" /> : <SlidersIcon size={13} className="shrink-0 text-[var(--text-muted)]" />}
                      <ManualLockButtonLabel
                        lockedName={lockedAppliance?.name ?? null}
                        expiresAtMs={effectiveLockExpiresAtMs}
                      />
                    </span>
                    <ChevronDownIcon size={13} className={`shrink-0 ml-1 transition-transform ${pendingConfirmLock ? "rotate-180" : ""}`} />
                  </button>

                  {isTrackModeMenuOpen && (
                    <AppliancePickerPopover
                      isOpen={isTrackModeMenuOpen}
                      onClose={() => setIsTrackModeMenuOpen(false)}
                      appliances={appliances}
                      selectedIds={effectiveManualLockedId ? [effectiveManualLockedId] : []}
                      onToggleOrSelect={(id) => {
                        const target = appliances.find((a) => a.id === id);
                        if (target) {
                          handleRequestLockConfirm(target, effectiveManualLockedId === target.id);
                        }
                      }}
                      title="Track One Appliance Only"
                      trailingLabel="Saved Power"
                      subtitle="Step 1 of 3 · Choose the appliance to track."
                      mode="single"
                      align="right"
                      triggerRef={trackMenuTriggerRef}
                      ariaLabel="Appliance tracking mode"
                      topOption={{
                        label: "Auto Detect (All Saved Appliances)",
                        description: "Automatically matches any saved appliance",
                        isSelected: !effectiveManualLockedId,
                        onSelect: () => {
                          void setEffectiveManualLockedId(null, null);
                        }
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Active Appliance Detection State (Flat inside card — no nested box-in-box) */}
          <div className="pt-0.5">
                {matchedAppliance ? (
                  <div>
                    {/* Top Section: Appliance Identity & Setting Badges */}
                    <div className="flex items-start gap-3 min-w-0 w-full">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                        {getApplianceIcon(matchedAppliance.name, 22, "", matchedAppliance.category)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="font-bold text-base text-[var(--text-heading)] break-words [overflow-wrap:anywhere] leading-snug">
                            {matchedAppliance.name}
                          </span>
                          <span className={`inline-flex items-center self-start sm:self-auto whitespace-nowrap text-xs font-mono px-2.5 py-0.5 rounded-full font-bold border shrink-0 ${
                            nilmResult?.method === "manual_lock"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                              : isAmbiguous
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                                : nilmResult?.isMultiLoad
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                          }`}>
                            {nilmResult?.method === "manual_lock"
                              ? "Manual Lock · Direct"
                              : isAmbiguous
                                ? (userDisambiguatedId ? "Confirmed Match" : `Similar Loads (${nilmCandidates.length})`)
                                : nilmResult?.isMultiLoad && nilmResult.activeAppliances
                                  ? `${nilmResult.activeAppliances.length} Running Together`
                                  : "Appliance Detected"}
                          </span>
                        </div>
                        <div className="flex items-center gap-x-2.5 gap-y-1.5 mt-1.5 flex-wrap text-xs font-mono text-[var(--text-muted)]">
                          {(() => {
                            const closestMode =
                              matchedAppliance.modes && matchedAppliance.modes.length > 0
                                ? matchedAppliance.modes.reduce((prev, curr) =>
                                    Math.abs(curr.watts - power) < Math.abs(prev.watts - power) ? curr : prev
                                  )
                                : null;

                            if (closestMode && !nilmResult?.isMultiLoad) {
                              const minWatts = Math.min(...matchedAppliance.modes!.map((m) => m.watts));
                              const maxWatts = Math.max(...matchedAppliance.modes!.map((m) => m.watts));
                              const isEco = closestMode.watts === minWatts && matchedAppliance.modes!.length > 1;
                              const diffWatts = maxWatts - closestMode.watts;
                              const dailySavings = (diffWatts * (matchedAppliance.dailyHours ?? 4) * rate) / 1000;

                              return (
                                <>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    Setting: {closestMode.name}
                                  </span>
                                  <span className="font-semibold text-[var(--text-heading)]">Typical Draw: ~{closestMode.watts.toFixed(0)} W</span>
                                  {isEco && diffWatts > 5 && (
                                    <span className="inline-flex items-center whitespace-nowrap text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30 text-xs shrink-0">
                                      Eco Mode (Saves ~₱{dailySavings.toFixed(2)}/day)
                                    </span>
                                  )}
                                </>
                              );
                            }
                            return (
                              <span className="font-semibold text-[var(--text-heading)]">Typical Draw: ~{matchedAppliance.signatureWatts.toFixed(0)} W</span>
                            );
                          })()}
                        </div>
                        {nilmResult?.isMultiLoad && nilmResult.activeAppliances && nilmResult.activeAppliances.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            {nilmResult.activeAppliances.map((item) => (
                              <span
                                key={item.appliance.id}
                                className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold"
                              >
                                {getApplianceIcon(item.appliance.name, 11, "", item.appliance.category)}
                                <span>{item.appliance.name}</span>
                                <span className="opacity-80">~{item.attributedWatts.toFixed(0)}W</span>
                              </span>
                            ))}
                            {(nilmResult.unattributedResidualWatts ?? 0) > 5 && (
                              <span className="inline-flex items-center text-xs font-mono px-2 py-0.5 rounded-md bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)]">
                                Other ~{(nilmResult.unattributedResidualWatts ?? 0).toFixed(0)}W
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Dedicated Bottom Telemetry & Quick Action Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 mt-3 pt-2.5 border-t border-[var(--border)] w-full">
                      <div className="min-w-0">
                        <span className={`text-xs sm:text-sm font-mono font-bold block ${
                          nilmResult?.method === "manual_lock"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : isAmbiguous ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                        }`}>
                          {nilmResult?.method === "manual_lock"
                            ? `${formatWatts(power)} Live`
                            : nilmConfidence ? `${nilmConfidence} Match` : "Active Match"}
                        </span>
                        <span className="text-xs font-mono text-[var(--text-muted)] block truncate">
                          {nilmResult?.method === "manual_lock"
                            ? "Direct Power Tracking"
                            : isAmbiguous ? "Similar Power Draw" : "Current Power Draw"}
                        </span>
                      </div>
                      {(onAnalyzeAppliance || onNavigateTab) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onAnalyzeAppliance) {
                              onAnalyzeAppliance(matchedAppliance.id);
                            } else if (onNavigateTab) {
                              onNavigateTab("analysis", "simulator");
                            }
                          }}
                          className="ww-touch-btn inline-flex items-center justify-center text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300 hover:underline px-3.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg bg-emerald-500/12 border border-emerald-500/25 whitespace-nowrap shrink-0 self-start sm:self-auto"
                        >
                          See Ways to Save →
                        </button>
                      )}
                    </div>

                    {/* Manual Single-Appliance Tracking Banner, Countdown Timer, Contamination Caution & Range Learning */}
                    {nilmResult?.method === "manual_lock" && (
                      <div className="mt-3 pt-2.5 border-t border-[var(--border)] space-y-2">
                        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <span className="flex items-start gap-2 text-emerald-800 dark:text-emerald-200 font-medium leading-relaxed">
                              <ShieldCheckIcon size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                              <span>
                                Single-Appliance Mode: Keep <strong>only {matchedAppliance.name}</strong> plugged in · Cloud tracks 24/7 even if you close browser tabs or shut down.
                              </span>
                            </span>
                            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center shrink-0 pt-1 sm:pt-0">
                              <button
                                type="button"
                                onClick={() => handleRequestLockConfirm(matchedAppliance, true)}
                                className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 px-3 py-2 min-h-[44px] sm:min-h-[32px] rounded-lg bg-[var(--surface)] border border-emerald-500/35 hover:border-emerald-500 transition-colors text-center justify-center flex items-center"
                              >
                                {effectiveLockDurationSec ? "Change Timer" : "Set Timer"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void setEffectiveManualLockedId(null, null)}
                                className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline px-3 py-2 min-h-[44px] sm:min-h-[32px] rounded-lg bg-emerald-500/15 text-center justify-center flex items-center"
                              >
                                Switch to Auto
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-col xs:flex-row xs:items-center justify-between gap-2 pt-2 border-t border-emerald-500/20 font-mono text-xs">
                            <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-200 min-w-0">
                              <ClockIcon size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="font-bold truncate">
                                <ManualLockCountdownText
                                  expiresAtMs={effectiveLockExpiresAtMs}
                                  fallbackText="No Timer Limit · Tracks until unlocked or unplugged"
                                />
                              </span>
                            </div>
                            {onEnableCompletionNotifications && (
                              completionNotificationsArmed ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold shrink-0">
                                  <BellIcon size={12} />
                                  <span>Alert Ready</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void onEnableCompletionNotifications()}
                                  className="ww-touch-btn inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:underline px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg shrink-0"
                                >
                                  <BellIcon size={12} />
                                  <span>Notify When Done</span>
                                </button>
                              )
                            )}
                          </div>

                          {effectiveLockExpiresAtMs && (
                            <ManualLockProgressBar
                              startedAtMs={effectiveLockStartedAtMs}
                              expiresAtMs={effectiveLockExpiresAtMs}
                              durationSec={effectiveLockDurationSec}
                            />
                          )}
                        </div>

                        {power > Math.max(matchedAppliance.maxWatts || matchedAppliance.signatureWatts, matchedAppliance.signatureWatts) * 1.6 + 20 && (
                          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                            <AlertTriangleIcon size={14} className="shrink-0 text-amber-500" />
                            <span>
                              Draw ({formatWatts(power)}) is much higher than {matchedAppliance.name}&apos;s ~{formatWatts(matchedAppliance.signatureWatts)} profile — check that no second device is plugged in.
                            </span>
                          </div>
                        )}

                        {(() => {
                          if (!observedLockRange || !onExpandApplianceRange) return null;
                          const savedMin = matchedAppliance.minWatts > 0 ? matchedAppliance.minWatts : matchedAppliance.signatureWatts * 0.85;
                          const savedMax = matchedAppliance.maxWatts > 0 ? matchedAppliance.maxWatts : matchedAppliance.signatureWatts * 1.15;
                          if (observedLockRange.min >= savedMin - 1.5 && observedLockRange.max <= savedMax + 1.5) return null;
                          const proposedMin = parseFloat(Math.max(1.5, Math.min(savedMin, observedLockRange.min)).toFixed(1));
                          const proposedMax = parseFloat(Math.max(savedMax, observedLockRange.max).toFixed(1));
                          return (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs">
                              <span className="text-[var(--text-muted)] leading-relaxed">
                                Live watts stretched outside the saved ±15% envelope ({proposedMin}–{proposedMax} W observed).
                              </span>
                              <button
                                type="button"
                                onClick={() => onExpandApplianceRange(matchedAppliance.id, proposedMin, proposedMax)}
                                className="ww-touch-btn text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline px-3 py-2 min-h-[44px] sm:min-h-[32px] rounded-lg bg-emerald-500/15 border border-emerald-500/30 shrink-0 w-full sm:w-auto text-center"
                              >
                                Widen Auto Range ({proposedMin}–{proposedMax} W)
                              </button>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Interactive 1-Click Candidate Switcher / Disambiguation Tray when overlapping signatures exist */}
                    {isAmbiguous && nilmCandidates.length > 1 && (
                      <div className="mt-3 pt-2.5 border-t border-[var(--border)] animate-fade-in">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                            <AlertTriangleIcon size={14} className="shrink-0" />
                            <span>{nilmCandidates.length} appliances share this power level (~{formatWatts(power)})</span>
                          </div>
                          <span className="text-xs font-mono text-[var(--text-muted)] hidden xs:inline">
                            Tap to confirm active:
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {nilmCandidates.map((cand) => {
                            const isSelected = cand.id === matchedAppliance.id;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => setUserDisambiguatedId(cand.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium inline-flex items-center gap-1.5 transition-all select-none ${
                                  isSelected
                                    ? "bg-emerald-500 text-white font-bold shadow-sm ring-2 ring-emerald-500/30"
                                    : "bg-[var(--surface-sunken)] hover:bg-[var(--surface-hover)] text-[var(--text-heading)] border border-[var(--border)] hover:border-emerald-500/40"
                                }`}
                                title={`Confirm ${cand.name} is currently running`}
                              >
                                {getApplianceIcon(cand.name, 13, isSelected ? "text-white" : "", cand.category)}
                                <span className="truncate max-w-[140px] sm:max-w-[200px]">{cand.name}</span>
                                <span className={`text-xs ${isSelected ? "text-emerald-100" : "text-[var(--text-muted)]"}`}>
                                  (~{formatWatts(cand.signatureWatts)})
                                </span>
                                {isSelected && <CheckIcon size={12} className="stroke-[3] text-white shrink-0 ml-0.5" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : power > 5 ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
                        <ZapIcon size={24} />
                      </div>
                      <div>
                        <span className="font-bold text-base text-[var(--text-heading)] block">
                          New / Unsaved Appliance
                        </span>
                        <span className="text-xs text-[var(--text-muted)] mt-0.5 block">
                          Using <strong className="text-[var(--text-heading)]">{formatWatts(power)}</strong> · Doesn&apos;t match your saved appliances yet.
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto min-w-0">
                      {appliances.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenLockWizard();
                          }}
                          className="btn-vercel-ghost text-xs px-3.5 py-2 flex-1 sm:flex-none sm:shrink-0 min-w-0 overflow-hidden font-semibold border border-[var(--border)] inline-flex items-center justify-center gap-1"
                        >
                          <span className="truncate">Track Saved</span>
                          <ChevronDownIcon size={12} className="shrink-0" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCalibration();
                        }}
                        className="btn-vercel-primary text-xs px-4 py-2 flex-1 sm:flex-none sm:shrink-0 min-w-0 overflow-hidden font-semibold"
                      >
                        <span className="truncate">Save Appliance →</span>
                      </button>
                    </div>
                  </div>
                ) : lockedAppliance ? (
                  <div className="space-y-2.5 py-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                          {getApplianceIcon(lockedAppliance.name, 20, "", lockedAppliance.category)}
                        </div>
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-[var(--text-heading)] block truncate">
                            Manual Lock Ready: {lockedAppliance.name}
                          </span>
                          <span className="text-xs text-[var(--text-muted)] mt-0.5 block">
                            Keep <strong>only this appliance</strong> plugged in. Tracking starts automatically above 2 W — safe to close tab/laptop anytime.
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center shrink-0 pt-1 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => handleRequestLockConfirm(lockedAppliance, true)}
                          className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 px-3 py-2 min-h-[44px] sm:min-h-[34px] rounded-lg bg-[var(--surface)] border border-emerald-500/35 hover:border-[var(--border-hover)] shrink-0 text-center justify-center flex items-center"
                        >
                          {effectiveLockDurationSec ? "Change Timer" : "Set Timer"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void setEffectiveManualLockedId(null, null)}
                          className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 px-3 py-2 min-h-[44px] sm:min-h-[34px] rounded-lg bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/20 shrink-0 text-center justify-center flex items-center"
                        >
                          Switch to Auto
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-800 dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <ClockIcon size={13} className="text-emerald-700 dark:text-emerald-400" />
                        <ManualLockCountdownText
                          expiresAtMs={effectiveLockExpiresAtMs}
                          fallbackText="No Timer Limit · Armed until turned on & completed"
                        />
                      </span>
                      {onEnableCompletionNotifications && (
                        completionNotificationsArmed ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold">
                            <BellIcon size={12} />
                            <span>Alert Ready</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onEnableCompletionNotifications()}
                            className="ww-touch-btn inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:underline px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-lg"
                          >
                            <BellIcon size={12} />
                            <span>Notify When Done</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-muted)] flex items-center justify-center shrink-0">
                        <ActivityIcon size={16} />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-sm text-[var(--text-heading)] block">
                          Standby / Empty Socket
                        </span>
                        <span className="text-xs text-[var(--text-muted)] mt-0.5 block">
                          <span className="sm:hidden">Below 2 W · Plug in an appliance to auto-detect.</span>
                          <span className="hidden sm:inline">Power draw is below 2 W. Turn on any appliance to identify it automatically.</span>
                        </span>
                      </div>
                    </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isPaired && onOpenPairModal) onOpenPairModal();
                          else if (onNavigateTab) onNavigateTab("appliances");
                          else onOpenCalibration();
                        }}
                        className="btn-vercel-secondary text-xs font-semibold px-3 py-1.5 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto rounded-[10px] shrink-0"
                      >
                        {!isPaired ? "Connect Smart Plug" : appliancesCount === 0 ? "Add First Appliance" : "View Saved Appliances →"}
                      </button>
                  </div>
                )}
          </div>
        </div>
      </section>

      {/* Active Appliance Session Tracker & Recent Runtimes */}
      <ActiveSessionsCard
        activeSessions={activeSessions}
        recentSessions={recentSessions}
        onClearHistory={onClearSessionHistory}
        isPaired={isPaired}
        isLive={isLive}
        manualLockedId={effectiveManualLockedId}
        manualLockDurationSec={effectiveLockDurationSec}
        manualLockExpiresAtMs={effectiveLockExpiresAtMs}
        expandHistorySignal={expandHistorySignal}
      />

      {/* Active Offline Outage Alert (Shown directly only when outages exist) */}
      {offlineLogs.length > 0 && (
        <OfflineLogsCard
          logs={offlineLogs}
          onClearLogs={onClearOfflineLogs}
          variant="dashboard"
        />
      )}

      {/* ====================================================================
          Progressive Disclosure: Collapsible Technical Details & Live Graph
          (Sheet Footer Accordion + 4-Column Swiss Telemetry Rail)
          ==================================================================== */}
      <section
        className="ww-sheet-band--flush ww-tech-drawer border-t border-[var(--border)]"
        aria-label="Technical details and live power graph"
      >
        <button
          type="button"
          onClick={() => handleToggleTechDetails(!showTechDetails)}
          aria-expanded={showTechDetails}
          aria-controls="dashboard-technical-details"
          className="ww-tech-drawer-trigger w-full px-4 sm:px-6 py-3.5 min-h-[48px] flex flex-wrap items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ActivityIcon size={15} />
            </span>
            <div className="min-w-0">
              <span className="text-sm font-bold text-[var(--text-heading)] block leading-tight">
                Technical Details &amp; Live Graph
              </span>
              <span className="text-xs font-mono text-[var(--text-muted)] block truncate mt-0.5 tabular-nums">
                {voltage > 0 ? `${voltage.toFixed(1)} V` : "0.0 V"} · {current > 0 ? `${current.toFixed(2)} A` : "0.00 A"} · {userEnergy.toFixed(2)} kWh
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
            <span>{showTechDetails ? "Hide Details" : "Show Details"}</span>
            {showTechDetails ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />}
          </span>
        </button>

        {showTechDetails && (
          <div
            id="dashboard-technical-details"
            className="px-4 sm:px-6 pb-5 pt-3 border-t border-[var(--border)] space-y-4 animate-fade-in"
          >
            {/* Swiss 4-Column Electrical Telemetry Rail */}
            <div className="ww-metric-rail ww-metric-rail--4 ww-metric-rail--inset tabular-nums">
              <div className="ww-metric-rail-item">
                <span className="ww-metric-rail-label block">
                  Wall Voltage
                  <span className="sr-only">Mains Voltage</span>
                </span>
                <strong className="text-base font-mono font-bold text-[var(--text-heading)] block mt-0.5">
                  {voltage > 0 ? `${voltage.toFixed(1)} V` : "0.0 V"}
                </strong>
                <span className="text-xs text-[var(--text-muted)] block">
                  {isLive && voltage > 0
                    ? voltage >= 198 && voltage <= 248
                      ? `Grid OK · ${Math.round(frequency || 60)}Hz`
                      : voltage < 198
                      ? "Low Voltage"
                      : "High Voltage"
                    : "Standby"}
                </span>
              </div>

              <div className="ww-metric-rail-item">
                <span className="ww-metric-rail-label block">
                  Electric Current
                  <span className="sr-only">Load Current</span>
                </span>
                <strong className="text-base font-mono font-bold text-[var(--text-heading)] block mt-0.5">
                  {current > 0 ? `${current.toFixed(2)} A` : "0.00 A"}
                </strong>
                <span className="text-xs text-[var(--text-muted)] block">
                  Live socket draw
                </span>
              </div>

              <div className="ww-metric-rail-item">
                <span className="ww-metric-rail-label block">
                  Active Power
                </span>
                <strong className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                  {formatWatts(power)}
                </strong>
                <span className="text-xs text-[var(--text-muted)] block">
                  Plug idle: <span className="font-mono tabular-nums">{isBaselineMeasured ? formatWatts(baselineWatts) : "Pending"}</span>
                </span>
              </div>

              <div className="ww-metric-rail-item">
                <span className="ww-metric-rail-label block">
                  Total Energy Used
                  <span className="sr-only">Accumulated Energy</span>
                </span>
                <strong className="text-base font-mono font-bold text-[var(--text-heading)] block mt-0.5">
                  {userEnergy.toFixed(2)} kWh
                </strong>
                <span className="text-xs text-[var(--text-muted)] block">
                  Session cost: <span className="font-mono tabular-nums">₱{(userEnergy * rate).toFixed(2)}</span>
                </span>
              </div>
            </div>

            {/* Live High-Speed Power Usage Graph */}
            <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-heading)] tracking-tight">
                  Live Power Usage Graph
                </h3>
                {isLive ? (
                  <LiveFreshnessBadge lastPacketTime={lastPacketTime} presenceState={effectivePresence} />
                ) : (
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 text-xs font-mono whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[var(--surface-card)] text-[var(--text-heading)] border border-[var(--border)] font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Standby
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTroubleshoot(!showTroubleshoot)}
                      className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-md hover:bg-emerald-500/10 transition-colors"
                    >
                      Help?
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                <span>Now: <strong className={loadSeverity.textClass}>{formatWatts(power)}</strong></span>
                <span>Avg: <strong className="text-[var(--text-heading)]">{formatWatts(avgWatts)}</strong></span>
                <span>Peak: <strong className="text-[var(--text-heading)]">{formatWatts(peakWatts)}</strong></span>
                {matchedAppliance && nilmConfidence && (
                  <span>Match: <strong className="text-emerald-600 dark:text-emerald-400">{nilmConfidence}</strong></span>
                )}
              </div>

              {showTroubleshoot && !isLive && (
                <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-emerald-500/30 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <strong className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-mono text-xs font-bold">
                      <ActivityIcon size={13} />
                      <span>Quick Connection Help</span>
                    </strong>
                    <button
                      type="button"
                      onClick={() => setShowTroubleshoot(false)}
                      aria-label="Close quick connection help"
                      className="touch-target rounded-md text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]"
                    >
                      <XIcon size={14} />
                    </button>
                  </div>
                  <ol className="list-decimal list-inside text-[var(--text-muted)] space-y-1 text-xs leading-relaxed">
                    <li>Confirm the smart plug is firmly plugged into a working wall outlet.</li>
                    <li>Check the smart plug screen: it should show <strong className="text-[var(--text-heading)]">WiFi: Connected</strong>.</li>
                    <li>Ensure your 2.4 GHz Wi-Fi network has an active internet connection.</li>
                  </ol>
                </div>
              )}

              <div className="pt-1">
                <LiveSparkline data={history} height={58} color={isLive ? loadSeverity.color : "#10b981"} />
              </div>
            </div>

            {/* Diagnostic Status Strip */}
            <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--text-muted)] font-semibold">
              <span>Status: <strong className="text-[var(--text-heading)] font-bold">{matchedAppliance ? (nilmResult?.method === "manual_lock" ? "Manual Lock" : isAmbiguous ? (userDisambiguatedId ? "Confirmed" : "Similar Matches") : "Matched") : isLive && power > 5 ? "Unsaved Device" : lockedAppliance ? "Lock Armed" : "Standby"}</strong></span>
              <span>Empty Plug: <strong className="text-[var(--text-heading)] font-bold">{isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "None (0 W)"}</strong></span>
              <span>Updates: <strong className="text-[var(--text-heading)] font-bold">Live</strong></span>
              <span>Smart Plug: <strong className="text-[var(--text-heading)] font-bold">{isPaired ? (isLive ? "Connected" : "Offline") : isLive ? "Online (Unpaired)" : "Pending"}</strong></span>
            </div>

            {/* Embedded Offline Logs when empty (keeps main dashboard clutter-free) */}
            {offlineLogs.length === 0 && (
              <OfflineLogsCard
                logs={offlineLogs}
                onClearLogs={onClearOfflineLogs}
                variant="embedded"
              />
            )}
          </div>
        )}
      </section>
      </div>

      {/* Step 1: In-Place Tariff Rate Dialog */}
      {isTariffModalOpen && onRateChange && (
        <TariffModal
          isOpen={isTariffModalOpen}
          onClose={handleCloseTariffModal}
          rate={rate}
          isRateConfirmed={isRateConfirmed}
          onRateChange={handleConfirmTariffRate}
        />
      )}

      {/* Manual Lock Confirmation & Timer Dialog (3-Step Wizard) */}
      {pendingConfirmLock && (
        <ManualLockConfirmModal
          isOpen={Boolean(pendingConfirmLock)}
          appliances={appliances}
          activeLockedId={effectiveManualLockedId}
          appliance={pendingConfirmLock?.appliance ?? null}
          initialStep={pendingConfirmLock?.initialStep ?? 1}
          initialDurationSec={pendingConfirmLock?.initialDurationSec ?? null}
          isUpdatingExistingLock={Boolean(pendingConfirmLock?.isUpdatingExistingLock)}
          notificationsArmed={completionNotificationsArmed}
          isPaired={isPaired}
          onEnableNotifications={onEnableCompletionNotifications ?? (() => {})}
          onSelectAutoDetect={async () => {
            await setEffectiveManualLockedId(null, null);
            setPendingConfirmLock(null);
            toastSuccess(
              "Switched back to Auto Detect (All Saved Appliances).",
              "Auto Detect Active"
            );
          }}
          onConfirm={async (targetApp, chosenDurationSec) => {
            await setEffectiveManualLockedId(targetApp.id, chosenDurationSec);
            setPopoverDurationSec(chosenDurationSec);
            setPendingConfirmLock(null);
            toastSuccess(
              chosenDurationSec
                ? `${targetApp.name} locked for ${formatLockDurationLabel(chosenDurationSec)}. Cloud tracking stays active 24/7 even if you close this tab or shut down.`
                : `${targetApp.name} locked in Single-Appliance Mode with no timer limit. Cloud tracking stays active 24/7.`,
              "Manual Lock Confirmed"
            );
          }}
          onCancel={() => setPendingConfirmLock(null)}
        />
      )}
    </div>
  );
});
DashboardView.displayName = "DashboardView";
