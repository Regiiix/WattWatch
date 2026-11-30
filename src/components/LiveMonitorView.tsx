"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import type { TelemetryReading, ApplianceRecord, UsageSession } from "@/types";
import type { AppTab } from "@/components/Header";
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
  disaggregateActiveLoad
} from "@/lib/calculations";
import { LiveSparkline } from "@/components/LiveSparkline";
import {
  ZapIcon,
  ActivityIcon,
  ShieldCheckIcon,
  CheckIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  SlidersIcon,
  XIcon,
  ChevronDownIcon,
  ClockIcon,
  BellIcon,
  LockIcon,
  getApplianceIcon
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/Toast";
import {
  sanitizeDurationSeconds,
  formatLockDurationLabel,
  formatRemainingCountdown,
  formatLockEndClock,
  computeTimerProgressPct,
  type CompletedLockAlert
} from "@/lib/manualLockTimer";

const AppliancePickerPopover = dynamic(
  () => import("@/components/ui/AppliancePickerPopover").then((m) => m.AppliancePickerPopover),
  { ssr: false }
);
const ManualLockConfirmModal = dynamic(
  () => import("@/components/ManualLockConfirmModal").then((m) => m.ManualLockConfirmModal),
  { ssr: false }
);

interface LiveMonitorViewProps {
  reading: TelemetryReading | null;
  isLive: boolean;
  presenceState?: PresenceState;
  lastPacketAt?: number | null;
  nilmResult?: NilmMatchResult | null;
  rate: number;
  baselineWatts?: number;
  isBaselineMeasured?: boolean;
  isPaired?: boolean;
  appliancesCount?: number;
  appliances?: ApplianceRecord[];
  activeSessions?: UsageSession[];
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
  lockWizardRequest?: {
    appliance: ApplianceRecord;
    durationSec: number | null;
    nonce: number;
  } | null;
  completionNotificationsArmed?: boolean;
  onEnableCompletionNotifications?: () => Promise<void> | void;
  onExpandApplianceRange?: (applianceId: string, observedMinW: number, observedMaxW: number) => void;
  userInitialEnergy?: number;
  userAccumulatedKwh?: number;
  onOpenPairModal?: () => void;
  onOpenCalibration: () => void;
  onNavigateTab?: (
    tab: AppTab,
    focusTarget?: "tariff" | "simulator" | "calibrate" | "baseline"
  ) => void;
  onAnalyzeAppliance?: (applianceId?: string) => void;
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

export const LiveMonitorView: React.FC<LiveMonitorViewProps> = React.memo(({
  reading,
  isLive,
  presenceState,
  lastPacketAt = null,
  nilmResult: nilmResultProp,
  rate,
  baselineWatts = 0,
  isBaselineMeasured = false,
  isPaired = false,
  appliancesCount = 0,
  appliances = [],
  activeSessions = [],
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
  lockWizardRequest = null,
  completionNotificationsArmed = false,
  onEnableCompletionNotifications,
  onExpandApplianceRange,
  userInitialEnergy = 0,
  userAccumulatedKwh = 0,
  onOpenPairModal,
  onOpenCalibration,
  onNavigateTab,
  onAnalyzeAppliance
}) => {
  const { success: toastSuccess } = useToast();
  const effectivePresence: PresenceState = presenceState ?? (isLive ? "ONLINE" : "OFFLINE");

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

  // Strict UI State Masking: if !isLive, mask all hardware values to 0 so stale DB rows never leak
  const rawPower = isLive && reading ? reading.power : 0;
  const power = isBaselineMeasured ? Math.max(0, rawPower - baselineWatts) : rawPower;
  const rawEnergy = isLive && reading ? reading.energy : 0;
  const userEnergy =
    isLive && rawEnergy > 0
      ? userAccumulatedKwh + Math.max(0, rawEnergy - userInitialEnergy)
      : userAccumulatedKwh;
  const voltage = isLive && reading ? reading.voltage : 0;
  const current = isLive && reading ? reading.current : 0;
  const frequency = isLive && reading ? reading.frequency ?? 60 : 0;

  // Real-time telemetry history ring buffer for Live Power Usage Graph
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
    const pktTs = reading.timestamp || Date.now();
    if (pktTs === lastSparkTimestampRef.current) return;
    lastSparkTimestampRef.current = pktTs;
    const nextHistory = [...historyRef.current.slice(-11), power];
    historyRef.current = nextHistory;
    historyResetRef.current = false;
    setHistory(nextHistory);
    if (nilmResultProp === undefined) {
      setNilmWindow((prev) => [...prev.slice(-11), power]);
    }
  }, [power, isLive, effectivePresence, reading, reading?.timestamp, nilmResultProp]);

  const [localDisambiguatedId, setLocalDisambiguatedId] = useState<string | null>(null);
  const userDisambiguatedId = disambiguatedId !== undefined ? disambiguatedId : localDisambiguatedId;
  const setUserDisambiguatedId = (id: string | null) => {
    setLocalDisambiguatedId(id);
    if (onDisambiguate) onDisambiguate(id);
  };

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

  useEffect(() => {
    if (power < 2 && userDisambiguatedId !== null) {
      setLocalDisambiguatedId(null);
      if (onDisambiguate) onDisambiguate(null);
    }
  }, [power, userDisambiguatedId, onDisambiguate]);

  const loadSeverity = getLoadSeverity(power);
  const peakWatts = Math.max(...history, power);
  const avgWatts = history.length > 0
    ? history.reduce((sum, val) => sum + val, 0) / history.length
    : 0;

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

  return (
    <div
      id="panel-monitor"
      role="tabpanel"
      aria-labelledby="tab-monitor"
      className="ww-page-shell w-full px-3 sm:px-6 lg:px-10 xl:px-12 py-3 sm:py-6 flex flex-col gap-3.5 sm:gap-6"
    >
      {/* Open Canvas Page Header */}
      <section
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 px-0.5 relative z-10 min-w-0 max-w-full"
        aria-label="Live smart plug monitor header"
      >
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <h1 className="ww-analysis-page-title">Live Monitor</h1>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors ${
              isLive
                ? power >= HARDWARE_CRITICAL_LIMIT_WATTS
                  ? "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35"
                  : power >= HARDWARE_CAUTION_LIMIT_WATTS
                    ? "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35"
                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLive
                  ? power >= HARDWARE_CRITICAL_LIMIT_WATTS
                    ? "bg-red-500 animate-ping"
                    : power >= HARDWARE_CAUTION_LIMIT_WATTS
                      ? "bg-amber-500 animate-pulse"
                      : "bg-emerald-500 animate-pulse"
                  : "bg-slate-500"
              }`}
            />
            <span className="tabular-nums">
              {isLive ? `Live · ${formatWatts(power)}` : isPaired ? "Plug Offline" : "Not Paired"}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto min-w-0">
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
                  {lockedAppliance ? (
                    <LockIcon size={13} className="shrink-0 text-emerald-700 dark:text-emerald-300" />
                  ) : (
                    <SlidersIcon size={13} className="shrink-0 text-[var(--text-muted)]" />
                  )}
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
      </section>

      {/* Hardware Overload & Safety Banner */}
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

      {/* Completed Manual Lock Banner */}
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
                <span className="text-xs font-sans font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35 tabular-nums">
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

      {/* Tier 1: Swiss 4-Column Electrical Telemetry Rail */}
      <section className="ww-metric-rail ww-metric-rail--4 tabular-nums" aria-label="Live electrical telemetry">
        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Current Power
            <span className="sr-only">Active Power</span>
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400 block mt-0.5 sm:mt-1 truncate">
            {formatWatts(power)}
          </strong>
          <span className="text-xs text-[var(--text-muted)] block mt-0.5">
            Empty plug: <span className="font-mono tabular-nums">{isBaselineMeasured ? formatWatts(baselineWatts) : "Pending"}</span>
          </span>
        </div>

        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Wall Voltage
            <span className="sr-only">Mains Voltage</span>
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate">
            {voltage > 0 ? `${voltage.toFixed(1)} V` : "0.0 V"}
          </strong>
          <span className="text-xs text-[var(--text-muted)] block mt-0.5">
            {isLive && voltage > 0
              ? voltage >= 198 && voltage <= 248
                ? `Normal · ${Math.round(frequency || 60)}Hz`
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
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate">
            {current > 0 ? `${current.toFixed(2)} A` : "0.00 A"}
          </strong>
          <span className="text-xs text-[var(--text-muted)] block mt-0.5">
            {isLive ? "Power flowing" : "Off"}
          </span>
        </div>

        <div className="ww-metric-rail-item">
          <span className="ww-metric-rail-label block">
            Total Energy Used
            <span className="sr-only">Accumulated Energy</span>
          </span>
          <strong className="text-xl sm:text-2xl font-mono font-extrabold text-[var(--text-heading)] block mt-0.5 sm:mt-1 truncate">
            {userEnergy.toFixed(2)} kWh
          </strong>
          <span className="text-xs font-sans font-semibold text-[var(--text-muted)] block mt-0.5 tabular-nums">
            Session cost: ₱{(userEnergy * rate).toFixed(2)}
          </span>
        </div>
      </section>

      {/* Tier 2: Unified Solid Workspace Sheet (Currently Running + Live Power Graph) */}
      <div className="ww-workspace-sheet">
        {/* Band 1: Currently Running / Live Detection */}
        <section
          className="ww-sheet-band relative z-10"
          aria-label="Real-time appliance detection status"
        >
          <div className="min-w-0 max-w-full">
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 sm:pb-3 mb-2.5 sm:mb-3.5 border-b border-[var(--border)] min-w-0 max-w-full">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                    isLive
                      ? "bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300"
                      : "bg-[var(--bg-subtle)] border-[var(--border)] text-[var(--text-muted)]"
                  }`}
                >
                  <ActivityIcon size={16} />
                </div>
                <h2 className="ww-section-heading text-base font-bold text-[var(--text-heading)] tracking-tight truncate min-w-0">
                  Currently Running
                </h2>
              </div>

              <span className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold shrink-0 ${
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
                    ? `${formatWatts(power)} · Overload Warning`
                    : power >= HARDWARE_CAUTION_LIMIT_WATTS
                      ? `${formatWatts(power)} · High Power Alert`
                      : `${formatWatts(power)} · Safe Power Level`
                  : "Plug Offline"}
              </span>
            </div>

            <div className="pt-0.5">
              {matchedAppliance ? (
                <div>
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
                              : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                        }`}>
                          {nilmResult?.method === "manual_lock"
                            ? "Manual Lock · Direct"
                            : isAmbiguous
                              ? (userDisambiguatedId ? "Confirmed Match" : `Similar Appliances (${nilmCandidates.length})`)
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
                                <span className="font-semibold text-[var(--text-heading)]">Usually uses ~{closestMode.watts.toFixed(0)} W</span>
                                {isEco && diffWatts > 5 && (
                                  <span className="inline-flex items-center whitespace-nowrap text-emerald-700 dark:text-emerald-300 font-sans font-bold bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30 text-xs shrink-0 tabular-nums">
                                    Eco Mode (Saves ~₱{dailySavings.toFixed(2)}/day)
                                  </span>
                                )}
                              </>
                            );
                          }
                          return (
                            <span className="font-semibold text-[var(--text-heading)]">Usually uses ~{matchedAppliance.signatureWatts.toFixed(0)} W</span>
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

                  {/* Bottom Telemetry & Quick Action Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 mt-3 pt-2.5 border-t border-[var(--border)] w-full">
                    <div className="min-w-0">
                      <span className={`text-xs sm:text-sm font-mono font-bold block ${
                        nilmResult?.method === "manual_lock"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : isAmbiguous ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                      }`}>
                        {nilmResult?.method === "manual_lock"
                          ? `${formatWatts(power)} Live`
                          : nilmConfidence ? `${nilmConfidence} Match` : "Running Now"}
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

                  {/* Manual Lock Banner, Countdown Timer & Range Learning */}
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
                            Power ({formatWatts(power)}) is much higher than {matchedAppliance.name}&apos;s usual ~{formatWatts(matchedAppliance.signatureWatts)} — check that no second appliance is plugged in.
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
                              Live power went outside this appliance&apos;s usual range ({proposedMin}–{proposedMax} W seen).
                            </span>
                            <button
                              type="button"
                              onClick={() => onExpandApplianceRange(matchedAppliance.id, proposedMin, proposedMax)}
                              className="ww-touch-btn text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline px-3 py-2 min-h-[44px] sm:min-h-[32px] rounded-lg bg-emerald-500/15 border border-emerald-500/30 shrink-0 w-full sm:w-auto text-center"
                            >
                              Update Usual Range ({proposedMin}–{proposedMax} W)
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Interactive Disambiguation Tray when overlapping signatures exist */}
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
                        Nothing Running
                      </span>
                      <span className="text-xs text-[var(--text-muted)] mt-0.5 block">
                        Turn on an appliance to detect it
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

        {/* Band 2: Live Power Usage Graph & Diagnostics */}
        <section
          className="ww-sheet-band border-t border-[var(--border)] perf-contain-section space-y-3"
          aria-label="Live power usage graph and diagnostics"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--text-heading)] tracking-tight">
              Live Power Usage Graph
            </h2>
            {isLive ? (
              <LiveFreshnessBadge lastPacketTime={lastPacketTime} presenceState={effectivePresence} />
            ) : (
              <div className="inline-flex items-center gap-1.5 shrink-0">
                <span className="inline-flex items-center gap-1 text-xs font-mono whitespace-nowrap px-2.5 py-0.5 rounded-full bg-[var(--surface-sunken)] text-[var(--text-heading)] border border-[var(--border)] font-bold">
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

          <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)]">
            <LiveSparkline data={history} height={82} color={isLive ? loadSeverity.color : "#10b981"} />
          </div>

          <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[var(--text-muted)] font-semibold">
            <span>
              Status:{" "}
              <strong className="text-[var(--text-heading)] font-bold">
                {matchedAppliance
                  ? nilmResult?.method === "manual_lock"
                    ? "Manual Lock"
                    : isAmbiguous
                    ? userDisambiguatedId
                      ? "Confirmed"
                      : "Similar Matches"
                    : "Matched"
                  : isLive && power > 5
                  ? "Unsaved Device"
                  : lockedAppliance
                  ? "Lock Armed"
                  : "Standby"}
              </strong>
            </span>
            <span>
              Empty Plug:{" "}
              <strong className="text-[var(--text-heading)] font-bold">
                {isBaselineMeasured ? `-${formatWatts(baselineWatts)}` : "None (0 W)"}
              </strong>
            </span>
            <span>
              Updates: <strong className="text-[var(--text-heading)] font-bold">Live</strong>
            </span>
            <span>
              Smart Plug:{" "}
              <strong className="text-[var(--text-heading)] font-bold">
                {isPaired ? (isLive ? "Connected" : "Offline") : isLive ? "Online (Not Connected)" : "Pending"}
              </strong>
            </span>
          </div>
        </section>
      </div>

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
LiveMonitorView.displayName = "LiveMonitorView";
