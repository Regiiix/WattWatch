"use client";

import React, { useState, useEffect, useCallback, useTransition, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";
import { Header, type AppTab } from "@/components/Header";
import { MobileModalViewportSync } from "@/components/MobileModalViewportSync";
import { useToast } from "@/components/ui/Toast";
import { useDeviceTelemetry } from "@/hooks/useDeviceTelemetry";
import { useApplianceSessions } from "@/hooks/useApplianceSessions";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import {
  enablePairedAuthPersistence,
  disablePairedAuthPersistence
} from "@/lib/pairedAuthStorage";
import {
  getTabClientId,
  applySyncedThemePreference,
  broadcastSameBrowserAuthSync,
  broadcastGlobalSignOut,
  type ForceSignOutPayload
} from "@/lib/crossDeviceSync";
import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";
import { clearTransientNavigationParams } from "@/lib/authHelpers";
import { getApplianceCategory } from "@/lib/applianceCategory";
import {
  mapCloudDeviceRow,
  toCloudDeviceRow,
  mergeCloudAppliances,
  applyRealtimeDeviceEvent,
  type CloudDeviceRow
} from "@/lib/applianceSync";
import { disaggregateActiveLoad, getEffectiveMonthlyCost } from "@/lib/calculations";
import {
  DEFAULT_ALERT_PREFS,
  evaluateUsageAlerts,
  type AlertPreferences
} from "@/lib/alertRules";
import {
  sanitizeDurationSeconds,
  buildCompletionNotificationCopy,
  type CompletedLockAlert
} from "@/lib/manualLockTimer";
import {
  detectOfflineEnergyLogsFromSamples,
  MAX_OFFLINE_LOGS,
  type TelemetryOutageSample
} from "@/lib/offlineLogs";
import { sanitizeBillingCycleDay } from "@/lib/sessionAnalytics";
import {
  DEFAULT_SOLECO_FALLBACK_RATE,
  formatExactTariffInput,
  getFallbackSolecoSnapshot,
  getSolecoRateForConsumerType,
  getSolecoRateLabel,
  sanitizeSolecoConsumerType,
  type SolecoConsumerType,
  type SolecoTariffSnapshot,
  type TariffSource
} from "@/lib/solecoTariff";
import type { ApplianceRecord, DeviceOwnerRow, ManualLockState, OfflineLogEntry, UsageSession } from "@/types";
import { WorkspaceInitialSkeleton, TabPanelSkeleton } from "@/components/ui/WorkspaceSkeleton";
import { NetworkOfflineBanner } from "@/components/ui/NetworkOfflineBanner";

const DashboardView = dynamic(
  () => import("@/components/DashboardView").then((m) => m.DashboardView),
  {
    ssr: false,
    loading: () => <TabPanelSkeleton label="Loading Live Dashboard..." />
  }
);

const AnalysisView = dynamic(
  () => import("@/components/AnalysisView").then((m) => m.AnalysisView),
  {
    ssr: false,
    loading: () => <TabPanelSkeleton label="Loading Energy Analysis..." />
  }
);

const AppliancesView = dynamic(
  () => import("@/components/AppliancesView").then((m) => m.AppliancesView),
  {
    ssr: false,
    loading: () => <TabPanelSkeleton label="Loading My Appliances..." />
  }
);

const ActivityLogsView = dynamic(
  () => import("@/components/ActivityLogsView").then((m) => m.ActivityLogsView),
  {
    ssr: false,
    loading: () => <TabPanelSkeleton label="Loading Usage and Offline Logs..." />
  }
);

const LiveMonitorView = dynamic(
  () => import("@/components/LiveMonitorView").then((m) => m.LiveMonitorView),
  {
    ssr: false,
    loading: () => <TabPanelSkeleton label="Loading Live Monitor..." />
  }
);

const PairModal = dynamic(
  () => import("@/components/PairModal").then((m) => m.PairModal),
  { ssr: false }
);
const AccountModal = dynamic(
  () => import("@/components/AccountModal").then((m) => m.AccountModal),
  { ssr: false }
);
const CalibrationModal = dynamic(
  () => import("@/components/CalibrationModal").then((m) => m.CalibrationModal),
  { ssr: false }
);
const QuickAddApplianceModal = dynamic(
  () => import("@/components/QuickAddApplianceModal").then((m) => m.QuickAddApplianceModal),
  { ssr: false }
);
const BaselineModal = dynamic(
  () => import("@/components/BaselineModal").then((m) => m.BaselineModal),
  { ssr: false }
);
const PwaInstallModal = dynamic(
  () => import("@/components/PwaInstallModal").then((m) => m.PwaInstallModal),
  { ssr: false }
);
const UpdatePasswordModal = dynamic(
  () => import("@/components/UpdatePasswordModal").then((m) => m.UpdatePasswordModal),
  { ssr: false }
);
const ManualLockResultModal = dynamic(
  () => import("@/components/ManualLockResultModal").then((m) => m.ManualLockResultModal),
  { ssr: false }
);
const TariffModal = dynamic(
  () => import("@/components/TariffModal").then((m) => m.TariffModal),
  { ssr: false }
);
const GuidedSetupSpotlight = dynamic(
  () => import("@/components/GuidedSetupSpotlight").then((m) => m.GuidedSetupSpotlight),
  { ssr: false }
);

function getUserStorageKey(key: string, userId?: string | null): string {
  if (!userId) return `wattwatch-guest-${key}`;
  return `wattwatch-${key}-${userId}`;
}

export interface WattWatchAuthenticatedWorkspaceProps {
  initialUser: User;
  initialPasswordRecovery?: boolean;
  onUserChange: (user: User | null) => void;
}

export function WattWatchAuthenticatedWorkspace({
  initialUser,
  initialPasswordRecovery = false,
  onUserChange
}: WattWatchAuthenticatedWorkspaceProps) {
  const { success, info, error: toastError } = useToast();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<AppTab>("dashboard");
  const [visitedTabs, setVisitedTabs] = useState<Record<AppTab, boolean>>({
    dashboard: true,
    analysis: false,
    appliances: false,
    monitor: false,
    logs: false
  });
  const [focusTarget, setFocusTarget] = useState<"tariff" | "simulator" | "calibrate" | "baseline" | null>(null);
  const [focusedApplianceId, setFocusedApplianceId] = useState<string | null>(null);
  const [highlightStep, setHighlightStep] = useState<number | null>(null);
  const [isPairOpen, setIsPairOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const signingOutRef = useRef<boolean>(false);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [demoRecentSessions, setDemoRecentSessions] = useState<UsageSession[]>([]);
  const isCalibrationOpenRef = useRef(false);
  isCalibrationOpenRef.current = isCalibrationOpen;
  const [retestingAppliance, setRetestingAppliance] = useState<ApplianceRecord | null>(null);
  const retestingApplianceRef = useRef<ApplianceRecord | null>(null);
  retestingApplianceRef.current = retestingAppliance;
  const [isBaselineOpen, setIsBaselineOpen] = useState(false);
  const [isUpdatePasswordOpen, setIsUpdatePasswordOpen] = useState(initialPasswordRecovery);
  const [passwordModalMode, setPasswordModalMode] = useState<"recovery" | "change">("recovery");
  const [isTariffModalOpen, setIsTariffModalOpen] = useState(false);
  const [isTourActive, setIsTourActive] = useState(false);
  const [tourStep, setTourStep] = useState<1 | 2 | 3 | 4>(1);
  const isTourActiveRef = useRef(false);
  isTourActiveRef.current = isTourActive;
  const tourStepRef = useRef<1 | 2 | 3 | 4>(1);
  tourStepRef.current = tourStep;
  const tourAutoStartedForUserRef = useRef<string | null>(null);
  const tourForcedFromUrlRef = useRef(false);

  const [householdName, setHouseholdName] = useState<string>("");
  const [billingCycleDay, setBillingCycleDay] = useState<number>(1);
  const [solecoConsumerType, setSolecoConsumerType] = useState<SolecoConsumerType>("RR");
  const solecoConsumerTypeRef = useRef<SolecoConsumerType>("RR");
  const [rate, setRate] = useState(DEFAULT_SOLECO_FALLBACK_RATE);
  const [tariffSource, setTariffSource] = useState<TariffSource>("soleco-auto");
  const tariffSourceRef = useRef<TariffSource>("soleco-auto");
  const [solecoInfo, setSolecoInfo] = useState<SolecoTariffSnapshot>(() => getFallbackSolecoSnapshot());
  const solecoInfoRef = useRef<SolecoTariffSnapshot>(solecoInfo);
  const [isRateConfirmed, setIsRateConfirmed] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/tariff/soleco", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SolecoTariffSnapshot | null) => {
        if (!data || typeof data.rate !== "number" || !Number.isFinite(data.rate) || data.rate <= 0) {
          return;
        }
        solecoInfoRef.current = data;
        setSolecoInfo(data);
        if (tariffSourceRef.current === "soleco-auto") {
          setRate(getSolecoRateForConsumerType(data, solecoConsumerTypeRef.current).rate);
          setIsRateConfirmed(true);
        }
      })
      .catch(() => {
        // Retain fallback SOLECO snapshot gracefully
      });
    return () => controller.abort();
  }, []);
  const [monthlyBudget, setMonthlyBudget] = useState(500);
  const [baselineWatts, setBaselineWatts] = useState(0);
  const [isBaselineMeasured, setIsBaselineMeasured] = useState(false);
  const [isPaired, setIsPaired] = useState(false);
  const [isPairedByOtherUser, setIsPairedByOtherUser] = useState(false);
  const [isQuickPairing, setIsQuickPairing] = useState(false);
  const [user, setUser] = useState<User | null>(initialUser);
  const [cloudStateReady, setCloudStateReady] = useState(false);
  const [userInitialEnergy, setUserInitialEnergy] = useState<number>(0);
  const [userAccumulatedKwh, setUserAccumulatedKwh] = useState<number>(0);
  const [isReturningUser, setIsReturningUser] = useState<boolean>(false);

  // Calibrated appliances list starts empty until user calibrates an appliance
  const [appliances, setAppliances] = useState<ApplianceRecord[]>([]);
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(DEFAULT_ALERT_PREFS);
  const highLoadSustainedSinceRef = useRef<number | null>(null);
  const alertCooldownRef = useRef<Record<string, number>>({});
  const hoursPersistTimerRef = useRef<number | null>(null);
  const pendingHoursUpdatesRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const flushPendingHoursRef = useRef<() => void>(() => {});

  const [disambiguatedId, setDisambiguatedId] = useState<string | null>(null);
  const [manualLockedId, setManualLockedId] = useState<string | null>(null);
  const [manualLockStartedAtMs, setManualLockStartedAtMs] = useState<number | null>(null);
  const [manualLockDurationSec, setManualLockDurationSec] = useState<number | null>(null);
  const [manualLockExpiresAtMs, setManualLockExpiresAtMs] = useState<number | null>(null);
  const manualLockedIdRef = useRef<string | null>(null);
  manualLockedIdRef.current = manualLockedId;
  const manualLockDurationSecRef = useRef<number | null>(null);
  manualLockDurationSecRef.current = manualLockDurationSec;
  const manualLockExpiresAtMsRef = useRef<number | null>(null);
  manualLockExpiresAtMsRef.current = manualLockExpiresAtMs;
  const [acknowledgedLockAlertIds, setAcknowledgedLockAlertIds] = useState<string[]>([]);
  const [resultModalSessionId, setResultModalSessionId] = useState<string | null>(null);
  const [expandHistorySignal, setExpandHistorySignal] = useState(0);
  const [lockWizardRequest, setLockWizardRequest] = useState<{
    appliance: ApplianceRecord;
    durationSec: number | null;
    nonce: number;
  } | null>(null);
  const [completionNotificationsArmed, setCompletionNotificationsArmed] = useState<boolean>(false);
  const notifiedAlertSessionIdsRef = useRef<Set<string>>(new Set());
  const refreshSessionsRef = useRef<((force?: boolean) => void) | null>(null);
  const [offlineLogs, setOfflineLogs] = useState<OfflineLogEntry[]>([]);
  const knownOfflineLogsRef = useRef<OfflineLogEntry[]>([]);
  const pairedAtMsRef = useRef<number>(0);
  const offlineLogsClearedAtMsRef = useRef<number>(0);
  const lastOutageScanMsRef = useRef<number>(0);
  const isScanningOfflineLogsRef = useRef<boolean>(false);
  const lastOfflineScanRunAtRef = useRef<number>(0);
  const cloudHydratedForUserRef = useRef<string | null>(null);
  const scanRealOfflineLogsRef = useRef<((targetUserId: string, force?: boolean) => Promise<void>) | null>(null);
  const latestRateRef = useRef<number>(rate);
  latestRateRef.current = rate;
  const latestPairedRef = useRef<boolean>(isPaired);
  latestPairedRef.current = isPaired;
  const wasLiveForOutageRef = useRef<boolean>(false);
  const sawDisconnectForOutageRef = useRef<boolean>(false);

  const applyManualLockSnapshot = useCallback(
    (
      lock: {
        applianceId?: string | null;
        startedAt?: string | null;
        durationSec?: number | null;
        expiresAt?: string | null;
      } | null,
      targetUserId?: string | null
    ) => {
      const nextId = lock?.applianceId || null;
      const parsedStart = lock?.startedAt ? Date.parse(lock.startedAt) : NaN;
      const safeDur = nextId ? sanitizeDurationSeconds(lock?.durationSec) : null;
      const parsedExpires = nextId && lock?.expiresAt ? Date.parse(lock.expiresAt) : NaN;
      const nextStartMs = nextId && Number.isFinite(parsedStart) ? parsedStart : null;
      const nextExpiresMs =
        nextId && safeDur && Number.isFinite(parsedExpires) ? parsedExpires : null;

      setManualLockedId(nextId);
      setManualLockStartedAtMs(nextStartMs);
      setManualLockDurationSec(safeDur);
      setManualLockExpiresAtMs(nextExpiresMs);

      if (targetUserId && targetUserId !== "demo-user-1") {
        try {
          if (nextId) {
            localStorage.setItem(getUserStorageKey("manual-lock", targetUserId), nextId);
            localStorage.setItem(
              getUserStorageKey("manual-lock-meta", targetUserId),
              JSON.stringify({
                applianceId: nextId,
                startedAtMs: nextStartMs,
                durationSec: safeDur,
                expiresAtMs: nextExpiresMs
              })
            );
          } else {
            localStorage.removeItem(getUserStorageKey("manual-lock", targetUserId));
            localStorage.removeItem(getUserStorageKey("manual-lock-meta", targetUserId));
          }
        } catch (_) {}
      }
    },
    []
  );

  // Test and developer event listener to mock pairing & telemetry (dev/test only)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const handleMock = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      if (typeof detail.isPaired === "boolean") {
        setIsPaired(detail.isPaired);
      } else if (detail.power !== undefined) {
        setIsPaired(true);
      }
    };
    window.addEventListener("wattwatch:mock-telemetry", handleMock);
    return () => window.removeEventListener("wattwatch:mock-telemetry", handleMock);
  }, []);

  useEffect(() => {
    setUser((prev) => (prev?.id === initialUser.id ? prev : initialUser));
  }, [initialUser]);

  useEffect(() => {
    if (initialPasswordRecovery) {
      setPasswordModalMode("recovery");
      setIsUpdatePasswordOpen(true);
    }
  }, [initialPasswordRecovery]);

  // Open the isolated Test Result modal when launched from a Web Push notification (?completedSession=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const completedParam = url.searchParams.get("completedSession")?.trim();
      if (!completedParam) return;
      setActiveTab("dashboard");
      setResultModalSessionId(completedParam);
      url.searchParams.delete("completedSession");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore malformed URL errors
    }
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" && initialUser?.id === "demo-user-1") {
      const demoRate = solecoInfoRef.current.rate;
      const nowMs = Date.now();
      const isoAt = (offsetMs: number) => new Date(nowMs - offsetMs).toISOString();
      setIsBaselineMeasured(true);
      setBaselineWatts(1.0);
      setIsPaired(true);
      setIsRateConfirmed(true);
      setTariffSource("soleco-auto");
      tariffSourceRef.current = "soleco-auto";
      setRate(demoRate);
      setMonthlyBudget(1500);
      setAppliances([
        {
          id: "demo-app-1",
          name: "Tough Mama Electric Fan",
          category: "fan",
          room: "Bedroom",
          signatureWatts: 43.9,
          baselineWatts: 1.0,
          minWatts: 37,
          maxWatts: 50,
          monthlyCap: 0,
          dailyHours: 24,
          tolerancePct: 0.2,
          calibratedAt: new Date().toISOString(),
          modes: [
            { name: "Speed 1", watts: 38.2, dailyHours: 18 },
            { name: "Speed 3", watts: 54.1, dailyHours: 6 }
          ]
        },
        {
          id: "demo-app-2",
          name: "Predator Laptop Charger",
          category: "computing",
          room: "Office / Study",
          signatureWatts: 70.6,
          baselineWatts: 1.0,
          minWatts: 60,
          maxWatts: 81,
          monthlyCap: 0,
          dailyHours: 14,
          tolerancePct: 0.2,
          calibratedAt: new Date().toISOString()
        },
        {
          id: "demo-app-3",
          name: "Standard Rice Cooker",
          category: "cooking_thermal",
          room: "Kitchen",
          signatureWatts: 550,
          baselineWatts: 1.0,
          minWatts: 467,
          maxWatts: 632,
          monthlyCap: 0,
          dailyHours: 1.5,
          tolerancePct: 0.2,
          calibratedAt: new Date().toISOString(),
          modes: [
            { name: "Keep Warm", watts: 35, dailyHours: 4 },
            { name: "Cooking Rice", watts: 550, dailyHours: 1.5 }
          ]
        }
      ]);
      setDemoRecentSessions([
        {
          sessionId: "demo-sess-1",
          deviceId: "smart-wire-01",
          applianceId: "demo-app-3",
          applianceName: "Standard Rice Cooker",
          category: "cooking_thermal",
          status: "completed",
          usageKwh: 0.275,
          cost: Number((0.275 * demoRate).toFixed(2)),
          avgWatts: 550,
          peakWatts: 562,
          tariffRate: demoRate,
          disaggregationMethod: "nilm",
          startedAt: isoAt(3 * 3_600_000),
          lastSeenAt: isoAt(2.5 * 3_600_000),
          endedAt: isoAt(2.5 * 3_600_000)
        },
        {
          sessionId: "demo-sess-2",
          deviceId: "smart-wire-01",
          applianceId: "demo-app-1",
          applianceName: "Tough Mama Electric Fan",
          category: "fan",
          status: "completed",
          usageKwh: 0.352,
          cost: Number((0.352 * demoRate).toFixed(2)),
          avgWatts: 44,
          peakWatts: 54,
          tariffRate: demoRate,
          disaggregationMethod: "manual_lock",
          startedAt: isoAt(18 * 3_600_000),
          lastSeenAt: isoAt(10 * 3_600_000),
          endedAt: isoAt(10 * 3_600_000)
        },
        {
          sessionId: "demo-sess-3",
          deviceId: "smart-wire-01",
          applianceId: "demo-app-2",
          applianceName: "Predator Laptop Charger",
          category: "computing",
          status: "completed",
          usageKwh: 0.282,
          cost: Number((0.282 * demoRate).toFixed(2)),
          avgWatts: 70.6,
          peakWatts: 78,
          tariffRate: demoRate,
          disaggregationMethod: "nilm",
          startedAt: isoAt(4 * 86_400_000 + 3 * 3_600_000),
          lastSeenAt: isoAt(4 * 86_400_000),
          endedAt: isoAt(4 * 86_400_000)
        },
        {
          sessionId: "demo-sess-4",
          deviceId: "smart-wire-01",
          applianceId: "demo-app-1",
          applianceName: "Tough Mama Electric Fan",
          category: "fan",
          status: "completed",
          usageKwh: 0.44,
          cost: Number((0.44 * demoRate).toFixed(2)),
          avgWatts: 44,
          peakWatts: 52,
          tariffRate: demoRate,
          disaggregationMethod: "nilm",
          startedAt: isoAt(12 * 86_400_000 + 10 * 3_600_000),
          lastSeenAt: isoAt(12 * 86_400_000),
          endedAt: isoAt(12 * 86_400_000)
        },
        {
          sessionId: "demo-sess-5",
          deviceId: "smart-wire-01",
          applianceId: "demo-app-3",
          applianceName: "Standard Rice Cooker",
          category: "cooking_thermal",
          status: "completed",
          usageKwh: 0.29,
          cost: Number((0.29 * demoRate).toFixed(2)),
          avgWatts: 548,
          peakWatts: 558,
          tariffRate: demoRate,
          disaggregationMethod: "nilm",
          startedAt: isoAt(35 * 86_400_000 + 2 * 3_600_000),
          lastSeenAt: isoAt(35 * 86_400_000),
          endedAt: isoAt(35 * 86_400_000)
        }
      ]);
      setOfflineLogs([
        {
          id: "demo-offline-1",
          startedAt: isoAt(26 * 3_600_000),
          reconnectedAt: isoAt(25.7 * 3_600_000),
          durationSec: 1080,
          deltaKwh: 0.042,
          estimatedCost: Number((0.042 * demoRate).toFixed(2)),
          startEnergy: 12.14,
          endEnergy: 12.182
        }
      ]);
      setCloudStateReady(true);
    }
  }, [initialUser?.id]);

  // Safety unlock: Guarantee body overflow is never stuck or frozen from HMR or lingering modal state
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined" && !isPairOpen && !isAccountOpen && !isCalibrationOpen && !isBaselineOpen && !isUpdatePasswordOpen && !isTariffModalOpen && !isQuickAddOpen) {
      if (!document.querySelector(".modal-backdrop") && !document.querySelector("[role='dialog']:not(.ww-tour-card)")) {
        document.body.classList.remove("modal-open");
        document.body.style.overflow = "";
      }
    }
  }, [isPairOpen, isAccountOpen, isCalibrationOpen, isBaselineOpen, isUpdatePasswordOpen, isTariffModalOpen, isQuickAddOpen]);

  // Handle URL query parameters for one-time tab, modal & guided tour deep linking
  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const tabParam = p.get("tab");
      if (tabParam === "dashboard" || tabParam === "analysis" || tabParam === "appliances" || tabParam === "monitor" || tabParam === "logs") {
        setActiveTab(tabParam);
      } else if (tabParam === "live") {
        setActiveTab("monitor");
      } else if (tabParam === "history") {
        setActiveTab("logs");
      }
      const modalParam = p.get("modal");
      if (modalParam === "calibrate") {
        setIsCalibrationOpen(true);
      } else if (modalParam === "account") {
        setIsAccountOpen(true);
      } else if (modalParam === "pair") {
        setIsPairOpen(true);
      }
      const tourParam = p.get("tour");
      if (tourParam === "1" || tourParam === "true") {
        tourForcedFromUrlRef.current = true;
        setActiveTab("dashboard");
        setTourStep(1);
        setIsTourActive(true);
      }
      if (tabParam || modalParam || tourParam) {
        clearTransientNavigationParams();
      }
    }
  }, []);

  // Enforce strict paired-account-only token persistence and auto-sync granted push subscriptions
  useEffect(() => {
    if (!user) {
      disablePairedAuthPersistence();
      setCompletionNotificationsArmed(false);
      return;
    }
    let active = true;
    void import("@/lib/pushNotifications").then(async (m) => {
      const state = await m.getActivePushSubscriptionState();
      if (!active) return;
      if (state.permission !== "granted") {
        setCompletionNotificationsArmed(false);
        return;
      }
      if (user.id === "demo-user-1" || !m.isWebPushSupported()) {
        setCompletionNotificationsArmed(true);
        return;
      }
      const synced = await m.enableManualLockNotifications(user.id);
      if (active) {
        setCompletionNotificationsArmed(
          synced.status === "subscribed_push" || state.hasPushSubscription
        );
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Apply a single `user_settings` row during initial hydration OR live Realtime updates
  const applyCloudSettingEntry = useCallback(
    (
      userId: string,
      settingKey: string,
      settingValue: unknown,
      isLiveUpdate = false,
      leaseHasEnergy = false
    ): ApplianceRecord[] | null => {
      if (settingKey === "appliances" && Array.isArray(settingValue)) {
        const list = settingValue as ApplianceRecord[];
        if (isLiveUpdate) {
          latestAppliancesRef.current = list;
          setAppliances(list);
          try {
            localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(list));
          } catch (_) {}
        }
        return list;
      }
      if (settingKey === "soleco_consumer_type" && typeof settingValue === "string") {
        const nextType = sanitizeSolecoConsumerType(settingValue);
        solecoConsumerTypeRef.current = nextType;
        setSolecoConsumerType(nextType);
        try {
          localStorage.setItem(getUserStorageKey("soleco-consumer-type", userId), nextType);
        } catch (_) {}
        if (isLiveUpdate && tariffSourceRef.current === "soleco-auto") {
          setRate(getSolecoRateForConsumerType(solecoInfoRef.current, nextType).rate);
        }
      } else if (settingKey === "tariff_source" && (settingValue === "soleco-auto" || settingValue === "manual")) {
        if (isLiveUpdate) {
          setTariffSource(settingValue);
          tariffSourceRef.current = settingValue;
          try {
            localStorage.setItem(getUserStorageKey("tariff-source", userId), settingValue);
            if (settingValue === "manual") {
              const cachedManualRate = parseFloat(localStorage.getItem(getUserStorageKey("rate", userId)) || "");
              if (!Number.isNaN(cachedManualRate) && cachedManualRate > 0) {
                setRate(cachedManualRate);
              }
            }
          } catch (_) {}
          if (settingValue === "soleco-auto") {
            setRate(getSolecoRateForConsumerType(solecoInfoRef.current, solecoConsumerTypeRef.current).rate);
          }
          setIsRateConfirmed(true);
        }
      } else if (settingKey === "tariff_rate" && typeof settingValue === "number") {
        if (isLiveUpdate && settingValue > 0) {
          try {
            localStorage.setItem(getUserStorageKey("rate", userId), String(settingValue));
            localStorage.setItem(getUserStorageKey("rate-confirmed", userId), "true");
          } catch (_) {}
          if (tariffSourceRef.current !== "soleco-auto") {
            setRate(settingValue);
          }
          setIsRateConfirmed(true);
        }
      } else if (settingKey === "monthly_budget" && typeof settingValue === "number") {
        setMonthlyBudget(settingValue);
        try {
          localStorage.setItem(getUserStorageKey("monthly-budget", userId), String(settingValue));
        } catch (_) {}
      } else if (settingKey === "household_name" && typeof settingValue === "string") {
        const cleaned = settingValue.trim().replace(/\s+/g, " ").slice(0, 48);
        setHouseholdName(cleaned);
        try {
          localStorage.setItem(getUserStorageKey("household-name", userId), cleaned);
        } catch (_) {}
      } else if (settingKey === "billing_cycle_day" && (typeof settingValue === "number" || typeof settingValue === "string")) {
        const safeDay = sanitizeBillingCycleDay(settingValue);
        setBillingCycleDay(safeDay);
        try {
          localStorage.setItem(getUserStorageKey("billing-cycle-day", userId), String(safeDay));
        } catch (_) {}
      } else if (settingKey === "baseline_watts" && typeof settingValue === "number") {
        setBaselineWatts(settingValue);
        setIsBaselineMeasured(true);
        try {
          localStorage.setItem(getUserStorageKey("baseline", userId), String(settingValue));
          localStorage.setItem(getUserStorageKey("baseline-measured", userId), "true");
        } catch (_) {}
      } else if (settingKey === "initial_energy" && !leaseHasEnergy) {
        setUserInitialEnergy(Number(settingValue) || 0);
      } else if (settingKey === "accumulated_kwh" && !leaseHasEnergy) {
        setUserAccumulatedKwh(Number(settingValue) || 0);
      } else if (settingKey === "alert_prefs" && settingValue && typeof settingValue === "object") {
        const mergedPrefs = { ...DEFAULT_ALERT_PREFS, ...(settingValue as Partial<AlertPreferences>) };
        setAlertPrefs(mergedPrefs);
        try {
          localStorage.setItem(getUserStorageKey("alert-prefs", userId), JSON.stringify(mergedPrefs));
        } catch (_) {}
      } else if (settingKey === "acknowledged_lock_alerts" && Array.isArray(settingValue)) {
        const cloudAckIds = settingValue.filter((v): v is string => typeof v === "string");
        setAcknowledgedLockAlertIds((prev) => {
          const merged = Array.from(new Set([...cloudAckIds, ...prev])).slice(0, 40);
          try {
            localStorage.setItem(getUserStorageKey("ack-lock-alerts", userId), JSON.stringify(merged));
          } catch (_) {}
          return merged;
        });
      } else if (settingKey === "offline_logs" && Array.isArray(settingValue)) {
        const cloudLogs = (settingValue as OfflineLogEntry[]).filter((item) => {
          if (!item || typeof item.id !== "string") return false;
          const reconnectedMs = Date.parse(item.reconnectedAt);
          return (
            offlineLogsClearedAtMsRef.current <= 0 ||
            !Number.isFinite(reconnectedMs) ||
            reconnectedMs > offlineLogsClearedAtMsRef.current
          );
        });
        const byId = new Map<string, OfflineLogEntry>();
        for (const item of [...knownOfflineLogsRef.current, ...cloudLogs]) {
          if (!item || typeof item.id !== "string" || byId.has(item.id)) continue;
          const reconnectedMs = Date.parse(item.reconnectedAt);
          if (
            offlineLogsClearedAtMsRef.current > 0 &&
            Number.isFinite(reconnectedMs) &&
            reconnectedMs <= offlineLogsClearedAtMsRef.current
          ) {
            continue;
          }
          byId.set(item.id, item);
        }
        const merged = Array.from(byId.values())
          .sort((a, b) => Date.parse(b.reconnectedAt) - Date.parse(a.reconnectedAt))
          .slice(0, MAX_OFFLINE_LOGS);
        knownOfflineLogsRef.current = merged;
        setOfflineLogs(merged);
        try {
          localStorage.setItem(getUserStorageKey("offline-logs", userId), JSON.stringify(merged));
        } catch (_) {}
      } else if (settingKey === "offline_logs_cleared_at" && typeof settingValue === "number" && Number.isFinite(settingValue)) {
        if (settingValue > offlineLogsClearedAtMsRef.current) {
          offlineLogsClearedAtMsRef.current = settingValue;
          try {
            localStorage.setItem(getUserStorageKey("offline-logs-cleared-at", userId), String(settingValue));
          } catch (_) {}
          const filtered = knownOfflineLogsRef.current.filter((item) => {
            const reconnectedMs = Date.parse(item.reconnectedAt);
            return !Number.isFinite(reconnectedMs) || reconnectedMs > settingValue;
          });
          knownOfflineLogsRef.current = filtered;
          setOfflineLogs(filtered);
          try {
            localStorage.setItem(getUserStorageKey("offline-logs", userId), JSON.stringify(filtered));
          } catch (_) {}
        }
      } else if (settingKey === "theme_preference") {
        applySyncedThemePreference(settingValue);
      } else if (settingKey === "sessions_cleared_at" && typeof settingValue === "number") {
        try {
          const clearedKey = `wattwatch-sessions-cleared-at-${userId}`;
          const prevCleared = Number(localStorage.getItem(clearedKey) || 0) || 0;
          if (settingValue > prevCleared) {
            localStorage.setItem(clearedKey, String(settingValue));
            refreshSessionsRef.current?.(true);
          }
        } catch (_) {}
      }
      return null;
    },
    []
  );

  // Sync manual dark/light theme toggle from Header to cloud `user_settings`
  useEffect(() => {
    if (!user || user.id === "demo-user-1") return;
    const handleThemeChanged = (e: Event) => {
      const nextTheme = (e as CustomEvent<{ theme?: string }>).detail?.theme;
      if (nextTheme !== "light" && nextTheme !== "dark") return;
      void getBrowserSupabaseClientAsync().then((supabase) => {
        supabase
          .from("user_settings")
          .upsert(
            {
              user_id: user.id,
              setting_key: "theme_preference",
              setting_value: nextTheme,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id,setting_key" }
          )
          .then(() => {});
      });
    };
    window.addEventListener("wattwatch:theme-changed", handleThemeChanged);
    return () => window.removeEventListener("wattwatch:theme-changed", handleThemeChanged);
  }, [user]);

  // Reactive per-user cloud synchronization & multi-device realtime channel
  useEffect(() => {
    type BrowserSupabaseClient = Awaited<ReturnType<typeof getBrowserSupabaseClientAsync>>;
    let supabaseClient: BrowserSupabaseClient | null = null;
    let userSyncChannel: ReturnType<BrowserSupabaseClient["channel"]> | null = null;
    let isCancelled = false;

    if (!user) {
      // User is logged out: reset all state to clean defaults immediately
      setAppliances([]);
      setHouseholdName("");
      setBillingCycleDay(1);
      setSolecoConsumerType("RR");
      solecoConsumerTypeRef.current = "RR";
      setTariffSource("soleco-auto");
      tariffSourceRef.current = "soleco-auto";
      setRate(solecoInfoRef.current.rate);
      setIsRateConfirmed(true);
      setMonthlyBudget(500);
      setBaselineWatts(0);
      setIsBaselineMeasured(false);
      setIsPaired(false);
      setUserInitialEnergy(0);
      setUserAccumulatedKwh(0);
      setIsReturningUser(false);
      setManualLockedId(null);
      setManualLockStartedAtMs(null);
      setManualLockDurationSec(null);
      setManualLockExpiresAtMs(null);
      setAcknowledgedLockAlertIds([]);
      setOfflineLogs([]);
      knownOfflineLogsRef.current = [];
      pairedAtMsRef.current = 0;
      offlineLogsClearedAtMsRef.current = 0;
      lastOutageScanMsRef.current = 0;
      isScanningOfflineLogsRef.current = false;
      lastOfflineScanRunAtRef.current = 0;
      cloudHydratedForUserRef.current = null;
      wasLiveForOutageRef.current = false;
      sawDisconnectForOutageRef.current = false;
      setAlertPrefs(DEFAULT_ALERT_PREFS);
      setCloudStateReady(false);
      highLoadSustainedSinceRef.current = null;
      alertCooldownRef.current = {};
      return;
    }

    const userId = user.id;
    knownOfflineLogsRef.current = [];
    pairedAtMsRef.current = 0;
    offlineLogsClearedAtMsRef.current = 0;
    lastOutageScanMsRef.current = 0;
    cloudHydratedForUserRef.current = null;
    wasLiveForOutageRef.current = false;
    sawDisconnectForOutageRef.current = false;
    if (userId === "demo-user-1") {
      setCloudStateReady(true);
      return;
    }

    let hasCachedUserSnapshot = false;

    // Step A: Fast hydration from namespaced localStorage for instant UI responsiveness
    try {
      const cachedApps = localStorage.getItem(getUserStorageKey("appliances", userId));
      if (cachedApps) {
        const parsed = JSON.parse(cachedApps);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAppliances(parsed);
          setIsBaselineMeasured(true);
          hasCachedUserSnapshot = true;
        }
      }
      const cachedPaired = localStorage.getItem(getUserStorageKey("is-paired", userId));
      if (cachedPaired === "true") {
        setIsPaired(true);
        setIsReturningUser(true);
        hasCachedUserSnapshot = true;
      }
      const cachedConsumerType = sanitizeSolecoConsumerType(
        localStorage.getItem(getUserStorageKey("soleco-consumer-type", userId))
      );
      setSolecoConsumerType(cachedConsumerType);
      solecoConsumerTypeRef.current = cachedConsumerType;
      const cachedTariffSource = localStorage.getItem(getUserStorageKey("tariff-source", userId));
      const cachedRate = localStorage.getItem(getUserStorageKey("rate", userId));
      if (cachedTariffSource === "soleco-auto") {
        setTariffSource("soleco-auto");
        tariffSourceRef.current = "soleco-auto";
        setRate(getSolecoRateForConsumerType(solecoInfoRef.current, cachedConsumerType).rate);
        setIsRateConfirmed(true);
      } else if (cachedRate) {
        const parsed = parseFloat(cachedRate);
        if (!Number.isNaN(parsed) && parsed > 0) {
          setTariffSource("manual");
          tariffSourceRef.current = "manual";
          setRate(parsed);
          setIsRateConfirmed(true);
        }
      } else {
        setTariffSource("soleco-auto");
        tariffSourceRef.current = "soleco-auto";
        setRate(getSolecoRateForConsumerType(solecoInfoRef.current, cachedConsumerType).rate);
        setIsRateConfirmed(true);
      }
      const cachedHousehold = localStorage.getItem(getUserStorageKey("household-name", userId));
      if (cachedHousehold !== null) {
        setHouseholdName(cachedHousehold.trim().replace(/\s+/g, " ").slice(0, 48));
      }
      const cachedCycleDay = localStorage.getItem(getUserStorageKey("billing-cycle-day", userId));
      if (cachedCycleDay) {
        setBillingCycleDay(sanitizeBillingCycleDay(cachedCycleDay));
      }
      const cachedBudget = localStorage.getItem(getUserStorageKey("monthly-budget", userId));
      if (cachedBudget) {
        const parsed = parseFloat(cachedBudget);
        if (!Number.isNaN(parsed) && parsed > 0) setMonthlyBudget(parsed);
      }
      const cachedBaseline = localStorage.getItem(getUserStorageKey("baseline", userId));
      if (cachedBaseline) {
        const parsed = parseFloat(cachedBaseline);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          setBaselineWatts(parsed);
          setIsBaselineMeasured(true);
        }
      }
      const onboardedFlag = localStorage.getItem(getUserStorageKey("user-onboarded", userId));
      if (onboardedFlag === "true") {
        setIsReturningUser(true);
        hasCachedUserSnapshot = true;
      }
      const cachedAlertPrefs = localStorage.getItem(getUserStorageKey("alert-prefs", userId));
      if (cachedAlertPrefs) {
        const parsedPrefs = JSON.parse(cachedAlertPrefs);
        if (parsedPrefs && typeof parsedPrefs === "object") {
          setAlertPrefs({ ...DEFAULT_ALERT_PREFS, ...parsedPrefs });
        }
      }
      const cachedManualLock = localStorage.getItem(getUserStorageKey("manual-lock", userId));
      const cachedLockMetaRaw = localStorage.getItem(getUserStorageKey("manual-lock-meta", userId));
      if (cachedLockMetaRaw) {
        const parsedMeta = JSON.parse(cachedLockMetaRaw) as {
          applianceId?: string | null;
          startedAtMs?: number | null;
          durationSec?: number | null;
          expiresAtMs?: number | null;
        };
        if (parsedMeta && parsedMeta.applianceId) {
          setManualLockedId(parsedMeta.applianceId);
          setManualLockStartedAtMs(
            typeof parsedMeta.startedAtMs === "number" && Number.isFinite(parsedMeta.startedAtMs)
              ? parsedMeta.startedAtMs
              : null
          );
          const safeMetaDur = sanitizeDurationSeconds(parsedMeta.durationSec);
          setManualLockDurationSec(safeMetaDur);
          setManualLockExpiresAtMs(
            safeMetaDur &&
              typeof parsedMeta.expiresAtMs === "number" &&
              Number.isFinite(parsedMeta.expiresAtMs)
              ? parsedMeta.expiresAtMs
              : null
          );
        } else if (cachedManualLock) {
          setManualLockedId(cachedManualLock);
        }
      } else if (cachedManualLock) {
        setManualLockedId(cachedManualLock);
      }
      const cachedAckAlerts = localStorage.getItem(getUserStorageKey("ack-lock-alerts", userId));
      if (cachedAckAlerts) {
        const parsedAck = JSON.parse(cachedAckAlerts);
        if (Array.isArray(parsedAck)) {
          setAcknowledgedLockAlertIds(parsedAck.filter((v): v is string => typeof v === "string").slice(0, 40));
        }
      }
      const cachedClearedAt = Number(
        localStorage.getItem(getUserStorageKey("offline-logs-cleared-at", userId)) || 0
      );
      if (Number.isFinite(cachedClearedAt) && cachedClearedAt > 0) {
        offlineLogsClearedAtMsRef.current = cachedClearedAt;
      }
      const cachedScanCursor = Number(
        localStorage.getItem(getUserStorageKey("offline-scan-cursor", userId)) || 0
      );
      if (Number.isFinite(cachedScanCursor) && cachedScanCursor > 0) {
        lastOutageScanMsRef.current = cachedScanCursor;
      }
      const cachedOfflineLogs = localStorage.getItem(getUserStorageKey("offline-logs", userId));
      if (cachedOfflineLogs) {
        const parsedLogs = JSON.parse(cachedOfflineLogs);
        if (Array.isArray(parsedLogs)) {
          const filteredCached = (parsedLogs as OfflineLogEntry[])
            .filter((item) => {
              if (!item || typeof item.id !== "string") return false;
              const reconnectedMs = Date.parse(item.reconnectedAt);
              return (
                offlineLogsClearedAtMsRef.current <= 0 ||
                !Number.isFinite(reconnectedMs) ||
                reconnectedMs > offlineLogsClearedAtMsRef.current
              );
            })
            .slice(0, MAX_OFFLINE_LOGS);
          knownOfflineLogsRef.current = filteredCached;
          setOfflineLogs(filteredCached);
        }
      }
      try {
        localStorage.removeItem(getUserStorageKey("last-online-energy", userId));
      } catch (_) {}
    } catch (_) {}

    if (hasCachedUserSnapshot) {
      setCloudStateReady(true);
    }

    // Step B: Fetch authoritative cloud state from Supabase for this user
    async function syncUserData(supabase: BrowserSupabaseClient) {
      let hydratedLeaseActive = false;
      try {
        // 1. Fetch hardware pairing lease, server-evaluated device presence/conflict RPC, settings & devices concurrently
        const [leaseRes, leaseCheckRes, settingsRes, devicesRes] = await Promise.all([
          supabase
            .from("device_owners")
            .select("paired, paired_at, active_until, initial_energy, accumulated_kwh")
            .eq("device_id", "smart-wire-01")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" }),
          supabase
            .from("user_settings")
            .select("setting_key, setting_value")
            .eq("user_id", userId),
          supabase
            .from("user_devices")
            .select("*")
            .eq("user_id", userId)
            .order("calibrated_at", { ascending: false })
        ]);

        if (isCancelled) return;

        const leaseData = leaseRes.data;
        const leaseCheck = (leaseCheckRes.data && typeof leaseCheckRes.data === "object")
          ? (leaseCheckRes.data as {
              isPaired?: boolean;
              isPairedByOtherUser?: boolean;
              isLive?: boolean;
              activeUntil?: string;
              initialEnergy?: number;
              accumulatedKwh?: number;
              manualLock?: ManualLockState | null;
            })
          : null;

        setIsPairedByOtherUser(Boolean(leaseCheck?.isPairedByOtherUser));
        const isDeviceAlive = Boolean(leaseCheck?.isLive);

        const activeUntilIso = leaseCheck?.activeUntil || leaseData?.active_until || null;
        const remainingMs = activeUntilIso
          ? new Date(activeUntilIso).getTime() - Date.now()
          : 0;

        // A confirmed paired lease has valid remaining time inside its 24-hour window.
        // If the plug is momentarily offline/unplugged, we preserve pairing so moving outlets or Wi-Fi blips don't purge ownership.
        const isLeaseActive = Boolean(leaseCheck?.isPaired || (leaseData?.paired && remainingMs > 0));
        hydratedLeaseActive = isLeaseActive;

        if (isLeaseActive) {
          latestPairedRef.current = true;
          const parsedPairedAt = leaseData?.paired_at ? Date.parse(leaseData.paired_at) : NaN;
          pairedAtMsRef.current = Number.isFinite(parsedPairedAt) && parsedPairedAt > 0 ? parsedPairedAt : 0;
          enablePairedAuthPersistence(userId);
          setIsPaired(true);
          setIsReturningUser(true);
          try {
            localStorage.setItem(getUserStorageKey("is-paired", userId), "true");
          } catch (_) {}
          const leaseInitial = Number(leaseCheck?.initialEnergy ?? leaseData?.initial_energy);
          if (Number.isFinite(leaseInitial) && leaseInitial >= 0) {
            setUserInitialEnergy(leaseInitial);
          }
          const leaseAccumulated = Number(leaseCheck?.accumulatedKwh ?? leaseData?.accumulated_kwh);
          if (Number.isFinite(leaseAccumulated) && leaseAccumulated >= 0) {
            setUserAccumulatedKwh(leaseAccumulated);
          }
          if (leaseCheck && "manualLock" in leaseCheck) {
            applyManualLockSnapshot(leaseCheck.manualLock ?? null, userId);
          }
          // Renew lease server-side when device is alive so returning sessions stay active seamlessly
          if (isDeviceAlive && !signingOutRef.current && latestPairedRef.current) {
            supabase.rpc("renew_device_lease", { p_device_id: "smart-wire-01" }).then(() => {});
          }
        } else {
          latestPairedRef.current = false;
          pairedAtMsRef.current = 0;
          // Only paired accounts persist browser login across tab/device closes
          disablePairedAuthPersistence();
          // New or expired user: requires explicit Step 2 pairing via Connect Device / PairModal
          setIsPaired(false);
          try {
            localStorage.setItem(getUserStorageKey("is-paired", userId), "false");
          } catch (_) {}
          applyManualLockSnapshot(null, userId);
        }

        // 2. Parse user settings from concurrently fetched public.user_settings
        const settingsRows = settingsRes.data;

        if (isCancelled) return;

        let richAppliancesFromSettings: ApplianceRecord[] | null = null;

        if (settingsRows && settingsRows.length > 0) {
          for (const row of settingsRows) {
            const parsedApps = applyCloudSettingEntry(
              userId,
              row.setting_key,
              row.setting_value,
              false,
              leaseCheck?.initialEnergy != null || leaseCheck?.accumulatedKwh != null
            );
            if (parsedApps !== null) {
              richAppliancesFromSettings = parsedApps;
            }
          }

          const cloudConsumerTypeRow = settingsRows.find((r) => r.setting_key === "soleco_consumer_type");
          const effectiveConsumerType = cloudConsumerTypeRow?.setting_value
            ? sanitizeSolecoConsumerType(cloudConsumerTypeRow.setting_value)
            : solecoConsumerTypeRef.current;
          solecoConsumerTypeRef.current = effectiveConsumerType;
          setSolecoConsumerType(effectiveConsumerType);
          try {
            localStorage.setItem(getUserStorageKey("soleco-consumer-type", userId), effectiveConsumerType);
          } catch (_) {}

          const cloudTariffSourceRow = settingsRows.find((r) => r.setting_key === "tariff_source");
          const cloudTariffRateRow = settingsRows.find((r) => r.setting_key === "tariff_rate");
          const cloudSourceVal = cloudTariffSourceRow?.setting_value;
          const cloudRateVal =
            typeof cloudTariffRateRow?.setting_value === "number"
              ? cloudTariffRateRow.setting_value
              : NaN;

          if (cloudSourceVal === "soleco-auto") {
            setTariffSource("soleco-auto");
            tariffSourceRef.current = "soleco-auto";
            setRate(getSolecoRateForConsumerType(solecoInfoRef.current, effectiveConsumerType).rate);
            setIsRateConfirmed(true);
            try {
              localStorage.setItem(getUserStorageKey("tariff-source", userId), "soleco-auto");
            } catch (_) {}
          } else if (Number.isFinite(cloudRateVal) && cloudRateVal > 0) {
            setTariffSource("manual");
            tariffSourceRef.current = "manual";
            setRate(cloudRateVal);
            setIsRateConfirmed(true);
            try {
              localStorage.setItem(getUserStorageKey("tariff-source", userId), "manual");
              localStorage.setItem(getUserStorageKey("rate", userId), String(cloudRateVal));
              localStorage.setItem(getUserStorageKey("rate-confirmed", userId), "true");
            } catch (_) {}
          }
        }

        // 3. Hydrate cloud appliances non-destructively across user_settings and public.user_devices
        const deviceRows = Array.isArray(devicesRes?.data)
          ? (devicesRes.data as CloudDeviceRow[]).map(mapCloudDeviceRow)
          : [];
        let cachedLocalApps: ApplianceRecord[] = [];
        try {
          const cachedRaw = localStorage.getItem(getUserStorageKey("appliances", userId));
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            if (Array.isArray(parsed)) cachedLocalApps = parsed;
          }
        } catch (_) {}

        // Also preserve any locally created items saved offline while smart plug or network was disconnected
        const mergedApps = mergeCloudAppliances(richAppliancesFromSettings, deviceRows, cachedLocalApps);
        const deviceIdSet = new Set(deviceRows.map((d) => d.id));
        const settingsIdSet = new Set((richAppliancesFromSettings || []).map((a) => a.id));

        if (mergedApps.length > 0 || richAppliancesFromSettings !== null) {
          setAppliances(mergedApps);
          if (mergedApps.length > 0) {
            setIsBaselineMeasured(true);
          }
          try {
            localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(mergedApps));
          } catch (_) {}

          // Self-heal missing rows between user_settings["appliances"] and public.user_devices
          const missingInDevices = mergedApps.filter((a) => !deviceIdSet.has(a.id));
          if (missingInDevices.length > 0) {
            supabase
              .from("user_devices")
              .upsert(
                missingInDevices.map((app) => toCloudDeviceRow(userId, app)),
                { onConflict: "user_id,appliance_id" }
              )
              .then(() => {});
          }
          if (mergedApps.some((a) => !settingsIdSet.has(a.id))) {
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: userId,
                  setting_key: "appliances",
                  setting_value: mergedApps,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          }
        }
      } catch (_) {
        // Handled gracefully
      } finally {
        if (!isCancelled) {
          cloudHydratedForUserRef.current = userId;
          setCloudStateReady(true);
          if (hydratedLeaseActive) {
            void scanRealOfflineLogsRef.current?.(userId, true);
          }
        }
      }
    }

    let userSyncReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let userSyncReconnectAttempt = 0;

    const subscribeUserSync = (supabase: BrowserSupabaseClient) => {
      if (isCancelled) return;
      if (userSyncChannel) {
        supabase.removeChannel(userSyncChannel);
      }

      // Multiplexed per-user sync channel: appliances, settings, pairing/lock, and instant cross-device sign-out
      userSyncChannel = supabase
        .channel(`user-sync-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "user_devices",
            filter: `user_id=eq.${userId}`
          },
          (payload) => {
            if (isCancelled) return;
            const nextList = applyRealtimeDeviceEvent(
              latestAppliancesRef.current,
              payload.eventType,
              payload.new as Partial<CloudDeviceRow> | null,
              payload.old as Partial<CloudDeviceRow> | null
            );
            if (nextList === latestAppliancesRef.current) return;
            latestAppliancesRef.current = nextList;
            setAppliances(nextList);
            try {
              localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(nextList));
            } catch (_) {}
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "device_owners",
            filter: `user_id=eq.${userId}`
          },
          (payload) => {
            if (isCancelled) return;
            if (payload.eventType === "DELETE") {
              const oldRow = payload.old as Partial<DeviceOwnerRow> | undefined;
              if (oldRow?.device_id && oldRow.device_id !== "smart-wire-01") return;
              disablePairedAuthPersistence();
              setIsPaired(false);
              try {
                localStorage.setItem(getUserStorageKey("is-paired", userId), "false");
              } catch (_) {}
              applyManualLockSnapshot(null, userId);
              return;
            }

            const row = payload.new as Partial<DeviceOwnerRow> | undefined;
            if (!row || row.device_id !== "smart-wire-01") return;
            const pairedFlag = row.paired !== false && (!row.active_until || Date.parse(row.active_until) > Date.now());
            if (!pairedFlag) {
              disablePairedAuthPersistence();
              setIsPaired(false);
              try {
                localStorage.setItem(getUserStorageKey("is-paired", userId), "false");
              } catch (_) {}
              applyManualLockSnapshot(null, userId);
              return;
            }

            enablePairedAuthPersistence(userId);
            setIsPaired(true);
            try {
              localStorage.setItem(getUserStorageKey("is-paired", userId), "true");
            } catch (_) {}

            const nextLockId = row.manual_lock_appliance_id ?? null;
            const prevLockId = manualLockedIdRef.current;
            const nextDur = nextLockId ? sanitizeDurationSeconds(row.manual_lock_duration_sec ?? null) : null;
            const parsedExp = nextLockId && nextDur && row.manual_lock_expires_at ? Date.parse(row.manual_lock_expires_at) : NaN;
            const nextExpMs = Number.isFinite(parsedExp) ? parsedExp : null;

            if (
              nextLockId === prevLockId &&
              nextDur === manualLockDurationSecRef.current &&
              nextExpMs === manualLockExpiresAtMsRef.current
            ) {
              return;
            }

            applyManualLockSnapshot(
              nextLockId
                ? {
                    applianceId: nextLockId,
                    startedAt: row.manual_lock_started_at ?? null,
                    durationSec: nextDur,
                    expiresAt: row.manual_lock_expires_at ?? null
                  }
                : null,
              userId
            );

            if (prevLockId && !nextLockId) {
              refreshSessionsRef.current?.(true);
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "user_settings",
            filter: `user_id=eq.${userId}`
          },
          (payload) => {
            if (isCancelled || payload.eventType === "DELETE") return;
            const row = payload.new as { setting_key?: string; setting_value?: unknown } | undefined;
            if (!row?.setting_key) return;
            applyCloudSettingEntry(userId, row.setting_key, row.setting_value, true);
          }
        )
        .on(
          "broadcast",
          { event: "force_signout" },
          (msg) => {
            if (isCancelled) return;
            const payload = msg?.payload as Partial<ForceSignOutPayload> | undefined;
            if (!payload || payload.originClientId === getTabClientId()) return;
            if (payload.userId && payload.userId !== userId) return;
            disablePairedAuthPersistence();
            void supabase.auth.signOut({ scope: "local" }).catch(() => {});
            broadcastSameBrowserAuthSync("signed_out", userId);
            setUser(null);
            onUserChange(null);
            info("Signed out from another device.", "Signed Out");
          }
        )
        .subscribe((status) => {
          if (isCancelled) return;
          if (status === "SUBSCRIBED") {
            if (userSyncReconnectAttempt > 0) {
              void syncUserData(supabase);
              refreshSessionsRef.current?.(true);
            }
            userSyncReconnectAttempt = 0;
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            const delayMs = Math.min(30_000, 2000 * Math.pow(2, userSyncReconnectAttempt));
            userSyncReconnectAttempt += 1;
            if (userSyncReconnectTimer) clearTimeout(userSyncReconnectTimer);
            userSyncReconnectTimer = setTimeout(() => {
              if (!isCancelled) subscribeUserSync(supabase);
            }, delayMs);
          }
        });
    };

    void getBrowserSupabaseClientAsync().then((supabase) => {
      if (isCancelled) return;
      supabaseClient = supabase;
      void syncUserData(supabase);
      subscribeUserSync(supabase);
    });

    return () => {
      isCancelled = true;
      if (userSyncReconnectTimer) clearTimeout(userSyncReconnectTimer);
      if (userSyncChannel && supabaseClient) {
        supabaseClient.removeChannel(userSyncChannel);
      }
    };
  }, [user?.id, applyManualLockSnapshot, applyCloudSettingEntry, onUserChange, info]);

  useEffect(() => {
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  // Idle chunk pre-warming only on fast networks & non-constrained devices
  useEffect(() => {
    if (!user) return;
    if (typeof document !== "undefined" && document.documentElement.getAttribute("data-perf") === "low") {
      return;
    }
    const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }) : null;
    if (nav?.connection?.saveData || /^(slow-2g|2g|3g)$/i.test(String(nav?.connection?.effectiveType || ""))) {
      return;
    }
    let cancelled = false;
    const warmChunks = () => {
      if (cancelled) return;
      void import("@/components/AnalysisView");
      void import("@/components/AppliancesView");
      void import("@/components/LiveMonitorView");
      void import("@/components/ActivityLogsView");
    };
    const w = typeof window !== "undefined" ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }) : null;
    if (w?.requestIdleCallback) {
      const id = w.requestIdleCallback(warmChunks, { timeout: 2500 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(warmChunks, 1600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user]);

  const handleTabChange = useCallback((tab: AppTab) => {
    startTransition(() => {
      setActiveTab(tab);
    });
    setFocusTarget(null);
    setHighlightStep(null);
    if (typeof window !== "undefined" && window.scrollY > 150) {
      window.scrollTo(0, 0);
    }
  }, []);

  const handleNavigateTab = useCallback((
    tab: AppTab,
    target?: "tariff" | "simulator" | "calibrate" | "baseline"
  ) => {
    startTransition(() => {
      setActiveTab(tab);
    });
    setFocusTarget(target ?? null);
    if (tab !== "dashboard") {
      setHighlightStep(null);
    }
    if (!target && typeof window !== "undefined" && window.scrollY > 150) {
      window.scrollTo(0, 0);
    }
  }, []);

  const handleRateChange = useCallback(
    (
      newRate: number,
      nextSource: TariffSource = "manual",
      nextConsumerType?: SolecoConsumerType
    ) => {
      const cleanRate = Math.round(newRate * 10000) / 10000;
      const nowIso = new Date().toISOString();
      const resolvedConsumerType =
        nextSource === "soleco-auto"
          ? sanitizeSolecoConsumerType(nextConsumerType ?? solecoConsumerTypeRef.current)
          : solecoConsumerTypeRef.current;

      setRate(cleanRate);
      setTariffSource(nextSource);
      tariffSourceRef.current = nextSource;
      if (nextSource === "soleco-auto") {
        solecoConsumerTypeRef.current = resolvedConsumerType;
        setSolecoConsumerType(resolvedConsumerType);
      }
      setIsRateConfirmed(true);
      if (user && user.id !== "demo-user-1") {
        try {
          localStorage.setItem(getUserStorageKey("rate", user.id), String(cleanRate));
          localStorage.setItem(getUserStorageKey("rate-confirmed", user.id), "true");
          localStorage.setItem(getUserStorageKey("tariff-source", user.id), nextSource);
          localStorage.setItem(
            getUserStorageKey("soleco-consumer-type", user.id),
            resolvedConsumerType
          );
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_settings")
              .upsert(
                [
                  {
                    user_id: user.id,
                    setting_key: "tariff_source",
                    setting_value: nextSource,
                    updated_at: nowIso
                  },
                  {
                    user_id: user.id,
                    setting_key: "tariff_rate",
                    setting_value: cleanRate,
                    updated_at: nowIso
                  },
                  {
                    user_id: user.id,
                    setting_key: "soleco_consumer_type",
                    setting_value: resolvedConsumerType,
                    updated_at: nowIso
                  }
                ],
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
            const activeLockId = manualLockedIdRef.current;
            if (activeLockId && isPaired) {
              const lockedApp = latestAppliancesRef.current.find((a) => a.id === activeLockId);
              supabase
                .rpc("configure_manual_tracking_lock", {
                  p_device_id: "smart-wire-01",
                  p_appliance_id: activeLockId,
                  p_appliance_name: lockedApp?.name ?? null,
                  p_category: lockedApp?.category ?? "Other",
                  p_baseline_w: isBaselineMeasured ? baselineWatts : 0,
                  p_tariff_rate: cleanRate,
                  p_duration_seconds: -1
                })
                .then(() => {});
            }
          });
        } catch (_) {}
      }
      if (nextSource === "soleco-auto") {
        const typeLabel = getSolecoRateLabel(resolvedConsumerType);
        success(
          `SOLECO ${typeLabel} rate active (₱${formatExactTariffInput(cleanRate)}/kWh · ${solecoInfoRef.current.periodLabel}).`,
          "SOLECO Auto Rate"
        );
      } else {
        success(
          `Custom electricity rate set to ₱${formatExactTariffInput(cleanRate)}/kWh across forecasts.`,
          "Tariff Rate Updated"
        );
      }
      if (isTourActiveRef.current && tourStepRef.current === 1) {
        setTourStep(2);
      }
    },
    [user, isPaired, isBaselineMeasured, baselineWatts, success]
  );

  const handleSaveHouseholdName = useCallback(
    (nextName: string) => {
      const cleaned = nextName.trim().replace(/\s+/g, " ").slice(0, 48);
      setHouseholdName(cleaned);
      if (user && user.id !== "demo-user-1") {
        try {
          localStorage.setItem(getUserStorageKey("household-name", user.id), cleaned);
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "household_name",
                  setting_value: cleaned,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          });
        } catch (_) {}
      }
      success(
        cleaned
          ? `Household name saved as "${cleaned}".`
          : "Household name cleared.",
        "Profile Updated"
      );
    },
    [user, success]
  );

  const handleBillingCycleDayChange = useCallback(
    (nextDay: number) => {
      const safeDay = sanitizeBillingCycleDay(nextDay);
      setBillingCycleDay(safeDay);
      if (user && user.id !== "demo-user-1") {
        try {
          localStorage.setItem(getUserStorageKey("billing-cycle-day", user.id), String(safeDay));
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "billing_cycle_day",
                  setting_value: safeDay,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          });
        } catch (_) {}
      }
      success(`Billing cycle starts on Day ${safeDay} of each month.`, "Billing Cycle Saved");
    },
    [user, success]
  );

  const handleBudgetChange = useCallback((newBudget: number) => {
    setMonthlyBudget(newBudget);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("monthly-budget", user.id), String(newBudget));
        void getBrowserSupabaseClientAsync().then((supabase) => {
          supabase
            .from("user_settings")
            .upsert(
              {
                user_id: user.id,
                setting_key: "monthly_budget",
                setting_value: newBudget,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id,setting_key" }
            )
            .then(() => {});
        });
      } catch (_) {}
    }
    success(`Monthly budget set to ₱${newBudget.toFixed(0)}. Alert warnings updated.`, "Budget Target Saved");
  }, [user, success]);

  const handleAlertPrefsChange = useCallback((nextPrefs: AlertPreferences) => {
    setAlertPrefs(nextPrefs);
    if (user && user.id !== "demo-user-1") {
      try {
        localStorage.setItem(getUserStorageKey("alert-prefs", user.id), JSON.stringify(nextPrefs));
        void getBrowserSupabaseClientAsync().then((supabase) => {
          supabase
            .from("user_settings")
            .upsert(
              {
                user_id: user.id,
                setting_key: "alert_prefs",
                setting_value: nextPrefs,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id,setting_key" }
            )
            .then(() => {});
        });
      } catch (_) {}
    }
  }, [user]);

  const latestAppliancesRef = useRef<ApplianceRecord[]>(appliances);
  latestAppliancesRef.current = appliances;

  const persistAppliances = useCallback(
    (nextList: ApplianceRecord[]) => {
      latestAppliancesRef.current = nextList;
      setAppliances(nextList);
      try {
        localStorage.setItem(getUserStorageKey("appliances", user?.id), JSON.stringify(nextList));
      } catch (_) {
        // Ignore storage errors
      }
    },
    [user?.id]
  );

  // Real-time telemetry hook connecting to Supabase PostgreSQL table `devices`
  // Privacy & hardware exclusivity: only connect and stream live telemetry when signed in cleanly
  const isDemoUser = user?.id === "demo-user-1";
  const {
    reading: liveReading,
    isLive: hardwareIsLive,
    presenceState,
    lastPacketAt,
    isPairedByOtherUser: realtimePairedByOther,
    isOwnerPaired: realtimeOwnerPaired
  } = useDeviceTelemetry({
    deviceId: "smart-wire-01",
    userId: user?.id ?? null,
    enabled: Boolean(user && !isDemoUser)
  });

  const prevRealtimeOwnerPairedRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!user || isDemoUser) {
      prevRealtimeOwnerPairedRef.current = null;
      return;
    }
    if (realtimePairedByOther !== null) {
      setIsPairedByOtherUser(realtimePairedByOther);
    }
    if (realtimeOwnerPaired === true) {
      setIsPaired(true);
    } else if (
      realtimeOwnerPaired === false &&
      (prevRealtimeOwnerPairedRef.current === true || realtimePairedByOther === true)
    ) {
      disablePairedAuthPersistence();
      setIsPaired(false);
      applyManualLockSnapshot(null, user.id);
    }
    prevRealtimeOwnerPairedRef.current = realtimeOwnerPaired;
  }, [user, isDemoUser, realtimePairedByOther, realtimeOwnerPaired, applyManualLockSnapshot]);

  const hadLockedSessionRef = useRef<boolean>(false);
  const [sessionPowerHistory, setSessionPowerHistory] = useState<number[]>([]);
  const lastSessionTsRef = useRef<number>(0);
  const activeSessionIdsRef = useRef<string[]>([]);

  const pairedNetPower = isPaired && hardwareIsLive && liveReading
    ? (isBaselineMeasured ? Math.max(0, liveReading.power - baselineWatts) : liveReading.power)
    : 0;

  useEffect(() => {
    if (!isPaired || !hardwareIsLive || !liveReading) {
      lastSessionTsRef.current = 0;
      setSessionPowerHistory((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const pktTs = liveReading.timestamp || Date.now();
    if (pktTs === lastSessionTsRef.current) return;
    lastSessionTsRef.current = pktTs;
    setSessionPowerHistory((prev) => [...prev.slice(-11), pairedNetPower]);
  }, [isPaired, hardwareIsLive, liveReading, pairedNetPower]);

  const medianNetPower = useMemo(() => {
    if (sessionPowerHistory.length < 3) return pairedNetPower;
    const window3 = [...sessionPowerHistory.slice(-3)].sort((a, b) => a - b);
    return window3[1];
  }, [sessionPowerHistory, pairedNetPower]);

  useEffect(() => {
    if (pairedNetPower < 2 && medianNetPower < 2 && disambiguatedId !== null) {
      setDisambiguatedId(null);
    }
  }, [pairedNetPower, medianNetPower, disambiguatedId]);

  const sessionNilmResult = useMemo(() => {
    if (!isPaired || !hardwareIsLive || !liveReading) return null;
    return disaggregateActiveLoad(medianNetPower, appliances, disambiguatedId, {
      voltage: liveReading.voltage,
      current: liveReading.current,
      pf: liveReading.pf,
      frequency: liveReading.frequency,
      previousActiveIds: activeSessionIdsRef.current,
      powerHistory: sessionPowerHistory,
      manualLockApplianceId: manualLockedId
    });
  }, [isPaired, hardwareIsLive, liveReading, medianNetPower, appliances, disambiguatedId, sessionPowerHistory, manualLockedId]);

  const {
    activeSessions,
    recentSessions,
    clearSessionHistory,
    refreshSessionsFromCloud
  } = useApplianceSessions({
    userId: user?.id && !isDemoUser ? user.id : undefined,
    deviceId: "smart-wire-01",
    isPaired,
    isLive: hardwareIsLive,
    presenceState,
    readingTimestamp: liveReading?.timestamp,
    currentVoltage: liveReading?.voltage ?? 0,
    nilmResult: sessionNilmResult,
    rate,
    appliances,
    baselineWatts,
    isBaselineMeasured,
    manualLockedId,
    manualLockStartedAtMs
  });
  refreshSessionsRef.current = refreshSessionsFromCloud;

  const effectiveRecentSessions = isDemoUser ? demoRecentSessions : recentSessions;
  const handleClearSessionHistory = useCallback(() => {
    if (isDemoUser) {
      setDemoRecentSessions([]);
    }
    clearSessionHistory();
  }, [isDemoUser, clearSessionHistory]);

  const handleManualLockChange = useCallback(
    async (nextId: string | null, durationSec: number | null = null) => {
      const normalizedNext = nextId || null;
      const targetApp = normalizedNext
        ? latestAppliancesRef.current.find((a) => a.id === normalizedNext) ?? null
        : null;
      const safeDur = normalizedNext ? sanitizeDurationSeconds(durationSec) : null;
      const optimisticStartMs = normalizedNext ? Date.now() : null;
      const optimisticExpiresMs =
        normalizedNext && safeDur && optimisticStartMs
          ? optimisticStartMs + safeDur * 1000
          : null;

      setManualLockedId(normalizedNext);
      setManualLockStartedAtMs(optimisticStartMs);
      setManualLockDurationSec(safeDur);
      setManualLockExpiresAtMs(optimisticExpiresMs);

      if (!user || isDemoUser) return;

      try {
        if (normalizedNext) {
          localStorage.setItem(getUserStorageKey("manual-lock", user.id), normalizedNext);
          localStorage.setItem(
            getUserStorageKey("manual-lock-meta", user.id),
            JSON.stringify({
              applianceId: normalizedNext,
              startedAtMs: optimisticStartMs,
              durationSec: safeDur,
              expiresAtMs: optimisticExpiresMs
            })
          );
        } else {
          localStorage.removeItem(getUserStorageKey("manual-lock", user.id));
          localStorage.removeItem(getUserStorageKey("manual-lock-meta", user.id));
        }
      } catch (_) {}

      if (!isPaired) return;

      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const { data, error } = await supabase.rpc("configure_manual_tracking_lock", {
          p_device_id: "smart-wire-01",
          p_appliance_id: normalizedNext,
          p_appliance_name: targetApp?.name ?? null,
          p_category: targetApp?.category ?? "Other",
          p_baseline_w: isBaselineMeasured ? baselineWatts : 0,
          p_tariff_rate: rate,
          p_duration_seconds: normalizedNext ? (safeDur ?? 0) : 0
        });
        if (!error && data && typeof data === "object") {
          const resObj = data as { manualLock?: ManualLockState | null };
          applyManualLockSnapshot(resObj.manualLock ?? null, user.id);
        }
        refreshSessionsFromCloud(true);
      } catch (_) {}
    },
    [
      user,
      isDemoUser,
      isPaired,
      isBaselineMeasured,
      baselineWatts,
      rate,
      applyManualLockSnapshot,
      refreshSessionsFromCloud
    ]
  );

  useEffect(() => {
    activeSessionIdsRef.current = activeSessions
      .map((s) => s.applianceId)
      .filter((id): id is string => Boolean(id));
  }, [activeSessions]);

  const latestAlertCtxRef = useRef({
    user,
    isPaired,
    hardwareIsLive,
    liveReading,
    pairedNetPower,
    alertPrefs,
    appliances,
    rate,
    monthlyBudget,
    activeSessions,
    toastError,
    info
  });
  latestAlertCtxRef.current = {
    user,
    isPaired,
    hardwareIsLive,
    liveReading,
    pairedNetPower,
    alertPrefs,
    appliances,
    rate,
    monthlyBudget,
    activeSessions,
    toastError,
    info
  };

  const runUsageAlertCheck = useCallback(() => {
    const ctx = latestAlertCtxRef.current;
    if (!ctx.user) return;
    const nowMs = Date.now();
    const livePowerWatts =
      ctx.isPaired && ctx.hardwareIsLive && ctx.liveReading ? ctx.pairedNetPower : 0;

    if (
      ctx.isPaired &&
      ctx.hardwareIsLive &&
      ctx.alertPrefs.highLoadWatts > 0 &&
      livePowerWatts >= ctx.alertPrefs.highLoadWatts
    ) {
      if (highLoadSustainedSinceRef.current === null) {
        highLoadSustainedSinceRef.current = nowMs;
      }
    } else {
      highLoadSustainedSinceRef.current = null;
    }

    const totalCalibratedMonthlyCost = ctx.appliances.reduce(
      (sum, a) => sum + getEffectiveMonthlyCost(a, ctx.rate),
      0
    );
    const liveMonthlyProj = (livePowerWatts * ctx.rate * 8 * 30) / 1000;
    const effectiveMonthlyForecast =
      totalCalibratedMonthlyCost > 0 ? totalCalibratedMonthlyCost : liveMonthlyProj;
    const budgetPercent =
      ctx.monthlyBudget > 0 ? Math.round((effectiveMonthlyForecast / ctx.monthlyBudget) * 100) : 0;

    const triggered = evaluateUsageAlerts({
      isLive: ctx.hardwareIsLive,
      isPaired: ctx.isPaired,
      livePowerWatts,
      highLoadSustainedSinceMs: highLoadSustainedSinceRef.current,
      budgetPercent,
      monthlyBudget: ctx.monthlyBudget,
      effectiveMonthlyForecast,
      activeSessions: ctx.activeSessions,
      appliances: ctx.appliances,
      prefs: ctx.alertPrefs,
      nowMs
    });

    for (const alert of triggered) {
      const cooldownMs = alert.key.startsWith("budget_") ? 30 * 60_000 : 10 * 60_000;
      const lastFired = alertCooldownRef.current[alert.key] ?? 0;
      if (nowMs - lastFired < cooldownMs) continue;
      alertCooldownRef.current[alert.key] = nowMs;

      if (alert.severity === "danger") {
        ctx.toastError(alert.message, alert.title, 7000);
      } else {
        ctx.info(alert.message, alert.title, 7000);
      }

      if (
        ctx.alertPrefs.browserNotifyEnabled &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        try {
          new Notification(alert.title, {
            body: alert.message,
            icon: "/icon.svg",
            tag: alert.key
          });
        } catch (_) {
          // Ignore browser Notification failures
        }
      }
    }
  }, []);

  // Periodic 10s alert heartbeat so sustained high-load (>=30s) fires reliably without workspace re-renders
  useEffect(() => {
    if (!user || !isPaired || !hardwareIsLive) return;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      runUsageAlertCheck();
    }, 10_000);
    return () => clearInterval(timer);
  }, [user, isPaired, hardwareIsLive, runUsageAlertCheck]);

  // Proactive Energy Alerts (Sustained High-Load, Monthly Budget Warnings, & Left-On Reminders)
  useEffect(() => {
    runUsageAlertCheck();
  }, [
    user,
    isPaired,
    hardwareIsLive,
    liveReading,
    pairedNetPower,
    alertPrefs,
    appliances,
    rate,
    monthlyBudget,
    activeSessions,
    runUsageAlertCheck
  ]);

  // Option A Unplug Safety: reset manual target lock only when profile is deleted OR
  // (for local/demo sessions) once live AC mains confirmed idle (< 2W). Never unlock on Wi-Fi drops or blackouts.
  // For signed-in cloud accounts, Postgres ingest_device_telemetry handles 24/7 live unplug auto-resume safely.
  useEffect(() => {
    if (!manualLockedId) {
      hadLockedSessionRef.current = false;
      return;
    }
    const lockedApp = appliances.find((a) => a.id === manualLockedId);
    if (appliances.length > 0 && !lockedApp) {
      hadLockedSessionRef.current = false;
      void handleManualLockChange(null);
      return;
    }
    const hasActiveForLocked = activeSessions.some((s) => s.applianceId === manualLockedId);
    if (hasActiveForLocked) {
      hadLockedSessionRef.current = true;
      return;
    }

    // Cloud accounts rely on server-side AC-verified unplug detection in ingest_device_telemetry
    if (user && !isDemoUser) {
      return;
    }

    // Demo fallback: keep timed locks in grace hold until timer finishes, and never unlock while offline or blacked out
    if (manualLockDurationSec && manualLockDurationSec > 0) {
      return;
    }
    const voltageNow = liveReading?.voltage ?? 0;
    if (!hardwareIsLive || presenceState !== "ONLINE" || voltageNow < 10) {
      return;
    }

    if (lockedApp && hadLockedSessionRef.current && pairedNetPower < 2 && medianNetPower < 2) {
      hadLockedSessionRef.current = false;
      void handleManualLockChange(null);
      info(`Returned to Auto Detect after ${lockedApp.name} finished unplugging.`, "Auto Detect Resumed");
    }
  }, [
    manualLockedId,
    manualLockDurationSec,
    appliances,
    activeSessions,
    pairedNetPower,
    medianNetPower,
    hardwareIsLive,
    presenceState,
    liveReading?.voltage,
    user,
    isDemoUser,
    handleManualLockChange,
    info
  ]);

  // Exact expiry wake-up check: sweeps timed lock in cloud right after manualLockExpiresAtMs without waiting for next cron tick
  useEffect(() => {
    if (!manualLockedId || !manualLockExpiresAtMs) return;
    let isCancelled = false;
    let retryTimer: number | null = null;

    const sweepExpiredLock = async (attempt = 0) => {
      if (isCancelled) return;
      if (isDemoUser) {
        const lockedApp = latestAppliancesRef.current.find((a) => a.id === manualLockedIdRef.current);
        void handleManualLockChange(null);
        success(
          `Demo timer completed for ${lockedApp?.name ?? "locked appliance"}. Returned to Auto Detect.`,
          "Timed Test Complete"
        );
        return;
      }
      if (!user || !isPaired) return;
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const { data } = await supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" });
        if (isCancelled) return;
        if (data && typeof data === "object") {
          const res = data as { isPaired?: boolean; manualLock?: ManualLockState | null };
          applyManualLockSnapshot(res.manualLock ?? null, user.id);
          if (res.manualLock?.applianceId && attempt < 4) {
            const serverExp = res.manualLock.expiresAt ? Date.parse(res.manualLock.expiresAt) : NaN;
            const retryMs = Number.isFinite(serverExp)
              ? Math.max(1200, Math.min(10_000, serverExp - Date.now() + 1500))
              : 2000;
            retryTimer = window.setTimeout(() => void sweepExpiredLock(attempt + 1), retryMs);
          }
        }
        refreshSessionsFromCloud(true);
      } catch (_) {}
    };

    const waitMs = Math.max(0, manualLockExpiresAtMs - Date.now()) + 1500;
    const cappedWaitMs = Math.min(waitMs, 24 * 3600 * 1000);
    const timer = window.setTimeout(() => void sweepExpiredLock(0), cappedWaitMs);
    return () => {
      isCancelled = true;
      window.clearTimeout(timer);
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [
    manualLockedId,
    manualLockExpiresAtMs,
    user,
    isDemoUser,
    isPaired,
    applyManualLockSnapshot,
    refreshSessionsFromCloud,
    handleManualLockChange,
    success
  ]);

  const handleAcknowledgeLockAlert = useCallback(
    (sessionId: string) => {
      if (!sessionId) return;
      setAcknowledgedLockAlertIds((prev) => {
        if (prev.includes(sessionId)) return prev;
        const next = [sessionId, ...prev].slice(0, 40);
        if (user && !isDemoUser) {
          try {
            localStorage.setItem(getUserStorageKey("ack-lock-alerts", user.id), JSON.stringify(next));
          } catch (_) {}
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "acknowledged_lock_alerts",
                  setting_value: next,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          });
        }
        return next;
      });
    },
    [user, isDemoUser]
  );

  const handleEnableCompletionNotifications = useCallback(async () => {
    const { enableManualLockNotifications } = await import("@/lib/pushNotifications");
    const res = await enableManualLockNotifications(user?.id && !isDemoUser ? user.id : null);
    setCompletionNotificationsArmed(res.permission === "granted");
    if (res.permission === "granted") {
      success(res.message, "Completion Alerts Ready");
    } else if (res.status === "denied") {
      toastError(res.message, "Notifications Blocked");
    } else {
      info(res.message, "Notification Status");
    }
  }, [user?.id, isDemoUser, success, toastError, info]);

  const completedLockAlert = useMemo<CompletedLockAlert | null>(() => {
    const cutoffMs = Date.now() - 48 * 3600 * 1000;
    for (const s of recentSessions) {
      if (s.disaggregationMethod !== "manual_lock" || !s.endedAt) continue;
      const endMs = Date.parse(s.endedAt);
      if (!Number.isFinite(endMs) || endMs < cutoffMs) continue;
      if (acknowledgedLockAlertIds.includes(s.sessionId)) continue;

      const isEligibleCloudCompletion =
        s.completionReason === "timer_completed" || s.completionReason === "unplugged";
      if (!isEligibleCloudCompletion && !isDemoUser) continue;

      const copy = buildCompletionNotificationCopy({
        applianceName: s.applianceName || "Locked Appliance",
        usageKwh: s.usageKwh,
        cost: s.cost,
        targetDurationSec: s.targetDurationSec ?? null,
        completionReason: s.completionReason ?? (isDemoUser ? "timer_completed" : null)
      });
      const startMs = Date.parse(s.startedAt);
      return {
        sessionId: s.sessionId,
        applianceId: s.applianceId ?? null,
        applianceName: s.applianceName || "Locked Appliance",
        usageKwh: s.usageKwh,
        cost: s.cost,
        durationMs: Number.isFinite(startMs) ? Math.max(0, endMs - startMs) : 0,
        targetDurationSec: s.targetDurationSec ?? null,
        completionReason: s.completionReason ?? null,
        endedAt: s.endedAt,
        title: copy.title,
        body: copy.body
      };
    }
    return null;
  }, [recentSessions, acknowledgedLockAlertIds, isDemoUser]);

  useEffect(() => {
    if (!completedLockAlert) return;
    if (notifiedAlertSessionIdsRef.current.has(completedLockAlert.sessionId)) return;
    notifiedAlertSessionIdsRef.current.add(completedLockAlert.sessionId);

    success(completedLockAlert.body, completedLockAlert.title, 9000, {
      label: "View Result",
      onClick: () => {
        setActiveTab("dashboard");
        setResultModalSessionId(completedLockAlert.sessionId);
      }
    });

    void import("@/lib/pushNotifications").then(({ showCompletionSystemNotification }) =>
      showCompletionSystemNotification({
        title: completedLockAlert.title,
        body: completedLockAlert.body,
        sessionId: completedLockAlert.sessionId
      })
    );
  }, [completedLockAlert, success]);

  // Re-check cloud lease, pairing status, settings & Manual Lock when returning from sleep/background/bfcache
  useEffect(() => {
    if (!user || isDemoUser) return;
    let hiddenAt = 0;

    const syncStateOnResume = async () => {
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const [{ data }, { data: settingsRows }] = await Promise.all([
          supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" }),
          supabase.from("user_settings").select("setting_key, setting_value").eq("user_id", user.id)
        ]);
        if (Array.isArray(settingsRows)) {
          for (const row of settingsRows) {
            applyCloudSettingEntry(user.id, row.setting_key, row.setting_value, true);
          }
        }
        if (!data || typeof data !== "object") return;
        const res = data as { isPaired?: boolean; manualLock?: ManualLockState | null };
        if (res.isPaired === false) {
          latestPairedRef.current = false;
          pairedAtMsRef.current = 0;
          disablePairedAuthPersistence();
          setIsPaired(false);
          try {
            localStorage.setItem(getUserStorageKey("is-paired", user.id), "false");
          } catch (_) {}
          applyManualLockSnapshot(null, user.id);
          return;
        }
        if (res.isPaired === true) {
          latestPairedRef.current = true;
          enablePairedAuthPersistence(user.id);
          setIsPaired(true);
          try {
            localStorage.setItem(getUserStorageKey("is-paired", user.id), "true");
          } catch (_) {}
        }
        const nextId = res.manualLock?.applianceId ?? null;
        const prevId = manualLockedIdRef.current;
        const nextDur = nextId ? sanitizeDurationSeconds(res.manualLock?.durationSec ?? null) : null;
        const nextExpMs =
          nextId && nextDur && res.manualLock?.expiresAt && Number.isFinite(Date.parse(res.manualLock.expiresAt))
            ? Date.parse(res.manualLock.expiresAt)
            : null;

        if (
          nextId !== prevId ||
          nextDur !== manualLockDurationSecRef.current ||
          nextExpMs !== manualLockExpiresAtMsRef.current
        ) {
          applyManualLockSnapshot(res.manualLock ?? null, user.id);
        }
        refreshSessionsFromCloud(true);
        if (res.isPaired === true) {
          void scanRealOfflineLogsRef.current?.(user.id);
        }
      } catch (_) {}
    };

    const handleVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const hasExpiredTimer = Boolean(
        manualLockedIdRef.current &&
        manualLockExpiresAtMsRef.current &&
        Date.now() >= manualLockExpiresAtMsRef.current
      );
      if (
        document.visibilityState === "visible" &&
        (hasExpiredTimer || (hiddenAt > 0 && Date.now() - hiddenAt >= 4000))
      ) {
        void syncStateOnResume();
      }
    };

    const handleFocus = () => {
      if (
        manualLockedIdRef.current &&
        manualLockExpiresAtMsRef.current &&
        Date.now() >= manualLockExpiresAtMsRef.current
      ) {
        void syncStateOnResume();
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void syncStateOnResume();
      }
    };

    document.addEventListener("visibilitychange", handleVis);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("visibilitychange", handleVis);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [user, isDemoUser, applyManualLockSnapshot, applyCloudSettingEntry, refreshSessionsFromCloud]);

  // Continuous 15-minute background lease heartbeat: keeps active_until 24 hours in the future
  useEffect(() => {
    if (!user || isDemoUser || !isPaired) return;

    const touchLease = async () => {
      // Never renew lease if signing out or if the smart plug is physically unplugged/offline
      if (signingOutRef.current || !latestPairedRef.current || !hardwareIsLive) return;
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        if (signingOutRef.current || !latestPairedRef.current) return;
        await supabase.rpc("renew_device_lease", { p_device_id: "smart-wire-01" });
      } catch (_) {}
    };

    void touchLease();
    const interval = setInterval(touchLease, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user, isDemoUser, isPaired, hardwareIsLive]);

  const handleOpenBaseline = useCallback(() => setIsBaselineOpen(true), []);
  const handleCloseBaseline = useCallback(() => setIsBaselineOpen(false), []);

  const handleOpenCalibration = useCallback(() => {
    setRetestingAppliance(null);
    setIsCalibrationOpen(true);
  }, []);

  const handleRetestAppliance = useCallback((app: ApplianceRecord) => {
    setRetestingAppliance(app);
    setIsCalibrationOpen(true);
  }, []);

  const handleCloseCalibration = useCallback(() => {
    setIsCalibrationOpen(false);
    setRetestingAppliance(null);
  }, []);

  const handleOpenQuickAdd = useCallback(() => setIsQuickAddOpen(true), []);
  const handleCloseQuickAdd = useCallback(() => setIsQuickAddOpen(false), []);

  const handleOpenPair = useCallback(() => setIsPairOpen(true), []);
  const handleClosePair = useCallback(() => setIsPairOpen(false), []);

  const handleOpenAccount = useCallback(() => setIsAccountOpen(true), []);
  const handleCloseAccount = useCallback(() => setIsAccountOpen(false), []);

  const handleBeforeSignOut = useCallback(() => {
    signingOutRef.current = true;
    latestPairedRef.current = false;
    setIsPaired(false);
  }, []);

  const handleAccountAuthChange = useCallback(
    (newUser: User | null) => {
      const wasAuthed = !!user;
      signingOutRef.current = !newUser;
      setUser(newUser);
      onUserChange(newUser);
      if (!newUser) {
        latestPairedRef.current = false;
        setIsPaired(false);
        if (wasAuthed) {
          info("Signed out of your WattWatch account. Smart plug disconnected from this session.", "Signed Out");
        }
      } else {
        success(`Signed in as ${newUser.email}. Your account is synced.`, "Welcome Back");
      }
    },
    [user, onUserChange, info, success]
  );

  const handleCloseUpdatePassword = useCallback(() => {
    setIsUpdatePasswordOpen(false);
    setPasswordModalMode("recovery");
  }, []);

  const handleUpdatePasswordSuccess = useCallback(() => {
    setPasswordModalMode("recovery");
    success("Your password has been updated successfully!", "Password Changed");
  }, [success]);

  const handleCloseResultModal = useCallback(() => setResultModalSessionId(null), []);

  const handleDoneAndDismissResultModal = useCallback(
    (sessionId?: string) => {
      if (sessionId) handleAcknowledgeLockAlert(sessionId);
      setResultModalSessionId(null);
    },
    [handleAcknowledgeLockAlert]
  );

  const handleTestAgainFromResultModal = useCallback(
    (app: ApplianceRecord, durSec: number | null) => {
      if (resultModalSessionId) handleAcknowledgeLockAlert(resultModalSessionId);
      setResultModalSessionId(null);
      handleNavigateTab("monitor");
      setLockWizardRequest({ appliance: app, durationSec: durSec, nonce: Date.now() });
    },
    [resultModalSessionId, handleAcknowledgeLockAlert, handleNavigateTab]
  );

  const handleViewResultHistory = useCallback(() => {
    setResultModalSessionId(null);
    handleNavigateTab("logs");
    setExpandHistorySignal((n) => n + 1);
  }, [handleNavigateTab]);

  const handleMeasureBaseline = handleOpenBaseline;

  const handleSaveBaseline = useCallback(
    (newBaseline: number) => {
      setBaselineWatts(newBaseline);
      setIsBaselineMeasured(true);
      if (user) {
        try {
          localStorage.setItem(getUserStorageKey("baseline", user.id), String(newBaseline));
          localStorage.setItem(getUserStorageKey("baseline-measured", user.id), "true");
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "baseline_watts",
                  setting_value: newBaseline,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
            const activeLockId = manualLockedIdRef.current;
            if (activeLockId && isPaired) {
              const lockedApp = latestAppliancesRef.current.find((a) => a.id === activeLockId);
              supabase
                .rpc("configure_manual_tracking_lock", {
                  p_device_id: "smart-wire-01",
                  p_appliance_id: activeLockId,
                  p_appliance_name: lockedApp?.name ?? null,
                  p_category: lockedApp?.category ?? "Other",
                  p_baseline_w: newBaseline,
                  p_tariff_rate: latestRateRef.current,
                  p_duration_seconds: -1
                })
                .then(() => {});
            }
          });
        } catch (_) {}
      }
      success(
        `Empty plug check saved at ${newBaseline.toFixed(1)}W. Background plug power is now subtracted automatically.`,
        "Empty Plug Check Saved"
      );
      if (!isTourActiveRef.current) {
        setActiveTab("dashboard");
      }
    },
    [user, isPaired, success]
  );

  const handleSaveAppliance = useCallback(
    (newApp: ApplianceRecord) => {
      const currentAppliances = latestAppliancesRef.current;
      const currentRetesting = retestingApplianceRef.current;
      const isFirstAppliance = currentAppliances.length === 0;
      const isExplicitRetest = currentRetesting !== null && currentRetesting.id === newApp.id;
      const existingIndex = currentAppliances.findIndex((a) => a.id === newApp.id);
      let updated: ApplianceRecord[];

      if (isExplicitRetest && existingIndex >= 0) {
        updated = [...currentAppliances];
        updated[existingIndex] = {
          ...newApp,
          dailyHours: newApp.dailyHours ?? currentAppliances[existingIndex].dailyHours ?? 4
        };
        success(`Updated "${newApp.name}" profile (${newApp.signatureWatts.toFixed(0)}W).`, "Appliance Updated");
      } else {
        // Guarantee a fresh unique ID so saving a new calibration NEVER accidentally collides or overwrites existing ones
        const safeId =
          existingIndex >= 0 || !newApp.id || (currentRetesting && newApp.id === currentRetesting.id)
            ? `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
            : newApp.id;

        const safeApp: ApplianceRecord = {
          ...newApp,
          id: safeId,
          dailyHours: newApp.dailyHours ?? 4
        };

        updated = [safeApp, ...currentAppliances];
        if (isFirstAppliance) {
          success(
            `Saved "${safeApp.name}" (${safeApp.signatureWatts.toFixed(0)} W). Step 3 complete! Check Step 4 to see bill savings.`,
            "Appliance Added"
          );
        } else {
          success(`Saved "${safeApp.name}" (${safeApp.signatureWatts.toFixed(0)} W).`, "Appliance Added");
        }
        const isManualEstimate = Boolean(newApp.id?.startsWith("manual-"));
        setHighlightStep(4);
        if (isTourActiveRef.current && tourStepRef.current === 3) {
          setTourStep(4);
        } else if (!isManualEstimate) {
          setActiveTab("dashboard");
        }
        newApp = safeApp;
      }

      persistAppliances(updated);
      setRetestingAppliance(null);

      if (user && user.id !== "demo-user-1") {
        try {
          localStorage.setItem(getUserStorageKey("user-onboarded", user.id), "true");
          setIsReturningUser(true);
          void getBrowserSupabaseClientAsync().then((supabase) => {
            // 1. Batch-upsert updated appliance profiles into public.user_devices so older records stay in sync
            supabase
              .from("user_devices")
              .upsert(
                updated.map((app) => toCloudDeviceRow(user.id, app)),
                { onConflict: "user_id,appliance_id" }
              )
              .then(() => {});

            // 2. Mirror full rich appliance record (including category, dailyHours, and modes) into public.user_settings
            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "appliances",
                  setting_value: updated,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          });
        } catch (_) {}
      }
    },
    [user, persistAppliances, success]
  );

  const handlePairSuccess = useCallback(
    async (pairData?: {
      initialEnergy?: number;
      accumulatedKwh?: number;
      activeUntil?: string;
    }) => {
      const pairedNowMs = Date.now();
      latestPairedRef.current = true;
      pairedAtMsRef.current = pairedNowMs;
      lastOutageScanMsRef.current = pairedNowMs;
      wasLiveForOutageRef.current = false;
      sawDisconnectForOutageRef.current = false;
      setIsPaired(true);
      setIsPairedByOtherUser(false);
      setIsReturningUser(true);
      success("Smart plug connected! Step 2 complete. Proceed to Step 3 to calibrate an appliance.", "Smart Plug Paired");
      // Direct focus to next step (Step 3: Calibrate)
      setHighlightStep(3);
      if (isTourActiveRef.current && tourStepRef.current === 2) {
        setTourStep(3);
      }
      if (!isCalibrationOpenRef.current && !isTourActiveRef.current) {
        setActiveTab("dashboard");
      }
      if (user) {
        enablePairedAuthPersistence(user.id);
        try {
          localStorage.setItem(getUserStorageKey("user-onboarded", user.id), "true");
          localStorage.setItem(getUserStorageKey("is-paired", user.id), "true");
          localStorage.setItem(getUserStorageKey("offline-scan-cursor", user.id), String(pairedNowMs));
          if (typeof pairData?.initialEnergy === "number" && Number.isFinite(pairData.initialEnergy)) {
            setUserInitialEnergy(pairData.initialEnergy);
            if (typeof pairData.accumulatedKwh === "number" && Number.isFinite(pairData.accumulatedKwh)) {
              setUserAccumulatedKwh(pairData.accumulatedKwh);
            }
            return;
          }
          const supabase = await getBrowserSupabaseClientAsync();
          const { data: leaseInfo } = await supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" });
          if (leaseInfo && typeof leaseInfo === "object") {
            const infoObj = leaseInfo as {
              initialEnergy?: number;
              accumulatedKwh?: number;
              manualLock?: ManualLockState | null;
            };
            if (typeof infoObj.initialEnergy === "number" && Number.isFinite(infoObj.initialEnergy)) {
              setUserInitialEnergy(infoObj.initialEnergy);
            }
            if (typeof infoObj.accumulatedKwh === "number" && Number.isFinite(infoObj.accumulatedKwh)) {
              setUserAccumulatedKwh(infoObj.accumulatedKwh);
            }
            if ("manualLock" in infoObj) {
              applyManualLockSnapshot(infoObj.manualLock ?? null, user.id);
            }
          }
        } catch (_) {}
      }
    },
    [user, applyManualLockSnapshot, success]
  );

  const handleQuickPairDevice = useCallback(async (): Promise<boolean> => {
    if (!user || isDemoUser || isQuickPairing) return false;
    setIsQuickPairing(true);
    try {
      const supabase = await getBrowserSupabaseClientAsync();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        toastError("Please sign in with your account to connect the smart plug.", "Sign In Required");
        return false;
      }

      const res = await fetch("/api/device/pair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ deviceId: "smart-wire-01" })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 || data.isPairedByOtherUser) {
          setIsPairedByOtherUser(true);
        }
        toastError(data.error || "Could not connect smart plug right now.", "Pairing Failed");
        return false;
      }

      await handlePairSuccess({
        initialEnergy: typeof data.initialEnergy === "number" ? data.initialEnergy : undefined,
        accumulatedKwh: typeof data.accumulatedKwh === "number" ? data.accumulatedKwh : undefined,
        activeUntil: typeof data.activeUntil === "string" ? data.activeUntil : undefined
      });
      return true;
    } catch {
      toastError("Network error while pairing smart plug. Please try again.", "Pairing Failed");
      return false;
    } finally {
      setIsQuickPairing(false);
    }
  }, [user, isDemoUser, isQuickPairing, handlePairSuccess, toastError]);

  const handleUnpairDevice = useCallback(async () => {
    // 1. Optimistic UI update: instantly revert persistence to session-only & clear lock state
    disablePairedAuthPersistence();
    latestPairedRef.current = false;
    pairedAtMsRef.current = 0;
    lastOutageScanMsRef.current = 0;
    wasLiveForOutageRef.current = false;
    sawDisconnectForOutageRef.current = false;
    setIsPaired(false);
    setUserInitialEnergy(0);
    applyManualLockSnapshot(null, user && !isDemoUser ? user.id : null);
    info("Smart plug unlinked from your account.", "Device Unpaired");

    // 2. Fire single asynchronous backend unpair call and refresh accumulated kWh baseline
    try {
      if (user && !isDemoUser) {
        localStorage.setItem(getUserStorageKey("is-paired", user.id), "false");
        localStorage.removeItem(getUserStorageKey("offline-scan-cursor", user.id));
      }
      const supabase = await getBrowserSupabaseClientAsync();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        const res = await fetch("/api/device/pair?deviceId=smart-wire-01", {
          method: "DELETE",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${session.access_token}`
          }
        }).catch(() => null);
        if (!res || !res.ok) {
          await supabase.rpc("unpair_device", { p_device_id: "smart-wire-01" });
        }
        const { data: ownerRow } = await supabase
          .from("device_owners")
          .select("accumulated_kwh")
          .eq("device_id", "smart-wire-01")
          .eq("user_id", session.user.id)
          .maybeSingle();
        if (ownerRow && typeof ownerRow.accumulated_kwh === "number") {
          setUserAccumulatedKwh(ownerRow.accumulated_kwh);
        }
      }
    } catch (_) {}
  }, [info, applyManualLockSnapshot, user, isDemoUser]);

  const handleDeleteMultipleAppliances = useCallback(
    (ids: string[]) => {
      if (!ids || ids.length === 0) return;
      const currentAppliances = latestAppliancesRef.current;
      const removedApps = currentAppliances.filter((a) => ids.includes(a.id));
      if (removedApps.length === 0) return;
      const count = removedApps.length;
      const target = count === 1 ? removedApps[0] : null;
      const updated = currentAppliances.filter((a) => !ids.includes(a.id));
      persistAppliances(updated);

      const restoreDeleted = () => {
        const currentList = latestAppliancesRef.current;
        const existingIds = new Set(currentList.map((item) => item.id));
        const missingToRestore = removedApps.filter((item) => !existingIds.has(item.id));
        if (missingToRestore.length === 0) return;
        const restoredList = [...missingToRestore, ...currentList];
        persistAppliances(restoredList);
        if (user) {
          try {
            const upsertRows = missingToRestore.map((app) => ({
              user_id: user.id,
              appliance_id: app.id,
              name: app.name,
              category: app.category || getApplianceCategory(app.name),
              daily_hours: app.dailyHours ?? 4,
              modes: app.modes || [],
              signature_watts: app.signatureWatts,
              baseline_watts: app.baselineWatts,
              min_watts: app.minWatts || 0,
              max_watts: app.maxWatts || 0,
              monthly_cap: app.monthlyCap || 0,
              tolerance_pct: app.tolerancePct || 0.2,
              calibrated_at: app.calibratedAt || new Date().toISOString(),
              updated_at: new Date().toISOString()
            }));
            void getBrowserSupabaseClientAsync().then((supabase) => {
              supabase
                .from("user_devices")
                .upsert(upsertRows, { onConflict: "user_id,appliance_id" })
                .then(() => {});
              supabase
                .from("user_settings")
                .upsert(
                  {
                    user_id: user.id,
                    setting_key: "appliances",
                    setting_value: restoredList,
                    updated_at: new Date().toISOString()
                  },
                  { onConflict: "user_id,setting_key" }
                )
                .then(() => {});
            });
          } catch (_) {}
        }
        success(
          count === 1 && target
            ? `Restored "${target.name}" profile.`
            : `Restored ${count} appliance profiles.`,
          "Restored"
        );
      };

      if (count === 1 && target) {
        info(`Removed "${target.name}" profile`, "Appliance Removed", 7000, {
          label: "Undo",
          onClick: restoreDeleted
        });
      } else {
        info(`Removed ${count} appliance profiles`, "Appliances Removed", 7000, {
          label: "Undo",
          onClick: restoreDeleted
        });
      }

      if (user) {
        try {
          void getBrowserSupabaseClientAsync().then((supabase) => {
            supabase
              .from("user_devices")
              .delete()
              .eq("user_id", user.id)
              .in("appliance_id", ids)
              .then(() => {});

            supabase
              .from("user_settings")
              .upsert(
                {
                  user_id: user.id,
                  setting_key: "appliances",
                  setting_value: updated,
                  updated_at: new Date().toISOString()
                },
                { onConflict: "user_id,setting_key" }
              )
              .then(() => {});
          });
        } catch (_) {}
      }
    },
    [user, persistAppliances, info, success]
  );

  const handleDeleteAppliance = useCallback((id: string) => {
    handleDeleteMultipleAppliances([id]);
  }, [handleDeleteMultipleAppliances]);

  const flushPendingHoursPersist = useCallback(() => {
    if (hoursPersistTimerRef.current !== null) {
      window.clearTimeout(hoursPersistTimerRef.current);
      hoursPersistTimerRef.current = null;
    }
    const pendingEntries = Array.from(pendingHoursUpdatesRef.current.entries());
    if (pendingEntries.length === 0) return;
    pendingHoursUpdatesRef.current.clear();

    const latestList = latestAppliancesRef.current;
    try {
      localStorage.setItem(getUserStorageKey("appliances", user?.id), JSON.stringify(latestList));
    } catch (_) {}

    if (user && !isDemoUser) {
      try {
        void getBrowserSupabaseClientAsync().then((supabase) => {
          for (const [appId, updatePayload] of pendingEntries) {
            supabase
              .from("user_devices")
              .update(updatePayload)
              .eq("user_id", user.id)
              .eq("appliance_id", appId)
              .then(() => {});
          }

          supabase
            .from("user_settings")
            .upsert(
              {
                user_id: user.id,
                setting_key: "appliances",
                setting_value: latestList,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id,setting_key" }
            )
            .then(() => {});
        });
      } catch (_) {}
    }
  }, [user, isDemoUser]);

  flushPendingHoursRef.current = flushPendingHoursPersist;

  useEffect(() => {
    const handleFlush = () => flushPendingHoursRef.current();
    window.addEventListener("beforeunload", handleFlush);
    return () => {
      window.removeEventListener("beforeunload", handleFlush);
      handleFlush();
    };
  }, []);

  const handleUpdateApplianceHours = useCallback((id: string, hours: number) => {
    const safeHours = Math.min(24, Math.max(0.1, parseFloat(hours.toFixed(1))));
    let updatedModesToPersist: unknown = undefined;

    const updated = latestAppliancesRef.current.map((a) => {
      if (a.id !== id) return a;
      let updatedModes = a.modes;
      if (a.modes && a.modes.length > 0) {
        const currentTotal = a.modes.reduce((s, m) => s + (m.dailyHours ?? 0), 0) || 1;
        const ratio = safeHours / currentTotal;
        updatedModes = a.modes.map((m) => ({
          ...m,
          dailyHours: parseFloat(Math.max(0.1, (m.dailyHours ?? 0) * ratio).toFixed(1))
        }));
        updatedModesToPersist = updatedModes;
      }
      return { ...a, dailyHours: safeHours, modes: updatedModes };
    });

    latestAppliancesRef.current = updated;
    setAppliances(updated);

    const updatePayload: Record<string, unknown> = {
      daily_hours: safeHours,
      updated_at: new Date().toISOString()
    };
    if (updatedModesToPersist) {
      updatePayload.modes = updatedModesToPersist;
    }
    pendingHoursUpdatesRef.current.set(id, updatePayload);

    if (hoursPersistTimerRef.current !== null) {
      window.clearTimeout(hoursPersistTimerRef.current);
    }
    hoursPersistTimerRef.current = window.setTimeout(() => {
      flushPendingHoursRef.current();
    }, 400);
  }, []);

  const handleEditAppliance = useCallback((updatedAppliance: ApplianceRecord) => {
    const cleanHours = Math.min(24, Math.max(0.1, Number(updatedAppliance.dailyHours) || 4));
    const cleanCategory = updatedAppliance.category || getApplianceCategory(updatedAppliance.name);

    const updated = latestAppliancesRef.current.map((a) => {
      if (a.id !== updatedAppliance.id) return a;
      return {
        ...a,
        ...updatedAppliance,
        category: cleanCategory,
        dailyHours: cleanHours
      };
    });

    persistAppliances(updated);

    if (user) {
      try {
        void getBrowserSupabaseClientAsync().then((supabase) => {
          supabase
            .from("user_devices")
            .update({
              name: updatedAppliance.name,
              category: cleanCategory,
              daily_hours: cleanHours,
              signature_watts: updatedAppliance.signatureWatts,
              updated_at: new Date().toISOString()
            })
            .eq("user_id", user.id)
            .eq("appliance_id", updatedAppliance.id)
            .then(() => {});

          supabase
            .from("user_settings")
            .upsert(
              {
                user_id: user.id,
                setting_key: "appliances",
                setting_value: updated,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id,setting_key" }
            )
            .then(() => {});
        });
      } catch (_) {}
    }
    success(`Updated "${updatedAppliance.name}" profile (${cleanHours} hrs/day · ${updatedAppliance.signatureWatts.toFixed(1)}W).`, "Appliance Saved");
  }, [user, persistAppliances, success]);

  const handleExpandApplianceRange = useCallback((applianceId: string, observedMinW: number, observedMaxW: number) => {
    const currentAppliances = latestAppliancesRef.current;
    const target = currentAppliances.find((a) => a.id === applianceId);
    if (!target) return;

    const existingMin = target.minWatts > 0 ? target.minWatts : target.signatureWatts;
    const existingMax = target.maxWatts > 0 ? target.maxWatts : target.signatureWatts;
    const nextMin = parseFloat(Math.max(1.5, Math.min(existingMin, observedMinW)).toFixed(1));
    const nextMax = parseFloat(Math.max(existingMax, observedMaxW).toFixed(1));

    const updated = currentAppliances.map((a) =>
      a.id === applianceId ? { ...a, minWatts: nextMin, maxWatts: nextMax } : a
    );
    persistAppliances(updated);

    if (user) {
      try {
        void getBrowserSupabaseClientAsync().then((supabase) => {
          supabase
            .from("user_devices")
            .update({
              min_watts: nextMin,
              max_watts: nextMax,
              updated_at: new Date().toISOString()
            })
            .eq("user_id", user.id)
            .eq("appliance_id", applianceId)
            .then(() => {});

          supabase
            .from("user_settings")
            .upsert(
              {
                user_id: user.id,
                setting_key: "appliances",
                setting_value: updated,
                updated_at: new Date().toISOString()
              },
              { onConflict: "user_id,setting_key" }
            )
            .then(() => {});
        });
      } catch (_) {}
    }

    success(`Widened "${target.name}" range to ${nextMin}–${nextMax} W for future Auto Detect matching.`, "Profile Range Updated");
  }, [user, persistAppliances, success]);

  const handleClearHighlightStep = useCallback(() => setHighlightStep(null), []);
  const handleClearFocusTarget = useCallback(() => setFocusTarget(null), []);
  const handleClearSelectedApplianceId = useCallback(() => setFocusedApplianceId(null), []);
  const handleAnalyzeAppliance = useCallback(
    (applianceId?: string) => {
      setFocusedApplianceId(applianceId ?? null);
      handleNavigateTab("analysis", "simulator");
    },
    [handleNavigateTab]
  );
  const handleOpenPairModal = useCallback(() => setIsPairOpen(true), []);
  const handleOpenAccountModal = useCallback(() => setIsAccountOpen(true), []);
  const handleOpenTariffModal = useCallback(() => setIsTariffModalOpen(true), []);
  const handleCloseTariffModal = useCallback(() => setIsTariffModalOpen(false), []);
  const handleConfirmTariffModal = useCallback(
    (
      newRate: number,
      nextSource?: TariffSource,
      nextConsumerType?: SolecoConsumerType
    ) => {
      handleRateChange(newRate, nextSource, nextConsumerType);
      setIsTariffModalOpen(false);
    },
    [handleRateChange]
  );

  const persistOfflineLogs = useCallback(
    async (userId: string, nextLogs: OfflineLogEntry[]) => {
      knownOfflineLogsRef.current = nextLogs;
      try {
        localStorage.setItem(getUserStorageKey("offline-logs", userId), JSON.stringify(nextLogs));
      } catch (_) {}
      if (userId === "demo-user-1") return;
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        await supabase.from("user_settings").upsert(
          {
            user_id: userId,
            setting_key: "offline_logs",
            setting_value: nextLogs,
            updated_at: new Date().toISOString()
          },
          { onConflict: "user_id,setting_key" }
        );
      } catch (_) {}
    },
    []
  );

  const handleClearOfflineLogs = useCallback(() => {
    const clearedTs = Date.now();
    offlineLogsClearedAtMsRef.current = clearedTs;
    lastOutageScanMsRef.current = Math.max(lastOutageScanMsRef.current, clearedTs);
    knownOfflineLogsRef.current = [];
    setOfflineLogs([]);
    if (!user) return;
    try {
      localStorage.setItem(getUserStorageKey("offline-logs-cleared-at", user.id), String(clearedTs));
      localStorage.setItem(
        getUserStorageKey("offline-scan-cursor", user.id),
        String(lastOutageScanMsRef.current)
      );
    } catch (_) {}
    void persistOfflineLogs(user.id, []);
    if (user.id !== "demo-user-1") {
      void getBrowserSupabaseClientAsync().then((supabase) => {
        supabase
          .from("user_settings")
          .upsert(
            {
              user_id: user.id,
              setting_key: "offline_logs_cleared_at",
              setting_value: clearedTs,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id,setting_key" }
          )
          .then(() => {});
      });
    }
  }, [user, persistOfflineLogs]);

  // Detect genuine hardware Wi-Fi outages from server-recorded `device_telemetry_samples`
  // so minimizing/closing a browser tab never triggers false Wi-Fi outage notifications.
  const scanRealOfflineLogsFromCloud = useCallback(
    async (targetUserId: string, force = false) => {
      if (!targetUserId || targetUserId === "demo-user-1" || !latestPairedRef.current) return;
      if (cloudHydratedForUserRef.current !== targetUserId) return;
      if (isScanningOfflineLogsRef.current) return;

      const nowMs = Date.now();
      if (!force && nowMs - lastOfflineScanRunAtRef.current < 8_000) return;

      isScanningOfflineLogsRef.current = true;
      lastOfflineScanRunAtRef.current = nowMs;
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const defaultLookbackMs = nowMs - 12 * 3_600_000;
        const pairedFloorMs =
          pairedAtMsRef.current > 0 ? pairedAtMsRef.current - 15_000 : defaultLookbackMs;
        const cursorFloorMs =
          lastOutageScanMsRef.current > 0 ? lastOutageScanMsRef.current - 1_000 : 0;
        const queryStartMs = Math.max(
          defaultLookbackMs,
          pairedFloorMs,
          offlineLogsClearedAtMsRef.current,
          cursorFloorMs
        );
        const queryStartIso = new Date(queryStartMs).toISOString();

        const PAGE_SIZE = 1000;
        const MAX_PAGES = 6;
        const collectedDesc: TelemetryOutageSample[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const from = page * PAGE_SIZE;
          const to = from + PAGE_SIZE - 1;
          const { data: samplePage, error: sampleErr } = await supabase
            .from("device_telemetry_samples")
            .select("recorded_at, voltage_v, energy_kwh")
            .eq("device_id", "smart-wire-01")
            .gte("recorded_at", queryStartIso)
            .order("recorded_at", { ascending: false })
            .range(from, to);

          if (sampleErr || !samplePage || samplePage.length === 0) break;
          collectedDesc.push(...(samplePage as TelemetryOutageSample[]));
          if (samplePage.length < PAGE_SIZE) break;
        }

        if (collectedDesc.length === 0) return;

        const minReconnectedAtMs = Math.max(
          offlineLogsClearedAtMsRef.current,
          lastOutageScanMsRef.current
        );

        const { entries, latestSampleMs } = detectOfflineEnergyLogsFromSamples({
          samples: collectedDesc.reverse(),
          rate: latestRateRef.current,
          pairedAtMs: pairedAtMsRef.current,
          minReconnectedAtMs
        });

        if (latestSampleMs > lastOutageScanMsRef.current) {
          lastOutageScanMsRef.current = latestSampleMs;
          try {
            localStorage.setItem(
              getUserStorageKey("offline-scan-cursor", targetUserId),
              String(latestSampleMs)
            );
          } catch (_) {}
        }

        if (entries.length === 0) return;

        const existing = knownOfflineLogsRef.current;
        const existingIds = new Set(existing.map((item) => item.id));
        const oldestKeptMs =
          existing.length >= MAX_OFFLINE_LOGS
            ? Math.min(
                ...existing
                  .map((item) => Date.parse(item.reconnectedAt))
                  .filter((ms) => Number.isFinite(ms))
              )
            : 0;

        const newlyAdded = entries.filter((entry) => {
          if (existingIds.has(entry.id)) return false;
          const reconnectedMs = Date.parse(entry.reconnectedAt);
          if (
            oldestKeptMs > 0 &&
            Number.isFinite(reconnectedMs) &&
            reconnectedMs <= oldestKeptMs
          ) {
            return false;
          }
          return true;
        });

        if (newlyAdded.length === 0) return;

        const merged = [...newlyAdded, ...existing]
          .sort((a, b) => Date.parse(b.reconnectedAt) - Date.parse(a.reconnectedAt))
          .slice(0, MAX_OFFLINE_LOGS);

        knownOfflineLogsRef.current = merged;
        setOfflineLogs(merged);
        void persistOfflineLogs(targetUserId, merged);

        if (newlyAdded.length === 1) {
          const entry = newlyAdded[0];
          info(
            `+${entry.deltaKwh.toFixed(3)} kWh used while Wi-Fi was offline (₱${entry.estimatedCost.toFixed(2)}).`,
            "Offline Energy Synced"
          );
        } else {
          const totalDelta = newlyAdded.reduce((sum, item) => sum + item.deltaKwh, 0);
          info(
            `+${totalDelta.toFixed(3)} kWh used while Wi-Fi was offline across ${newlyAdded.length} periods.`,
            "Offline Energy Synced"
          );
        }
      } catch (_) {
        // Non-fatal: retry on next resume or hardware reconnect
      } finally {
        isScanningOfflineLogsRef.current = false;
      }
    },
    [persistOfflineLogs, info]
  );
  scanRealOfflineLogsRef.current = scanRealOfflineLogsFromCloud;

  // Trigger a hardware-verified outage scan only when an active tab sees a real plug disconnect -> reconnect
  useEffect(() => {
    if (!user || isDemoUser || !isPaired) {
      wasLiveForOutageRef.current = false;
      sawDisconnectForOutageRef.current = false;
      return;
    }

    if (presenceState === "OFFLINE" || (!hardwareIsLive && wasLiveForOutageRef.current)) {
      sawDisconnectForOutageRef.current = true;
    }

    if (hardwareIsLive) {
      if (sawDisconnectForOutageRef.current && cloudHydratedForUserRef.current === user.id) {
        sawDisconnectForOutageRef.current = false;
        void scanRealOfflineLogsFromCloud(user.id, true);
      }
      wasLiveForOutageRef.current = true;
    }
  }, [user, isDemoUser, isPaired, hardwareIsLive, presenceState, scanRealOfflineLogsFromCloud]);

  const {
    promptInstall,
    showInstallCta,
    isBannerDismissed,
    dismissBanner,
    isGuideOpen,
    closeGuide,
    platform,
    canNativeInstall,
    isInstalling
  } = usePwaInstall();

  const handleInstallClick = useCallback(() => {
    void promptInstall().then((res) => {
      if (res === "installed") {
        success("WattWatch has been added to your device with the updated PlugPulse icon!", "App Installed");
      }
    });
  }, [promptInstall, success]);

  const isStep1Done = isRateConfirmed;
  const isStep2Done = isPaired && hardwareIsLive;
  const isStep3Done = appliances.length > 0;
  const isStep4Done = isStep1Done && isStep2Done && isStep3Done;
  const completedSetupSteps =
    (isStep1Done ? 1 : 0) +
    (isStep2Done ? 1 : 0) +
    (isStep3Done ? 1 : 0) +
    (isStep4Done ? 1 : 0);
  const firstIncompleteStep: 1 | 2 | 3 | 4 = !isStep1Done
    ? 1
    : !isStep2Done
    ? 2
    : !isStep3Done
    ? 3
    : 4;

  const isTourModalPaused =
    isPairOpen ||
    isAccountOpen ||
    isCalibrationOpen ||
    isBaselineOpen ||
    isUpdatePasswordOpen ||
    isTariffModalOpen ||
    isGuideOpen ||
    Boolean(resultModalSessionId);

  useEffect(() => {
    if (!cloudStateReady || !user || user.id === "demo-user-1") return;
    if (tourForcedFromUrlRef.current) return;
    if (tourAutoStartedForUserRef.current === user.id) return;
    tourAutoStartedForUserRef.current = user.id;

    try {
      const savedTourState = localStorage.getItem(getUserStorageKey("spotlight-tour-v1", user.id));
      if (savedTourState === "completed" || savedTourState === "skipped") {
        return;
      }
    } catch {
      return;
    }

    if (completedSetupSteps < 4 && !isTourModalPaused) {
      setTourStep(firstIncompleteStep);
      setIsTourActive(true);
    }
  }, [cloudStateReady, user, completedSetupSteps, firstIncompleteStep, isTourModalPaused]);

  const handleStartTour = useCallback(
    (stepOverride?: 1 | 2 | 3 | 4) => {
      const targetStep = stepOverride ?? firstIncompleteStep;
      if (targetStep <= 2 && activeTab !== "dashboard") {
        handleTabChange("dashboard");
      }
      setTourStep(targetStep);
      setIsTourActive(true);
    },
    [firstIncompleteStep, activeTab, handleTabChange]
  );

  const handleSkipTour = useCallback(() => {
    setIsTourActive(false);
    if (user && user.id !== "demo-user-1") {
      try {
        localStorage.setItem(getUserStorageKey("spotlight-tour-v1", user.id), "skipped");
      } catch {
        // Ignore storage write errors
      }
    }
  }, [user]);

  const handleCompleteTour = useCallback(() => {
    setIsTourActive(false);
    if (user && user.id !== "demo-user-1") {
      try {
        localStorage.setItem(getUserStorageKey("spotlight-tour-v1", user.id), "completed");
      } catch {
        // Ignore storage write errors
      }
    }
    success("You are ready to track appliances and lower your electric bill.", "4-Step Guide Complete");
  }, [user, success]);

  const handleReplayTour = useCallback(() => {
    if (user && user.id !== "demo-user-1") {
      try {
        localStorage.removeItem(getUserStorageKey("spotlight-tour-v1", user.id));
      } catch {
        // Ignore storage write errors
      }
    }
    if (activeTab !== "dashboard") {
      handleTabChange("dashboard");
    }
    setTourStep(1);
    setIsTourActive(true);
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  }, [user, activeTab, handleTabChange]);

  const handleOpenChangePassword = useCallback(() => {
    setIsAccountOpen(false);
    setPasswordModalMode("change");
    setIsUpdatePasswordOpen(true);
  }, []);

  const handleResetUserData = useCallback(async () => {
    if (!user) return;
    const uid = user.id;
    persistAppliances([]);
    setBaselineWatts(0);
    setIsBaselineMeasured(false);
    setManualLockedId(null);
    setManualLockStartedAtMs(null);
    setManualLockDurationSec(null);
    setManualLockExpiresAtMs(null);
    handleClearSessionHistory();
    handleClearOfflineLogs();

    try {
      const keysToClear = [
        "appliances",
        "baseline",
        "baseline-measured",
        "manual-lock",
        "manual-lock-meta",
      ];
      for (const k of keysToClear) {
        localStorage.removeItem(getUserStorageKey(k, uid));
      }
    } catch {
      // Ignore storage write errors
    }

    if (uid !== "demo-user-1") {
      try {
        const supabase = await getBrowserSupabaseClientAsync();
        await Promise.allSettled([
          supabase.from("user_devices").delete().eq("user_id", uid),
          supabase.from("user_settings").delete().eq("user_id", uid).eq("setting_key", "baseline_watts"),
          supabase.from("user_settings").upsert(
            [
              {
                user_id: uid,
                setting_key: "appliances",
                setting_value: [],
                updated_at: new Date().toISOString()
              },
              {
                user_id: uid,
                setting_key: "manual_lock",
                setting_value: null,
                updated_at: new Date().toISOString()
              }
            ],
            { onConflict: "user_id,setting_key" }
          )
        ]);
      } catch {
        // Ignore transient sync errors; local reset already succeeded
      }
    }

    success("All saved appliances, baseline calibration, usage history, and offline logs have been cleared.", "Data Reset");
  }, [user, persistAppliances, handleClearSessionHistory, handleClearOfflineLogs, success]);

  const handleAccountDeleted = useCallback(async () => {
    const uid = user?.id;
    if (uid && uid !== "demo-user-1") {
      try {
        const keysToClear = [
          "appliances",
          "baseline",
          "baseline-measured",
          "manual-lock",
          "manual-lock-meta",
          "household-name",
          "billing-cycle-day",
          "soleco-consumer-type",
          "tariff-rate",
          "tariff-source",
          "tariff-confirmed",
          "monthly-budget",
          "alert-prefs",
          "offline-logs",
          "offline-logs-cleared-at",
          "offline-scan-cursor",
          "spotlight-tour-v1",
        ];
        for (const k of keysToClear) {
          localStorage.removeItem(getUserStorageKey(k, uid));
        }
      } catch {
        // Ignore storage write errors
      }
    }
    disablePairedAuthPersistence();
    try {
      const supabase = await getBrowserSupabaseClientAsync();
      if (uid && uid !== "demo-user-1") {
        await broadcastGlobalSignOut(supabase, uid).catch(() => {});
      }
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    } catch {
      // Account has already been removed server-side
    }
    setIsPaired(false);
    setUser(null);
    onUserChange(null);
    info("Your account and all saved household data have been permanently deleted.", "Account Deleted");
  }, [user?.id, onUserChange, info]);

  const handleTourPrimaryAction = useCallback(
    (step: 1 | 2 | 3 | 4) => {
      if (step === 1) {
        setIsTariffModalOpen(true);
      } else if (step === 2) {
        setIsPairOpen(true);
      } else if (step === 3) {
        if (activeTab !== "appliances") {
          handleTabChange("appliances");
          if (typeof window !== "undefined") window.scrollTo(0, 0);
        } else if (!isBaselineMeasured) {
          setIsBaselineOpen(true);
        } else {
          setIsCalibrationOpen(true);
        }
      } else {
        if (activeTab !== "analysis") {
          handleTabChange("analysis");
          if (typeof window !== "undefined") window.scrollTo(0, 0);
        } else {
          handleCompleteTour();
        }
      }
    },
    [activeTab, isBaselineMeasured, handleTabChange, handleCompleteTour]
  );

  const handlePrefetchTab = useCallback((tab: AppTab) => {
    if (tab === "analysis") {
      void import("@/components/AnalysisView");
    } else if (tab === "appliances") {
      void import("@/components/AppliancesView");
    } else if (tab === "monitor") {
      void import("@/components/LiveMonitorView");
    } else if (tab === "logs") {
      void import("@/components/ActivityLogsView");
    }
  }, []);

  // Freeze inactive tab live telemetry props so hidden views never waste 1Hz React cycles
  const heldDashboardReadingRef = useRef(liveReading);
  const heldLastPacketAtRef = useRef(lastPacketAt);
  const heldDashboardNilmRef = useRef(sessionNilmResult);
  const heldDashboardActiveSessionsRef = useRef(activeSessions);
  if (activeTab === "dashboard") {
    heldDashboardReadingRef.current = liveReading;
    heldLastPacketAtRef.current = lastPacketAt;
    heldDashboardNilmRef.current = sessionNilmResult;
    heldDashboardActiveSessionsRef.current = activeSessions;
  }
  const dashboardReading = isPaired ? heldDashboardReadingRef.current : null;
  const dashboardLastPacketAt = activeTab === "dashboard" ? lastPacketAt : heldLastPacketAtRef.current;
  const dashboardNilmResult = isPaired ? heldDashboardNilmRef.current : null;
  const dashboardActiveSessions = heldDashboardActiveSessionsRef.current;

  const heldMonitorReadingRef = useRef(liveReading);
  const heldMonitorLastPacketAtRef = useRef(lastPacketAt);
  const heldMonitorNilmRef = useRef(sessionNilmResult);
  const heldMonitorActiveSessionsRef = useRef(activeSessions);
  if (activeTab === "monitor") {
    heldMonitorReadingRef.current = liveReading;
    heldMonitorLastPacketAtRef.current = lastPacketAt;
    heldMonitorNilmRef.current = sessionNilmResult;
    heldMonitorActiveSessionsRef.current = activeSessions;
  }
  const monitorReading = isPaired ? heldMonitorReadingRef.current : null;
  const monitorLastPacketAt = activeTab === "monitor" ? lastPacketAt : heldMonitorLastPacketAtRef.current;
  const monitorNilmResult = isPaired ? heldMonitorNilmRef.current : null;
  const monitorActiveSessions = heldMonitorActiveSessionsRef.current;

  const heldAnalysisActiveSessionsRef = useRef(activeSessions);
  const heldAnalysisRecentSessionsRef = useRef(effectiveRecentSessions);
  if (activeTab === "analysis") {
    heldAnalysisActiveSessionsRef.current = activeSessions;
    heldAnalysisRecentSessionsRef.current = effectiveRecentSessions;
  }
  const analysisActiveSessions = heldAnalysisActiveSessionsRef.current;
  const analysisRecentSessions = heldAnalysisRecentSessionsRef.current;

  const heldLogsActiveSessionsRef = useRef(activeSessions);
  const heldLogsRecentSessionsRef = useRef(effectiveRecentSessions);
  if (activeTab === "logs") {
    heldLogsActiveSessionsRef.current = activeSessions;
    heldLogsRecentSessionsRef.current = effectiveRecentSessions;
  }
  const logsActiveSessions = heldLogsActiveSessionsRef.current;
  const logsRecentSessions = heldLogsRecentSessionsRef.current;

  const analysisAvgPower = activeTab === "analysis" && isPaired ? Math.round((liveReading?.power ?? 0) * 10) / 10 : 0;
  const appliancesRawPower = activeTab === "appliances" && isPaired ? Math.round((liveReading?.power ?? 0) * 10) / 10 : 0;

  return (
    <div className={`min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col ${user ? "ww-atelier-shell" : "auth-page-root"}`}>
      <a href="#main-content" className="skip-link print-hide">
        Skip to main content
      </a>

      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onPrefetchTab={handlePrefetchTab}
        isLive={hardwareIsLive}
        isPaired={isPaired}
        user={user}
        householdName={householdName}
        rate={rate}
        tariffSource={tariffSource}
        solecoConsumerType={solecoConsumerType}
        solecoInfo={solecoInfo}
        isRateConfirmed={isRateConfirmed}
        onRateChange={handleRateChange}
        appliancesCount={appliances.length}
        logsCount={activeSessions.length + offlineLogs.length}
        onOpenPairModal={handleOpenPairModal}
        onOpenAccountModal={handleOpenAccountModal}
        onOpenTariffModal={handleOpenTariffModal}
        preferTariffModal={isTourActive && tourStep === 1}
        showInstallApp={showInstallCta}
        onInstallApp={handleInstallClick}
      />

      <main id="main-content" className="ww-atelier-main flex-1 min-w-0 w-full max-w-full overflow-x-clip pb-28 lg:pb-8">
        <NetworkOfflineBanner />
        {!cloudStateReady ? (
          <WorkspaceInitialSkeleton />
        ) : (
          <>
            <div
              className={activeTab === "dashboard" ? "tab-panel-fade min-w-0 w-full max-w-full" : "hidden"}
              aria-hidden={activeTab !== "dashboard"}
            >
              <DashboardView
                reading={dashboardReading}
                isLive={hardwareIsLive}
                presenceState={presenceState}
                lastPacketAt={dashboardLastPacketAt}
                nilmResult={dashboardNilmResult}
                rate={rate}
                tariffSource={tariffSource}
                solecoInfo={solecoInfo}
                solecoConsumerType={solecoConsumerType}
                isRateConfirmed={isRateConfirmed}
                onRateChange={handleRateChange}
                monthlyBudget={monthlyBudget}
                onBudgetChange={handleBudgetChange}
                baselineWatts={baselineWatts}
                isBaselineMeasured={isBaselineMeasured}
                isPaired={isPaired}
                isPairedByOtherUser={isPairedByOtherUser}
                isQuickPairing={isQuickPairing}
                onQuickPair={handleQuickPairDevice}
                appliancesCount={appliances.length}
                appliances={appliances}
                activeSessions={dashboardActiveSessions}
                completedLockAlert={completedLockAlert}
                onDismissCompletedLockAlert={handleAcknowledgeLockAlert}
                onOpenLockResult={setResultModalSessionId}
                isReturningUser={isReturningUser}
                onOpenPairModal={handleOpenPair}
                onOpenCalibration={handleOpenCalibration}
                onNavigateTab={handleNavigateTab}
                onAnalyzeAppliance={handleAnalyzeAppliance}
                highlightStep={highlightStep}
                onClearHighlightStep={handleClearHighlightStep}
                onOpenTariffModal={handleOpenTariffModal}
                onStartTour={handleStartTour}
                showInstallBanner={showInstallCta && !isBannerDismissed}
                onInstallApp={handleInstallClick}
                onDismissInstallBanner={dismissBanner}
                userId={user?.id ?? null}
              />
            </div>

            {visitedTabs.analysis && (
              <div
                className={activeTab === "analysis" ? "tab-panel-fade min-w-0 w-full max-w-full" : "hidden"}
                aria-hidden={activeTab !== "analysis"}
              >
                <AnalysisView
                  rate={rate}
                  tariffSource={tariffSource}
                  solecoInfo={solecoInfo}
                  onRateChange={handleRateChange}
                  monthlyBudget={monthlyBudget}
                  onBudgetChange={handleBudgetChange}
                  averagePower={analysisAvgPower}
                  baselineWatts={baselineWatts}
                  appliances={appliances}
                  onUpdateApplianceHours={handleUpdateApplianceHours}
                  onEditAppliance={handleEditAppliance}
                  focusTarget={activeTab === "analysis" ? focusTarget : null}
                  onClearFocusTarget={handleClearFocusTarget}
                  selectedApplianceId={focusedApplianceId}
                  onClearSelectedApplianceId={handleClearSelectedApplianceId}
                  isLive={activeTab === "analysis" && hardwareIsLive && isPaired}
                  activeSessions={analysisActiveSessions}
                  recentSessions={analysisRecentSessions}
                  onOpenCalibration={handleOpenCalibration}
                  billingCycleDay={billingCycleDay}
                  onBillingCycleDayChange={handleBillingCycleDayChange}
                  householdName={householdName}
                />
              </div>
            )}

            {visitedTabs.appliances && (
              <div
                className={activeTab === "appliances" ? "tab-panel-fade min-w-0 w-full max-w-full" : "hidden"}
                aria-hidden={activeTab !== "appliances"}
              >
                <AppliancesView
                  appliances={appliances}
                  baselineWatts={baselineWatts}
                  isBaselineMeasured={isBaselineMeasured}
                  isLive={activeTab === "appliances" && hardwareIsLive && isPaired}
                  isPaired={isPaired}
                  rawPower={appliancesRawPower}
                  rate={rate}
                  onRateChange={handleRateChange}
                  onOpenCalibration={handleOpenCalibration}
                  onOpenQuickAdd={handleOpenQuickAdd}
                  onOpenPairModal={handleOpenPair}
                  onMeasureBaseline={handleMeasureBaseline}
                  onDeleteAppliance={handleDeleteAppliance}
                  onDeleteMultipleAppliances={handleDeleteMultipleAppliances}
                  onUpdateApplianceHours={handleUpdateApplianceHours}
                  onRetestAppliance={handleRetestAppliance}
                  onEditAppliance={handleEditAppliance}
                  onAnalyzeAppliance={handleAnalyzeAppliance}
                  focusTarget={activeTab === "appliances" ? focusTarget : null}
                  onClearFocusTarget={handleClearFocusTarget}
                />
              </div>
            )}

            {visitedTabs.monitor && (
              <div
                className={activeTab === "monitor" ? "tab-panel-fade min-w-0 w-full max-w-full" : "hidden"}
                aria-hidden={activeTab !== "monitor"}
              >
                <LiveMonitorView
                  reading={monitorReading}
                  isLive={hardwareIsLive}
                  presenceState={presenceState}
                  lastPacketAt={monitorLastPacketAt}
                  nilmResult={monitorNilmResult}
                  rate={rate}
                  baselineWatts={baselineWatts}
                  isBaselineMeasured={isBaselineMeasured}
                  isPaired={isPaired}
                  appliancesCount={appliances.length}
                  appliances={appliances}
                  activeSessions={monitorActiveSessions}
                  disambiguatedId={disambiguatedId}
                  onDisambiguate={setDisambiguatedId}
                  manualLockedId={manualLockedId}
                  manualLockStartedAtMs={manualLockStartedAtMs}
                  manualLockDurationSec={manualLockDurationSec}
                  manualLockExpiresAtMs={manualLockExpiresAtMs}
                  onManualLockChange={handleManualLockChange}
                  completedLockAlert={completedLockAlert}
                  onDismissCompletedLockAlert={handleAcknowledgeLockAlert}
                  onOpenLockResult={setResultModalSessionId}
                  lockWizardRequest={lockWizardRequest}
                  completionNotificationsArmed={completionNotificationsArmed}
                  onEnableCompletionNotifications={handleEnableCompletionNotifications}
                  onExpandApplianceRange={handleExpandApplianceRange}
                  userInitialEnergy={userInitialEnergy}
                  userAccumulatedKwh={userAccumulatedKwh}
                  onOpenPairModal={handleOpenPair}
                  onOpenCalibration={handleOpenCalibration}
                  onNavigateTab={handleNavigateTab}
                  onAnalyzeAppliance={handleAnalyzeAppliance}
                />
              </div>
            )}

            {visitedTabs.logs && (
              <div
                className={activeTab === "logs" ? "tab-panel-fade min-w-0 w-full max-w-full" : "hidden"}
                aria-hidden={activeTab !== "logs"}
              >
                <ActivityLogsView
                  activeSessions={logsActiveSessions}
                  recentSessions={logsRecentSessions}
                  offlineLogs={offlineLogs}
                  onClearSessionHistory={handleClearSessionHistory}
                  onClearOfflineLogs={handleClearOfflineLogs}
                  isPaired={isPaired}
                  isLive={hardwareIsLive}
                  manualLockedId={manualLockedId}
                  manualLockDurationSec={manualLockDurationSec}
                  manualLockExpiresAtMs={manualLockExpiresAtMs}
                  expandHistorySignal={expandHistorySignal}
                />
              </div>
            )}
          </>
        )}
      </main>

      {isPairOpen && (
        <PairModal
          isOpen={isPairOpen}
          onClose={handleClosePair}
          onPairedSuccess={handlePairSuccess}
          onUnpair={handleUnpairDevice}
          deviceId="smart-wire-01"
          isPaired={isPaired}
          isLive={hardwareIsLive}
          externalPairedByOtherUser={isPairedByOtherUser}
          externalVoltage={liveReading?.voltage ?? null}
          rawPower={liveReading?.power ?? 0}
          presenceState={presenceState}
          lastPacketAt={lastPacketAt}
          baselineWatts={baselineWatts}
        />
      )}

      {isAccountOpen && (
        <AccountModal
          isOpen={isAccountOpen}
          onClose={handleCloseAccount}
          user={user}
          showInstallApp={showInstallCta}
          onInstallApp={handleInstallClick}
          householdName={householdName}
          onSaveHouseholdName={handleSaveHouseholdName}
          onReplayTour={handleReplayTour}
          onOpenChangePassword={handleOpenChangePassword}
          onResetUserData={handleResetUserData}
          onAccountDeleted={handleAccountDeleted}
          isDemoUser={isDemoUser}
          alertPrefs={alertPrefs}
          onAlertPrefsChange={handleAlertPrefsChange}
          isPaired={isPaired}
          onBeforeSignOut={handleBeforeSignOut}
          onAuthChange={handleAccountAuthChange}
        />
      )}

      {isUpdatePasswordOpen && (
        <UpdatePasswordModal
          isOpen={isUpdatePasswordOpen}
          mode={passwordModalMode}
          userEmail={user?.email ?? null}
          onClose={handleCloseUpdatePassword}
          onSuccess={handleUpdatePasswordSuccess}
        />
      )}

      {isCalibrationOpen && (
        <CalibrationModal
          isOpen={isCalibrationOpen}
          onClose={handleCloseCalibration}
          baselineWatts={baselineWatts}
          livePower={liveReading?.power ?? 0}
          isLive={hardwareIsLive}
          isPaired={isPaired}
          isPairedByOtherUser={isPairedByOtherUser}
          isQuickPairing={isQuickPairing}
          onQuickPair={handleQuickPairDevice}
          rate={rate}
          onSaveAppliance={handleSaveAppliance}
          initialAppliance={retestingAppliance}
        />
      )}

      {isBaselineOpen && (
        <BaselineModal
          isOpen={isBaselineOpen}
          onClose={handleCloseBaseline}
          isLive={hardwareIsLive}
          livePower={liveReading?.power ?? 0}
          currentBaseline={baselineWatts}
          onSaveBaseline={handleSaveBaseline}
        />
      )}

      {isGuideOpen && (
        <PwaInstallModal
          isOpen={isGuideOpen}
          onClose={closeGuide}
          platform={platform}
          canNativeInstall={canNativeInstall}
          isInstalling={isInstalling}
          onTriggerNativeInstall={handleInstallClick}
        />
      )}

      {resultModalSessionId && (() => {
        const inspectedSession =
          effectiveRecentSessions.find((s) => s.sessionId === resultModalSessionId) ?? null;
        const inspectedAlert =
          completedLockAlert?.sessionId === resultModalSessionId ? completedLockAlert : null;
        if (!inspectedSession && !inspectedAlert) return null;
        const targetAppId = inspectedSession?.applianceId ?? inspectedAlert?.applianceId ?? null;
        const targetAppName = (
          inspectedSession?.applianceName ?? inspectedAlert?.applianceName ?? ""
        ).toLowerCase();
        const inspectedAppliance =
          (targetAppId ? appliances.find((a) => a.id === targetAppId) : undefined) ??
          (targetAppName ? appliances.find((a) => a.name.toLowerCase() === targetAppName) : undefined) ??
          null;

        return (
          <ManualLockResultModal
            isOpen
            session={inspectedSession}
            alert={inspectedAlert}
            matchedAppliance={inspectedAppliance}
            defaultRate={rate}
            onClose={handleCloseResultModal}
            onDoneAndDismiss={handleDoneAndDismissResultModal}
            onTestAgain={handleTestAgainFromResultModal}
            onViewHistory={handleViewResultHistory}
          />
        );
      })()}

      {isTariffModalOpen && (
        <TariffModal
          isOpen={isTariffModalOpen}
          onClose={handleCloseTariffModal}
          rate={rate}
          tariffSource={tariffSource}
          solecoInfo={solecoInfo}
          solecoConsumerType={solecoConsumerType}
          isRateConfirmed={isRateConfirmed}
          onRateChange={handleConfirmTariffModal}
        />
      )}

      {isQuickAddOpen && (
        <QuickAddApplianceModal
          isOpen={isQuickAddOpen}
          onClose={handleCloseQuickAdd}
          rate={rate}
          onSaveAppliance={handleSaveAppliance}
        />
      )}

      {cloudStateReady && isTourActive && (
        <GuidedSetupSpotlight
          isOpen={isTourActive}
          isPaused={isTourModalPaused}
          step={tourStep}
          activeTab={activeTab}
          rate={rate}
          tariffSource={tariffSource}
          solecoPeriodLabel={solecoInfo.periodLabel}
          isStep1Done={isStep1Done}
          isStep2Done={isStep2Done}
          isStep3Done={isStep3Done}
          isStep4Done={isStep4Done}
          isPaired={isPaired}
          isBaselineMeasured={isBaselineMeasured}
          appliancesCount={appliances.length}
          onStepChange={setTourStep}
          onNavigateTab={handleTabChange}
          onPrimaryAction={handleTourPrimaryAction}
          onSkip={handleSkipTour}
          onComplete={handleCompleteTour}
        />
      )}
      <MobileModalViewportSync />
    </div>
  );
}
