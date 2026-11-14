"use client";

import React, { useState, useEffect, useCallback, useTransition, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";
import { Header } from "@/components/Header";
import { DashboardView } from "@/components/DashboardView";
import { AuthView } from "@/components/AuthView";
import { ToastProvider, useToast } from "@/components/ui/Toast";
import { useDeviceTelemetry } from "@/hooks/useDeviceTelemetry";
import { useApplianceSessions } from "@/hooks/useApplianceSessions";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { getApplianceCategory } from "@/lib/applianceCombos";
import { disaggregateActiveLoad } from "@/lib/calculations";
import {
  DEFAULT_ALERT_PREFS,
  evaluateUsageAlerts,
  type AlertPreferences
} from "@/lib/alertRules";
import type { ApplianceRecord } from "@/types";

const AnalysisView = dynamic(
  () => import("@/components/AnalysisView").then((m) => m.AnalysisView),
  {
    ssr: false,
    loading: () => (
      <div className="ww-page-shell w-full px-4 py-12 text-center text-xs font-mono text-[var(--text-muted)]">
        Loading Energy Analysis...
      </div>
    )
  }
);

const AppliancesView = dynamic(
  () => import("@/components/AppliancesView").then((m) => m.AppliancesView),
  {
    ssr: false,
    loading: () => (
      <div className="ww-page-shell w-full px-4 py-12 text-center text-xs font-mono text-[var(--text-muted)]">
        Loading My Appliances...
      </div>
    )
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
const BaselineModal = dynamic(
  () => import("@/components/BaselineModal").then((m) => m.BaselineModal),
  { ssr: false }
);
const UpdatePasswordModal = dynamic(
  () => import("@/components/UpdatePasswordModal").then((m) => m.UpdatePasswordModal),
  { ssr: false }
);

function getUserStorageKey(key: string, userId?: string | null): string {
  if (!userId) return `wattwatch-guest-${key}`;
  return `wattwatch-${key}-${userId}`;
}

function WattWatchDashboardContent() {
  const { success, info, error: toastError } = useToast();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"dashboard" | "analysis" | "appliances">("dashboard");
  const [visitedTabs, setVisitedTabs] = useState<{
    dashboard: boolean;
    analysis: boolean;
    appliances: boolean;
  }>({ dashboard: true, analysis: false, appliances: false });
  const [focusTarget, setFocusTarget] = useState<"tariff" | "simulator" | "calibrate" | "baseline" | null>(null);
  const [highlightStep, setHighlightStep] = useState<number | null>(null);
  const [isPairOpen, setIsPairOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [retestingAppliance, setRetestingAppliance] = useState<ApplianceRecord | null>(null);
  const [isBaselineOpen, setIsBaselineOpen] = useState(false);
  const [isUpdatePasswordOpen, setIsUpdatePasswordOpen] = useState(false);

  const [rate, setRate] = useState(14.83);
  const [isRateConfirmed, setIsRateConfirmed] = useState(false);
  const [monthlyBudget, setMonthlyBudget] = useState(500);
  const [baselineWatts, setBaselineWatts] = useState(0);
  const [isBaselineMeasured, setIsBaselineMeasured] = useState(false);
  const [isPaired, setIsPaired] = useState(false);
  const [isPairedByOtherUser, setIsPairedByOtherUser] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [userInitialEnergy, setUserInitialEnergy] = useState<number>(0);
  const [userAccumulatedKwh, setUserAccumulatedKwh] = useState<number>(0);
  const [isReturningUser, setIsReturningUser] = useState<boolean>(false);

  // Calibrated appliances list starts empty until user calibrates an appliance
  const [appliances, setAppliances] = useState<ApplianceRecord[]>([]);
  const [plugLabel, setPlugLabel] = useState<string>("Main Smart Plug");
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(DEFAULT_ALERT_PREFS);
  const highLoadSustainedSinceRef = useRef<number | null>(null);
  const alertCooldownRef = useRef<Record<string, number>>({});

  // Test and developer event listener to mock pairing & telemetry
  useEffect(() => {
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

  // Purge legacy un-namespaced keys on mount & listen to Supabase Auth state transitions
  useEffect(() => {
    // 1. Purge legacy global keys that previously caused cross-account data leakage
    try {
      localStorage.removeItem("wattwatch-rate");
      localStorage.removeItem("wattwatch-rate-confirmed");
      localStorage.removeItem("wattwatch-baseline");
      localStorage.removeItem("wattwatch-baseline-measured");
      localStorage.removeItem("wattwatch-monthly-budget");
      localStorage.removeItem("wattwatch-appliances");
    } catch (_) {}

    const supabase = createBrowserSupabaseClient();

    // 2. Initial Session Check
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (typeof window !== "undefined") {
          const p = new URLSearchParams(window.location.search);
          if (p.get("demo") === "true" || p.get("preview") === "true") {
            setUser({ id: "demo-user-1", email: "researcher@sjc-maasin.edu.ph" } as User);
            setIsBaselineMeasured(true);
            setBaselineWatts(1.0);
            setIsPaired(true);
            setIsRateConfirmed(true);
            setRate(14.83);
            setMonthlyBudget(1500);
            setAppliances([
              {
                id: "demo-app-1",
                name: "Tough Mama Electric Fan",
                category: "fan",
                signatureWatts: 43.9,
                baselineWatts: 1.0,
                minWatts: 37,
                maxWatts: 50,
                monthlyCap: 0,
                dailyHours: 24,
                tolerancePct: 15,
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
                signatureWatts: 70.6,
                baselineWatts: 1.0,
                minWatts: 60,
                maxWatts: 81,
                monthlyCap: 0,
                dailyHours: 14,
                tolerancePct: 15,
                calibratedAt: new Date().toISOString()
              },
              {
                id: "demo-app-3",
                name: "Standard Rice Cooker",
                category: "cooking",
                signatureWatts: 550,
                baselineWatts: 1.0,
                minWatts: 467,
                maxWatts: 632,
                monthlyCap: 0,
                dailyHours: 1.5,
                tolerancePct: 15,
                calibratedAt: new Date().toISOString(),
                modes: [
                  { name: "Keep Warm", watts: 35, dailyHours: 4 },
                  { name: "Cooking Rice", watts: 550, dailyHours: 1.5 }
                ]
              }
            ]);
            setAuthLoading(false);
            return;
          }
        }
        const initialUser =
          data?.session?.user && !data.session.user.is_anonymous ? data.session.user : null;
        setUser(initialUser);
      })
      .catch(() => {})
      .finally(() => {
        setAuthLoading(false);
      });

    // 3. Auth Listener for login / logout / token refreshes & password recovery
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      const validUser = session?.user && !session.user.is_anonymous ? session.user : null;
      setUser(validUser);
      setAuthLoading(false);

      if (event === "PASSWORD_RECOVERY") {
        setIsUpdatePasswordOpen(true);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Safety unlock: Guarantee body overflow is never stuck or frozen from HMR or lingering modal state
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.body.classList.remove("modal-open");
      document.body.style.overflow = "";
    }
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined" && !isPairOpen && !isAccountOpen && !isCalibrationOpen && !isBaselineOpen && !isUpdatePasswordOpen) {
      if (!document.querySelector(".modal-backdrop") && !document.querySelector("[role='dialog']")) {
        document.body.classList.remove("modal-open");
        document.body.style.overflow = "";
      }
    }
  }, [isPairOpen, isAccountOpen, isCalibrationOpen, isBaselineOpen, isUpdatePasswordOpen]);

  // Handle URL query parameters for seamless tab & modal deep linking
  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const tabParam = p.get("tab");
      if (tabParam === "dashboard" || tabParam === "analysis" || tabParam === "appliances") {
        setActiveTab(tabParam);
      }
      const modalParam = p.get("modal");
      if (modalParam === "calibrate") {
        setIsCalibrationOpen(true);
      } else if (modalParam === "account") {
        setIsAccountOpen(true);
      } else if (modalParam === "pair") {
        setIsPairOpen(true);
      }
    }
  }, []);

  // Reactive per-user cloud synchronization & multi-device realtime channel
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    let userDevicesChannel: ReturnType<typeof supabase.channel> | null = null;
    let isCancelled = false;

    if (!user) {
      // User is logged out: reset all state to clean defaults immediately
      setAppliances([]);
      setRate(14.83);
      setIsRateConfirmed(false);
      setMonthlyBudget(500);
      setBaselineWatts(0);
      setIsBaselineMeasured(false);
      setIsPaired(false);
      setUserInitialEnergy(0);
      setUserAccumulatedKwh(0);
      setIsReturningUser(false);
      setPlugLabel("Main Smart Plug");
      setAlertPrefs(DEFAULT_ALERT_PREFS);
      highLoadSustainedSinceRef.current = null;
      alertCooldownRef.current = {};
      return;
    }

    const userId = user.id;

    // Step A: Fast hydration from namespaced localStorage for instant UI responsiveness
    try {
      const cachedApps = localStorage.getItem(getUserStorageKey("appliances", userId));
      if (cachedApps) {
        const parsed = JSON.parse(cachedApps);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAppliances(parsed);
          setIsBaselineMeasured(true);
        }
      }
      const cachedRate = localStorage.getItem(getUserStorageKey("rate", userId));
      if (cachedRate) {
        const parsed = parseFloat(cachedRate);
        if (!Number.isNaN(parsed) && parsed > 0) {
          setRate(parsed);
          setIsRateConfirmed(true);
        }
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
      }
      const cachedPlugLabel = localStorage.getItem(getUserStorageKey("plug-label", userId));
      if (cachedPlugLabel && cachedPlugLabel.trim()) {
        setPlugLabel(cachedPlugLabel.trim());
      }
      const cachedAlertPrefs = localStorage.getItem(getUserStorageKey("alert-prefs", userId));
      if (cachedAlertPrefs) {
        const parsedPrefs = JSON.parse(cachedAlertPrefs);
        if (parsedPrefs && typeof parsedPrefs === "object") {
          setAlertPrefs({ ...DEFAULT_ALERT_PREFS, ...parsedPrefs });
        }
      }
    } catch (_) {}

    // Step B: Fetch authoritative cloud state from Supabase for this user
    async function syncUserData() {
      try {
        // 1. Fetch hardware pairing lease, server-evaluated device presence/conflict RPC & user settings concurrently
        const [leaseRes, leaseCheckRes, settingsRes] = await Promise.all([
          supabase
            .from("device_owners")
            .select("paired, active_until, initial_energy, accumulated_kwh")
            .eq("device_id", "smart-wire-01")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" }),
          supabase
            .from("user_settings")
            .select("setting_key, setting_value")
            .eq("user_id", userId)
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
            })
          : null;

        setIsPairedByOtherUser(Boolean(leaseCheck?.isPairedByOtherUser));
        const isDeviceAlive = Boolean(leaseCheck?.isLive);

        const activeUntilIso = leaseCheck?.activeUntil || leaseData?.active_until || null;
        const remainingMs = activeUntilIso
          ? new Date(activeUntilIso).getTime() - Date.now()
          : 0;

        // A confirmed paired lease has more than 1 minute remaining (24-hour lease).
        // If the plug is momentarily offline/unplugged, we preserve pairing so moving outlets or Wi-Fi blips don't purge ownership.
        const isLeaseActive = Boolean(leaseCheck?.isPaired || (leaseData?.paired && remainingMs > 60000));

        if (isLeaseActive) {
          setIsPaired(true);
          setIsReturningUser(true);
          const leaseInitial = Number(leaseCheck?.initialEnergy ?? leaseData?.initial_energy);
          if (Number.isFinite(leaseInitial) && leaseInitial >= 0) {
            setUserInitialEnergy(leaseInitial);
          }
          const leaseAccumulated = Number(leaseCheck?.accumulatedKwh ?? leaseData?.accumulated_kwh);
          if (Number.isFinite(leaseAccumulated) && leaseAccumulated >= 0) {
            setUserAccumulatedKwh(leaseAccumulated);
          }
          // Touch active_until to 24 hours immediately when device is alive so returning sessions stay alive seamlessly
          if (isDeviceAlive) {
            const next24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
            supabase
              .from("device_owners")
              .update({ active_until: next24h, paired: true })
              .eq("device_id", "smart-wire-01")
              .eq("user_id", userId)
              .then(() => {});
          }
        } else {
          // New or expired user (remainingMs <= 60000): requires explicit Step 2 pairing via Connect Device / PairModal
          setIsPaired(false);
          if (leaseData && !leaseData.paired && remainingMs <= 60000) {
            // Clean up already-expired probe lease so OLED displays 'Needs Pairing'
            supabase
              .from("device_owners")
              .delete()
              .eq("device_id", "smart-wire-01")
              .eq("user_id", userId)
              .then(() => {});
          }
        }

        // 2. Parse user settings from concurrently fetched public.user_settings
        const settingsRows = settingsRes.data;

        if (isCancelled) return;

        let richAppliancesFromSettings: ApplianceRecord[] | null = null;

        if (settingsRows && settingsRows.length > 0) {
          for (const row of settingsRows) {
            if (row.setting_key === "appliances" && Array.isArray(row.setting_value) && row.setting_value.length > 0) {
              richAppliancesFromSettings = row.setting_value;
            } else if (row.setting_key === "tariff_rate" && typeof row.setting_value === "number") {
              setRate(row.setting_value);
              setIsRateConfirmed(true);
              try {
                localStorage.setItem(getUserStorageKey("rate", userId), String(row.setting_value));
                localStorage.setItem(getUserStorageKey("rate-confirmed", userId), "true");
              } catch (_) {}
            } else if (row.setting_key === "monthly_budget" && typeof row.setting_value === "number") {
              setMonthlyBudget(row.setting_value);
              try {
                localStorage.setItem(getUserStorageKey("monthly-budget", userId), String(row.setting_value));
              } catch (_) {}
            } else if (row.setting_key === "baseline_watts" && typeof row.setting_value === "number") {
              setBaselineWatts(row.setting_value);
              setIsBaselineMeasured(true);
              try {
                localStorage.setItem(getUserStorageKey("baseline", userId), String(row.setting_value));
                localStorage.setItem(getUserStorageKey("baseline-measured", userId), "true");
              } catch (_) {}
            } else if (row.setting_key === "initial_energy" && leaseCheck?.initialEnergy == null) {
              setUserInitialEnergy(Number(row.setting_value) || 0);
            } else if (row.setting_key === "accumulated_kwh" && leaseCheck?.accumulatedKwh == null) {
              setUserAccumulatedKwh(Number(row.setting_value) || 0);
            } else if (row.setting_key === "plug_label" && typeof row.setting_value === "string" && row.setting_value.trim()) {
              const cleanPlugLabel = row.setting_value.trim();
              setPlugLabel(cleanPlugLabel);
              try {
                localStorage.setItem(getUserStorageKey("plug-label", userId), cleanPlugLabel);
              } catch (_) {}
            } else if (row.setting_key === "alert_prefs" && row.setting_value && typeof row.setting_value === "object") {
              const mergedPrefs = { ...DEFAULT_ALERT_PREFS, ...(row.setting_value as Partial<AlertPreferences>) };
              setAlertPrefs(mergedPrefs);
              try {
                localStorage.setItem(getUserStorageKey("alert-prefs", userId), JSON.stringify(mergedPrefs));
              } catch (_) {}
            }
          }
        }

        // 3. Hydrate cloud appliances: prefer rich JSON from user_settings, fallback to user_devices rows
        if (richAppliancesFromSettings && richAppliancesFromSettings.length > 0) {
          setAppliances(richAppliancesFromSettings);
          setIsBaselineMeasured(true);
          try {
            localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(richAppliancesFromSettings));
          } catch (_) {}
        } else {
          const { data: cloudApps } = await supabase
            .from("user_devices")
            .select("*")
            .eq("user_id", userId)
            .order("calibrated_at", { ascending: false });

          if (isCancelled) return;

          if (cloudApps && cloudApps.length > 0) {
            const mapped: ApplianceRecord[] = cloudApps.map((row: any) => ({
              id: row.appliance_id,
              name: row.name,
              category: row.category || undefined,
              signatureWatts: Number(row.signature_watts) || 0,
              baselineWatts: Number(row.baseline_watts) || 0,
              minWatts: Number(row.min_watts) || 0,
              maxWatts: Number(row.max_watts) || 0,
              monthlyCap: Number(row.monthly_cap) || 0,
              dailyHours: Number(row.daily_hours) || 4,
              tolerancePct: Number(row.tolerance_pct) || 0.2,
              modes: row.modes && Array.isArray(row.modes) && row.modes.length > 0 ? row.modes : undefined,
              calibratedAt: row.calibrated_at || new Date().toISOString()
            }));
            setAppliances(mapped);
            setIsBaselineMeasured(true);
            try {
              localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(mapped));
            } catch (_) {}
          }
        }
      } catch (_) {
        // Handled gracefully
      }
    }

    syncUserData();

    // Step C: Realtime multi-device subscription: changes on another device reflect instantly
    userDevicesChannel = supabase
      .channel(`user-devices-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_devices",
          filter: `user_id=eq.${userId}`
        },
        async () => {
          if (isCancelled) return;
          const { data: freshApps } = await supabase
            .from("user_devices")
            .select("*")
            .eq("user_id", userId)
            .order("calibrated_at", { ascending: false });

          if (isCancelled || !freshApps) return;

          const mapped: ApplianceRecord[] = freshApps.map((row: any) => ({
            id: row.appliance_id,
            name: row.name,
            category: row.category || undefined,
            signatureWatts: Number(row.signature_watts) || 0,
            baselineWatts: Number(row.baseline_watts) || 0,
            minWatts: Number(row.min_watts) || 0,
            maxWatts: Number(row.max_watts) || 0,
            monthlyCap: Number(row.monthly_cap) || 0,
            dailyHours: Number(row.daily_hours) || 4,
            tolerancePct: Number(row.tolerance_pct) || 0.2,
            modes: row.modes && Array.isArray(row.modes) && row.modes.length > 0 ? row.modes : undefined,
            calibratedAt: row.calibrated_at || new Date().toISOString()
          }));
          setAppliances(mapped);
          try {
            localStorage.setItem(getUserStorageKey("appliances", userId), JSON.stringify(mapped));
          } catch (_) {}
        }
      )
      .subscribe();

    return () => {
      isCancelled = true;
      if (userDevicesChannel) {
        supabase.removeChannel(userDevicesChannel);
      }
    };
  }, [user?.id]);

  useEffect(() => {
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  // Idle chunk pre-warming after auth so switching tabs on slow devices has zero bundle wait
  useEffect(() => {
    if (!user || authLoading) return;
    let cancelled = false;
    const warmChunks = () => {
      if (cancelled) return;
      void import("@/components/AnalysisView");
      void import("@/components/AppliancesView");
    };
    const w = typeof window !== "undefined" ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }) : null;
    if (w?.requestIdleCallback) {
      const id = w.requestIdleCallback(warmChunks, { timeout: 2000 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = setTimeout(warmChunks, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, authLoading]);

  const handleTabChange = useCallback((tab: "dashboard" | "analysis" | "appliances") => {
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
    tab: "dashboard" | "analysis" | "appliances",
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

  const handleRateChange = useCallback((newRate: number) => {
    setRate(newRate);
    setIsRateConfirmed(true);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("rate", user.id), String(newRate));
        localStorage.setItem(getUserStorageKey("rate-confirmed", user.id), "true");
        const supabase = createBrowserSupabaseClient();
        supabase
          .from("user_settings")
          .upsert(
            {
              user_id: user.id,
              setting_key: "tariff_rate",
              setting_value: newRate,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id,setting_key" }
          )
          .then(() => {});
      } catch (_) {}
    }
    success(`Electricity rate set to ₱${newRate.toFixed(2)}/kWh. Step 1 complete!`, "Tariff Rate Confirmed");
    // Direct focus to the next incomplete setup step (Step 2: Smart Plug)
    setHighlightStep(2);
    setActiveTab("dashboard");
  }, [user, success]);

  const handleBudgetChange = useCallback((newBudget: number) => {
    setMonthlyBudget(newBudget);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("monthly-budget", user.id), String(newBudget));
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }
    success(`Monthly ceiling budget set to ₱${newBudget.toFixed(0)}. Real-time alerts enabled.`, "Budget Target Saved");
  }, [user, success]);

  const handlePlugLabelChange = useCallback((nextLabel: string) => {
    const cleanLabel = nextLabel.trim().slice(0, 32) || "Main Smart Plug";
    setPlugLabel(cleanLabel);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("plug-label", user.id), cleanLabel);
        const supabase = createBrowserSupabaseClient();
        supabase
          .from("user_settings")
          .upsert(
            {
              user_id: user.id,
              setting_key: "plug_label",
              setting_value: cleanLabel,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id,setting_key" }
          )
          .then(() => {});
      } catch (_) {}
    }
    success(`Smart plug labeled as "${cleanLabel}".`, "Location Updated");
  }, [user, success]);

  const handleAlertPrefsChange = useCallback((nextPrefs: AlertPreferences) => {
    setAlertPrefs(nextPrefs);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("alert-prefs", user.id), JSON.stringify(nextPrefs));
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }
  }, [user]);

  const latestAppliancesRef = useRef<ApplianceRecord[]>(appliances);
  latestAppliancesRef.current = appliances;

  const persistAppliances = (nextList: ApplianceRecord[]) => {
    setAppliances(nextList);
    try {
      localStorage.setItem(getUserStorageKey("appliances", user?.id), JSON.stringify(nextList));
    } catch (_) {
      // Ignore storage errors
    }
  };

  // Real-time telemetry hook connecting to Supabase PostgreSQL table `devices`
  // Privacy & hardware exclusivity: only connect and stream live telemetry when actively paired
  const {
    reading: liveReading,
    isLive: hardwareIsLive,
    presenceState,
    lastPacketAt
  } = useDeviceTelemetry({
    deviceId: "smart-wire-01",
    enabled: true
  });

  const [disambiguatedId, setDisambiguatedId] = useState<string | null>(null);
  const [manualLockedId, setManualLockedId] = useState<string | null>(null);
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
      setSessionPowerHistory([]);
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

  const { activeSessions, recentSessions, clearSessionHistory } = useApplianceSessions({
    userId: user?.id,
    deviceId: "smart-wire-01",
    isPaired,
    isLive: hardwareIsLive,
    presenceState,
    readingTimestamp: liveReading?.timestamp,
    nilmResult: sessionNilmResult,
    rate
  });

  useEffect(() => {
    activeSessionIdsRef.current = activeSessions
      .map((s) => s.applianceId)
      .filter((id): id is string => Boolean(id));
  }, [activeSessions]);

  // Proactive Energy Alerts (Sustained High-Load, Monthly Budget Warnings, & Left-On Reminders)
  useEffect(() => {
    if (!user || authLoading) return;
    const nowMs = Date.now();
    const livePowerWatts = isPaired && hardwareIsLive && liveReading ? liveReading.power : 0;

    if (isPaired && hardwareIsLive && alertPrefs.highLoadWatts > 0 && livePowerWatts >= alertPrefs.highLoadWatts) {
      if (highLoadSustainedSinceRef.current === null) {
        highLoadSustainedSinceRef.current = nowMs;
      }
    } else {
      highLoadSustainedSinceRef.current = null;
    }

    const totalCalibratedMonthlyCost = appliances.reduce((sum, a) => {
      const sigWatts = Number(a.signatureWatts) || 0;
      const hours = Number(a.dailyHours) || 4;
      return sum + ((sigWatts * hours * 30) / 1000) * rate;
    }, 0);
    const liveMonthlyProj = (livePowerWatts * rate * 8 * 30) / 1000;
    const effectiveMonthlyForecast = totalCalibratedMonthlyCost > 0 ? totalCalibratedMonthlyCost : liveMonthlyProj;
    const budgetPercent = monthlyBudget > 0 ? Math.round((effectiveMonthlyForecast / monthlyBudget) * 100) : 0;

    const triggered = evaluateUsageAlerts({
      isLive: hardwareIsLive,
      isPaired,
      livePowerWatts,
      highLoadSustainedSinceMs: highLoadSustainedSinceRef.current,
      budgetPercent,
      monthlyBudget,
      effectiveMonthlyForecast,
      activeSessions,
      appliances,
      prefs: alertPrefs,
      nowMs
    });

    for (const alert of triggered) {
      const cooldownMs = alert.key.startsWith("budget_") ? 30 * 60_000 : 10 * 60_000;
      const lastFired = alertCooldownRef.current[alert.key] ?? 0;
      if (nowMs - lastFired < cooldownMs) continue;
      alertCooldownRef.current[alert.key] = nowMs;

      if (alert.severity === "danger") {
        toastError(alert.message, alert.title, 7000);
      } else {
        info(alert.message, alert.title, 7000);
      }

      if (
        alertPrefs.browserNotifyEnabled &&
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
  }, [
    user,
    authLoading,
    isPaired,
    hardwareIsLive,
    liveReading,
    alertPrefs,
    appliances,
    rate,
    monthlyBudget,
    activeSessions,
    toastError,
    info
  ]);

  // Option A Unplug Safety: reset manual target lock automatically once the locked appliance's
  // session ends at idle (< 2W) or if that profile is deleted, preventing future misattribution.
  useEffect(() => {
    if (!manualLockedId) {
      hadLockedSessionRef.current = false;
      return;
    }
    const lockedApp = appliances.find((a) => a.id === manualLockedId);
    if (!lockedApp) {
      hadLockedSessionRef.current = false;
      setManualLockedId(null);
      return;
    }
    const hasActiveForLocked = activeSessions.some((s) => s.applianceId === manualLockedId);
    if (hasActiveForLocked) {
      hadLockedSessionRef.current = true;
      return;
    }
    if (hadLockedSessionRef.current && pairedNetPower < 2 && medianNetPower < 2) {
      hadLockedSessionRef.current = false;
      setManualLockedId(null);
      info(`Returned to Auto Detect after ${lockedApp.name} finished unplugging.`, "Auto Detect Resumed");
    }
  }, [manualLockedId, appliances, activeSessions, pairedNetPower, medianNetPower, info]);

  // Continuous 15-minute background lease heartbeat: keeps active_until 24 hours in the future
  // ONLY while the dashboard is open AND the physical hardware is actively online & streaming
  useEffect(() => {
    if (!user || !isPaired) return;
    const supabase = createBrowserSupabaseClient();

    const touchLease = async () => {
      // Never renew lease if the smart plug is physically unplugged or offline!
      if (!hardwareIsLive) return;
      try {
        const next24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        await supabase
          .from("device_owners")
          .update({ active_until: next24h, paired: true })
          .eq("device_id", "smart-wire-01")
          .eq("user_id", user.id);
      } catch (_) {}
    };

    touchLease();
    const interval = setInterval(touchLease, 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user, isPaired, hardwareIsLive]);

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

  const handleOpenPair = useCallback(() => setIsPairOpen(true), []);
  const handleClosePair = useCallback(() => setIsPairOpen(false), []);

  const handleOpenAccount = useCallback(() => setIsAccountOpen(true), []);
  const handleCloseAccount = useCallback(() => setIsAccountOpen(false), []);

  const handleMeasureBaseline = handleOpenBaseline;

  const handleSaveBaseline = (newBaseline: number) => {
    setBaselineWatts(newBaseline);
    setIsBaselineMeasured(true);
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("baseline", user.id), String(newBaseline));
        localStorage.setItem(getUserStorageKey("baseline-measured", user.id), "true");
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }
    success(`ESP32 baseline recorded at ${newBaseline.toFixed(1)}W. Background power will be automatically subtracted.`, "Baseline Recorded");
    setActiveTab("dashboard");
  };

  const handleSaveAppliance = (newApp: ApplianceRecord) => {
    const isFirstAppliance = appliances.length === 0;
    const isExplicitRetest = retestingAppliance !== null && retestingAppliance.id === newApp.id;
    const existingIndex = appliances.findIndex((a) => a.id === newApp.id);
    let updated: ApplianceRecord[];

    if (isExplicitRetest && existingIndex >= 0) {
      updated = [...appliances];
      updated[existingIndex] = {
        ...newApp,
        dailyHours: newApp.dailyHours ?? appliances[existingIndex].dailyHours ?? 4
      };
      success(`Updated "${newApp.name}" profile (${newApp.signatureWatts.toFixed(0)}W).`, "Appliance Updated");
    } else {
      // Guarantee a fresh unique ID so saving a new calibration NEVER accidentally collides or overwrites existing ones
      const safeId = existingIndex >= 0 || !newApp.id || (retestingAppliance && newApp.id === retestingAppliance.id)
        ? `app_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        : newApp.id;

      const safeApp: ApplianceRecord = {
        ...newApp,
        id: safeId,
        dailyHours: newApp.dailyHours ?? 4
      };

      updated = [safeApp, ...appliances];
      if (isFirstAppliance) {
        success(`Calibrated "${safeApp.name}" (${safeApp.signatureWatts.toFixed(0)}W net signature). Step 3 complete! Check Step 4 to simulate bill savings.`, "Appliance Calibrated");
      } else {
        success(`Saved "${safeApp.name}" (${safeApp.signatureWatts.toFixed(0)}W net signature).`, "Appliance Added");
      }
      setHighlightStep(4);
      setActiveTab("dashboard");
      newApp = safeApp;
    }

    persistAppliances(updated);
    setRetestingAppliance(null);

    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("user-onboarded", user.id), "true");
        setIsReturningUser(true);
        const supabase = createBrowserSupabaseClient();
        
        // 1. Upsert clean verified columns into public.user_devices (including category, daily_hours, and modes)
        supabase
          .from("user_devices")
          .upsert(
            {
              user_id: user.id,
              appliance_id: newApp.id,
              name: newApp.name,
              category: newApp.category || getApplianceCategory(newApp.name),
              daily_hours: newApp.dailyHours ?? 4,
              modes: newApp.modes || [],
              signature_watts: newApp.signatureWatts,
              baseline_watts: newApp.baselineWatts,
              min_watts: newApp.minWatts || 0,
              max_watts: newApp.maxWatts || 0,
              monthly_cap: newApp.monthlyCap || 0,
              tolerance_pct: newApp.tolerancePct || 0.2,
              calibrated_at: newApp.calibratedAt || new Date().toISOString(),
              updated_at: new Date().toISOString()
            },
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
      } catch (_) {}
    }
  };

  const handlePairSuccess = async () => {
    setIsPaired(true);
    setIsReturningUser(true);
    success("Smart plug connected! Step 2 complete. Proceed to Step 3 to calibrate an appliance.", "Smart Plug Paired");
    // Direct focus to next step (Step 3: Calibrate)
    setHighlightStep(3);
    setActiveTab("dashboard");
    if (user) {
      try {
        localStorage.setItem(getUserStorageKey("user-onboarded", user.id), "true");
        const supabase = createBrowserSupabaseClient();
        const { data: leaseInfo } = await supabase.rpc("check_device_lease", { p_device_id: "smart-wire-01" });
        if (leaseInfo && typeof leaseInfo === "object") {
          const infoObj = leaseInfo as { initialEnergy?: number; accumulatedKwh?: number };
          if (typeof infoObj.initialEnergy === "number" && Number.isFinite(infoObj.initialEnergy)) {
            setUserInitialEnergy(infoObj.initialEnergy);
          }
          if (typeof infoObj.accumulatedKwh === "number" && Number.isFinite(infoObj.accumulatedKwh)) {
            setUserAccumulatedKwh(infoObj.accumulatedKwh);
          }
        }
      } catch (_) {}
    }
  };

  const handleUnpairDevice = useCallback(async () => {
    // 1. Optimistic UI update: instantly update unpair state
    setIsPaired(false);
    setUserInitialEnergy(0);
    info("Smart plug unlinked from your account.", "Device Unpaired");

    // 2. Fire single asynchronous backend unpair call and refresh accumulated kWh baseline
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        await fetch("/api/device/pair?deviceId=smart-wire-01", {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${session.access_token}`
          }
        });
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
  }, [info]);

  const handleDeleteMultipleAppliances = useCallback((ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const removedApps = appliances.filter((a) => ids.includes(a.id));
    if (removedApps.length === 0) return;
    const count = removedApps.length;
    const target = count === 1 ? removedApps[0] : null;
    const updated = appliances.filter((a) => !ids.includes(a.id));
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
          const supabase = createBrowserSupabaseClient();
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
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }
  }, [appliances, user, info, success]);

  const handleDeleteAppliance = useCallback((id: string) => {
    handleDeleteMultipleAppliances([id]);
  }, [handleDeleteMultipleAppliances]);

  const handleUpdateApplianceHours = useCallback((id: string, hours: number) => {
    const safeHours = Math.min(24, Math.max(0.1, parseFloat(hours.toFixed(1))));
    let updatedModesToPersist: any = undefined;

    const updated = appliances.map((a) => {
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

    persistAppliances(updated);

    if (user) {
      try {
        const supabase = createBrowserSupabaseClient();
        const updatePayload: Record<string, any> = {
          daily_hours: safeHours,
          updated_at: new Date().toISOString()
        };
        if (updatedModesToPersist) {
          updatePayload.modes = updatedModesToPersist;
        }

        supabase
          .from("user_devices")
          .update(updatePayload)
          .eq("user_id", user.id)
          .eq("appliance_id", id)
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
      } catch (_) {}
    }
  }, [appliances, user, persistAppliances]);

  const handleEditAppliance = useCallback((updatedAppliance: ApplianceRecord) => {
    const cleanHours = Math.min(24, Math.max(0.1, Number(updatedAppliance.dailyHours) || 4));
    const cleanCategory = updatedAppliance.category || getApplianceCategory(updatedAppliance.name);

    const updated = appliances.map((a) => {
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
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }
    success(`Updated "${updatedAppliance.name}" profile (${cleanHours} hrs/day · ${updatedAppliance.signatureWatts.toFixed(1)}W).`, "Appliance Saved");
  }, [appliances, user, persistAppliances, success]);

  const handleExpandApplianceRange = useCallback((applianceId: string, observedMinW: number, observedMaxW: number) => {
    const target = appliances.find((a) => a.id === applianceId);
    if (!target) return;

    const existingMin = target.minWatts > 0 ? target.minWatts : target.signatureWatts;
    const existingMax = target.maxWatts > 0 ? target.maxWatts : target.signatureWatts;
    const nextMin = parseFloat(Math.max(1.5, Math.min(existingMin, observedMinW)).toFixed(1));
    const nextMax = parseFloat(Math.max(existingMax, observedMaxW).toFixed(1));

    const updated = appliances.map((a) =>
      a.id === applianceId ? { ...a, minWatts: nextMin, maxWatts: nextMax } : a
    );
    persistAppliances(updated);

    if (user) {
      try {
        const supabase = createBrowserSupabaseClient();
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
      } catch (_) {}
    }

    success(`Widened "${target.name}" range to ${nextMin}–${nextMax} W for future Auto Detect matching.`, "Profile Range Updated");
  }, [appliances, user, persistAppliances, success]);

  const handleClearHighlightStep = useCallback(() => setHighlightStep(null), []);
  const handleClearFocusTarget = useCallback(() => setFocusTarget(null), []);
  const handleOpenPairModal = useCallback(() => setIsPairOpen(true), []);
  const handleOpenAccountModal = useCallback(() => setIsAccountOpen(true), []);

  // Freeze inactive tab live telemetry props so hidden views never waste 1Hz React cycles
  const heldDashboardReadingRef = useRef(liveReading);
  const heldLastPacketAtRef = useRef(lastPacketAt);
  if (activeTab === "dashboard") {
    heldDashboardReadingRef.current = liveReading;
    heldLastPacketAtRef.current = lastPacketAt;
  }
  const dashboardReading = isPaired ? heldDashboardReadingRef.current : null;
  const dashboardLastPacketAt = activeTab === "dashboard" ? lastPacketAt : heldLastPacketAtRef.current;
  const analysisAvgPower = activeTab === "analysis" && isPaired ? Math.round((liveReading?.power ?? 0) * 10) / 10 : 0;
  const appliancesRawPower = activeTab === "appliances" && isPaired ? Math.round((liveReading?.power ?? 0) * 10) / 10 : 0;

  return (
    <div className={`min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col ${!user ? "auth-page-root" : ""}`}>
      <a href="#main-content" className="skip-link print-hide">
        Skip to main content
      </a>

      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        isLive={hardwareIsLive}
        isPaired={isPaired}
        user={user}
        rate={rate}
        isRateConfirmed={isRateConfirmed}
        onRateChange={handleRateChange}
        onOpenPairModal={handleOpenPairModal}
        onOpenAccountModal={handleOpenAccountModal}
      />

      <main id="main-content" className={`flex-1 ${!user ? "auth-main-container" : "pb-24 md:pb-8"}`}>
        {authLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-28 text-center">
            <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin mb-4" />
            <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
              Connecting to WattWatch...
            </span>
          </div>
        ) : !user ? (
          <div className="auth-page-wrapper">
            <div className="auth-scenic-stage">
              <AuthView
                onAuthSuccess={(authedUser) => {
                  setUser(authedUser);
                  success(`Signed in as ${authedUser.email}. Cloud profile synced!`, "Welcome to WattWatch");
                  try {
                    const onboardedFlag = localStorage.getItem(`wattwatch-user-onboarded-${authedUser.id}`);
                    if (onboardedFlag === "true") {
                      setIsReturningUser(true);
                    }
                  } catch (_) {}
                }}
                isLive={hardwareIsLive}
              />
            </div>
          </div>
        ) : (
          <>
            <div
              className={activeTab === "dashboard" ? "tab-panel-fade" : "hidden"}
              aria-hidden={activeTab !== "dashboard"}
            >
              <DashboardView
                reading={dashboardReading}
                isLive={hardwareIsLive}
                presenceState={presenceState}
                lastPacketAt={dashboardLastPacketAt}
                rate={rate}
                isRateConfirmed={isRateConfirmed}
                onRateChange={handleRateChange}
                monthlyBudget={monthlyBudget}
                onBudgetChange={handleBudgetChange}
                baselineWatts={baselineWatts}
                isBaselineMeasured={isBaselineMeasured}
                isPaired={isPaired}
                isPairedByOtherUser={isPairedByOtherUser}
                appliancesCount={appliances.length}
                appliances={appliances}
                activeSessions={activeSessions}
                recentSessions={recentSessions}
                onClearSessionHistory={clearSessionHistory}
                disambiguatedId={disambiguatedId}
                onDisambiguate={setDisambiguatedId}
                manualLockedId={manualLockedId}
                onManualLockChange={setManualLockedId}
                onExpandApplianceRange={handleExpandApplianceRange}
                isReturningUser={isReturningUser}
                userInitialEnergy={userInitialEnergy}
                userAccumulatedKwh={userAccumulatedKwh}
                onOpenPairModal={handleOpenPair}
                onOpenCalibration={handleOpenCalibration}
                onNavigateTab={handleNavigateTab}
                highlightStep={highlightStep}
                onClearHighlightStep={handleClearHighlightStep}
                plugLabel={plugLabel}
              />
            </div>

            {visitedTabs.analysis && (
              <div
                className={activeTab === "analysis" ? "tab-panel-fade" : "hidden"}
                aria-hidden={activeTab !== "analysis"}
              >
                <AnalysisView
                  rate={rate}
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
                  isLive={activeTab === "analysis" && hardwareIsLive && isPaired}
                  activeSessions={activeSessions}
                  recentSessions={recentSessions}
                />
              </div>
            )}

            {visitedTabs.appliances && (
              <div
                className={activeTab === "appliances" ? "tab-panel-fade" : "hidden"}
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
                  onMeasureBaseline={handleMeasureBaseline}
                  onDeleteAppliance={handleDeleteAppliance}
                  onDeleteMultipleAppliances={handleDeleteMultipleAppliances}
                  onUpdateApplianceHours={handleUpdateApplianceHours}
                  onRetestAppliance={handleRetestAppliance}
                  onEditAppliance={handleEditAppliance}
                  focusTarget={activeTab === "appliances" ? focusTarget : null}
                  onClearFocusTarget={handleClearFocusTarget}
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
          rawPower={liveReading?.power ?? 0}
          plugLabel={plugLabel}
          onPlugLabelChange={handlePlugLabelChange}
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
          alertPrefs={alertPrefs}
          onAlertPrefsChange={handleAlertPrefsChange}
          onAuthChange={(newUser) => {
            const wasAuthed = !!user;
            setUser(newUser);
            if (!newUser) {
              setIsPaired(false);
              if (wasAuthed) {
                info("Signed out of your WattWatch account. Hardware lease unlinked.", "Signed Out");
              }
            } else {
              success(`Signed in as ${newUser.email}. Private cloud profile synced.`, "Welcome Back");
            }
          }}
        />
      )}

      {isUpdatePasswordOpen && (
        <UpdatePasswordModal
          isOpen={isUpdatePasswordOpen}
          onClose={() => setIsUpdatePasswordOpen(false)}
          onSuccess={() => {
            success("Your password has been updated successfully!", "Password Changed");
          }}
        />
      )}

      {isCalibrationOpen && (
        <CalibrationModal
          isOpen={isCalibrationOpen}
          onClose={handleCloseCalibration}
          baselineWatts={baselineWatts}
          livePower={liveReading?.power ?? 0}
          isLive={hardwareIsLive}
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
    </div>
  );
}

export default function WattWatchDashboardPage() {
  return (
    <ToastProvider>
      <WattWatchDashboardContent />
    </ToastProvider>
  );
}
