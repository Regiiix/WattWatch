"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";
import { ApplianceSessionTracker, isMicroBlipSession } from "@/lib/sessionTracker";
import {
  reconcileTelemetrySamplesIntoSessions,
  type TelemetrySampleInput
} from "@/lib/sessionReconciler";
import type { PresenceState } from "@/hooks/useDeviceTelemetry";
import type { NilmMatchResult } from "@/lib/nilmEngine";
import type { ApplianceRecord, UsageSession, UserSessionRow } from "@/types";

interface UseApplianceSessionsOptions {
  userId?: string | null;
  deviceId: string;
  isPaired: boolean;
  isLive: boolean;
  presenceState: PresenceState;
  readingTimestamp?: number | null;
  currentVoltage?: number;
  nilmResult: NilmMatchResult | null;
  rate: number;
  appliances?: ApplianceRecord[];
  baselineWatts?: number;
  isBaselineMeasured?: boolean;
  manualLockedId?: string | null;
  manualLockStartedAtMs?: number | null;
}

const PERSIST_THROTTLE_MS = 10_000;
const LOCAL_PERSIST_THROTTLE_MS = 5_000;
const RECONCILE_MIN_AWAY_MS = 8_000;
const SAMPLES_PAGE_SIZE = 1000;
const MAX_SAMPLE_PAGES = 6;
const USER_SESSIONS_SELECT_COLUMNS =
  "user_id, session_id, device_id, appliance_id, appliance_name, category, status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method, usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at";

const yieldToMain = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

function getSessionStorageKey(userId: string): string {
  return `wattwatch-sessions-${userId}`;
}

function getClearedAtStorageKey(userId: string): string {
  return `wattwatch-sessions-cleared-${userId}`;
}

function isServerManagedLockSession(s: Pick<UsageSession, "sessionId" | "disaggregationMethod">): boolean {
  return s.disaggregationMethod === "manual_lock" || s.sessionId.startsWith("mlock_");
}

function mapRowToUsageSession(row: UserSessionRow): UsageSession {
  return {
    sessionId: row.session_id,
    deviceId: row.device_id,
    applianceId: row.appliance_id,
    applianceName: row.appliance_name,
    category: row.category,
    status: row.status,
    usageKwh: Number(row.usage_kwh) || 0,
    cost: Number(row.cost) || 0,
    avgWatts: row.avg_w !== undefined ? Number(row.avg_w) : undefined,
    peakWatts: row.peak_w !== undefined ? Number(row.peak_w) : undefined,
    confidence: row.confidence !== undefined ? Number(row.confidence) : undefined,
    tariffRate: row.tariff_rate !== undefined ? Number(row.tariff_rate) : undefined,
    disaggregationMethod: row.disaggregation_method,
    targetDurationSec: row.target_duration_sec ?? null,
    completionReason: row.completion_reason ?? null,
    startedAt: row.started_at,
    lastSeenAt: row.last_seen_at,
    endedAt: row.ended_at
  };
}

function sortDescByStart(list: UsageSession[]): UsageSession[] {
  return [...list].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

function areSessionListsEqual(a: UsageSession[], b: UsageSession[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.sessionId !== y.sessionId ||
      x.status !== y.status ||
      x.usageKwh !== y.usageKwh ||
      x.cost !== y.cost ||
      x.lastSeenAt !== y.lastSeenAt ||
      x.endedAt !== y.endedAt ||
      x.avgWatts !== y.avgWatts ||
      x.peakWatts !== y.peakWatts ||
      x.applianceName !== y.applianceName ||
      x.disaggregationMethod !== y.disaggregationMethod ||
      x.tariffRate !== y.tariffRate ||
      x.targetDurationSec !== y.targetDurationSec ||
      x.completionReason !== y.completionReason
    ) {
      return false;
    }
  }
  return true;
}

function buildSnapshotShape(active: UsageSession[], completed: UsageSession[]): string {
  const activeKey = active.map((s) => `${s.sessionId}:${s.status}`).join(",");
  const completedKey = completed
    .slice(0, 20)
    .map((s) => s.sessionId)
    .join(",");
  return `${activeKey}|${completedKey}`;
}

export function useApplianceSessions({
  userId,
  deviceId,
  isPaired,
  isLive,
  presenceState,
  readingTimestamp,
  currentVoltage = 0,
  nilmResult,
  rate,
  appliances = [],
  baselineWatts = 0,
  isBaselineMeasured = false,
  manualLockedId = null,
  manualLockStartedAtMs = null
}: UseApplianceSessionsOptions) {
  const [activeSessions, setActiveSessions] = useState<UsageSession[]>([]);
  const [recentSessions, setRecentSessions] = useState<UsageSession[]>([]);

  const trackerRef = useRef<ApplianceSessionTracker>(new ApplianceSessionTracker());
  const serverManualMapRef = useRef<Map<string, UsageSession>>(new Map());
  const lastCloudSyncRef = useRef<Map<string, { ts: number; status: UsageSession["status"] }>>(new Map());
  const supportsExtendedColsRef = useRef<boolean>(true);
  const isReconcilingRef = useRef<boolean>(false);
  const lastHiddenAtRef = useRef<number>(0);
  const lastReconcileAtRef = useRef<number>(0);
  const lastRealtimeSessionPushRef = useRef<number>(0);
  const lastLocalPersistAtRef = useRef<number>(0);
  const lastLocalPersistShapeRef = useRef<string>("");

  // Latest metadata refs so async callbacks/Realtime never read stale props
  const latestContextRef = useRef({
    appliances,
    baselineWatts,
    isBaselineMeasured,
    rate,
    isPaired,
    isLive,
    currentVoltage,
    manualLockedId,
    manualLockStartedAtMs
  });
  latestContextRef.current = {
    appliances,
    baselineWatts,
    isBaselineMeasured,
    rate,
    isPaired,
    isLive,
    currentVoltage,
    manualLockedId,
    manualLockStartedAtMs
  };

  const persistSnapshotToLocal = useCallback(
    (uid: string, active: UsageSession[], completed: UsageSession[], force = false) => {
      const now = Date.now();
      const shape = buildSnapshotShape(active, completed);
      if (
        !force &&
        shape === lastLocalPersistShapeRef.current &&
        now - lastLocalPersistAtRef.current < LOCAL_PERSIST_THROTTLE_MS
      ) {
        return;
      }
      lastLocalPersistAtRef.current = now;
      lastLocalPersistShapeRef.current = shape;
      try {
        localStorage.setItem(
          getSessionStorageKey(uid),
          JSON.stringify({ active, completed: completed.slice(0, 20) })
        );
      } catch (_) {}
    },
    []
  );

  const publishCombinedState = useCallback(
    (uid?: string | null, forceLocalPersist = false) => {
      const autoSnap = trackerRef.current.getSnapshot();
      const manualAll = Array.from(serverManualMapRef.current.values());
      const manualActive = manualAll.filter((s) => s.status !== "completed");
      const manualCompleted = manualAll.filter((s) => s.status === "completed" && !isMicroBlipSession(s));

      // Deduplicate by sessionId in favor of server-managed manual entries
      const manualIdSet = new Set(manualAll.map((s) => s.sessionId));
      const mergedActive = sortDescByStart([
        ...manualActive,
        ...autoSnap.activeSessions.filter((s) => !manualIdSet.has(s.sessionId))
      ]);
      const mergedCompleted = sortDescByStart([
        ...manualCompleted,
        ...autoSnap.completedSessions.filter((s) => !manualIdSet.has(s.sessionId) && !isMicroBlipSession(s))
      ]).slice(0, 60);

      setActiveSessions((prev) => (areSessionListsEqual(prev, mergedActive) ? prev : mergedActive));
      setRecentSessions((prev) => (areSessionListsEqual(prev, mergedCompleted) ? prev : mergedCompleted));
      if (uid) {
        persistSnapshotToLocal(uid, mergedActive, mergedCompleted, forceLocalPersist);
      }
      return { activeSessions: mergedActive, completedSessions: mergedCompleted };
    },
    [persistSnapshotToLocal]
  );

  const upsertAutoSessionsToCloud = useCallback(
    async (uid: string, sessionsToSync: UsageSession[], forceImmediate = false, extraPruneIds: string[] = []) => {
      if (!uid) return;
      const autoOnly = sessionsToSync.filter((s) => !isServerManagedLockSession(s));
      const now = Date.now();
      const due = autoOnly.filter((s) => {
        const prev = lastCloudSyncRef.current.get(s.sessionId);
        if (forceImmediate || !prev || prev.status !== s.status || s.status === "completed") {
          return true;
        }
        return now - prev.ts >= PERSIST_THROTTLE_MS;
      });

      const meaningfulUpserts = due.filter((s) => !isMicroBlipSession(s));
      const microBlipsToPrune = due.filter(
        (s) => isMicroBlipSession(s) && lastCloudSyncRef.current.has(s.sessionId)
      );
      const allDeleteIds = Array.from(
        new Set([...microBlipsToPrune.map((s) => s.sessionId), ...extraPruneIds])
      );

      if (meaningfulUpserts.length === 0 && allDeleteIds.length === 0) return;

      for (const s of due) {
        lastCloudSyncRef.current.set(s.sessionId, { ts: now, status: s.status });
      }

      try {
        const supabase = await getBrowserSupabaseClientAsync();
        const nowIso = new Date(now).toISOString();

        if (allDeleteIds.length > 0) {
          await supabase
            .from("user_sessions")
            .delete()
            .eq("user_id", uid)
            .in("session_id", allDeleteIds);
        }

        if (meaningfulUpserts.length === 0) return;

        if (supportsExtendedColsRef.current) {
          const fullRows = meaningfulUpserts.map((s) => ({
            user_id: uid,
            session_id: s.sessionId,
            device_id: s.deviceId || deviceId || null,
            appliance_id: s.applianceId ?? null,
            appliance_name: s.applianceName ?? null,
            category: s.category || "Other",
            status: s.status || "active",
            usage_kwh: Number.isFinite(s.usageKwh) ? Math.max(0, s.usageKwh) : 0,
            cost: Number.isFinite(s.cost) ? Math.max(0, s.cost) : 0,
            avg_w: typeof s.avgWatts === "number" && Number.isFinite(s.avgWatts) ? s.avgWatts : 0,
            peak_w: typeof s.peakWatts === "number" && Number.isFinite(s.peakWatts) ? s.peakWatts : 0,
            confidence: typeof s.confidence === "number" && Number.isFinite(s.confidence) ? s.confidence : 0,
            tariff_rate: typeof s.tariffRate === "number" && Number.isFinite(s.tariffRate) ? s.tariffRate : (Number.isFinite(rate) ? rate : 14.83),
            disaggregation_method: s.disaggregationMethod || "nilm",
            started_at: s.startedAt || nowIso,
            last_seen_at: s.lastSeenAt || nowIso,
            ended_at: s.endedAt ?? null,
            updated_at: nowIso
          }));

          const { error } = await supabase
            .from("user_sessions")
            .upsert(fullRows, { onConflict: "user_id,session_id" });

          if (!error) return;
          const errText = `${error.message ?? ""} ${error.code ?? ""}`.toLowerCase();
          if (errText.includes("column") || errText.includes("42703") || errText.includes("schema cache")) {
            supportsExtendedColsRef.current = false;
          } else {
            return;
          }
        }

        const baseRows = meaningfulUpserts.map((s) => ({
          user_id: uid,
          session_id: s.sessionId,
          appliance_id: s.applianceId ?? null,
          appliance_name: s.applianceName ?? null,
          status: s.status === "grace_hold" ? "active" : s.status || "active",
          usage_kwh: Number.isFinite(s.usageKwh) ? Math.max(0, s.usageKwh) : 0,
          cost: Number.isFinite(s.cost) ? Math.max(0, s.cost) : 0,
          started_at: s.startedAt || nowIso,
          ended_at: s.endedAt ?? null,
          updated_at: nowIso
        }));
        await supabase.from("user_sessions").upsert(baseRows, { onConflict: "user_id,session_id" });
      } catch (_) {}
    },
    [deviceId, rate]
  );

  const hydrateAndReconcileFromCloud = useCallback(
    async (uid: string, skipTelemetryCatchup = false) => {
      if (!uid || isReconcilingRef.current) return;
      isReconcilingRef.current = true;
      lastReconcileAtRef.current = Date.now();

      try {
        const supabase = await getBrowserSupabaseClientAsync();
        let { data, error } = await supabase
          .from("user_sessions")
          .select(USER_SESSIONS_SELECT_COLUMNS)
          .eq("user_id", uid)
          .order("started_at", { ascending: false })
          .limit(120);

        if (
          error &&
          (error.code === "42703" ||
            error.code === "PGRST204" ||
            (typeof error.message === "string" && error.message.toLowerCase().includes("column")))
        ) {
          const fallbackRes = await supabase
            .from("user_sessions")
            .select("*")
            .eq("user_id", uid)
            .order("started_at", { ascending: false })
            .limit(120);
          data = fallbackRes.data;
          error = fallbackRes.error;
        }

        if (error || !data) return;

        const mapped = (data as UserSessionRow[]).map(mapRowToUsageSession);
        const manualRows = mapped.filter(isServerManagedLockSession);
        const autoRows = mapped.filter((s) => !isServerManagedLockSession(s));

        const nextManualMap = new Map<string, UsageSession>();
        for (const ms of manualRows) {
          nextManualMap.set(ms.sessionId, ms);
        }
        serverManualMapRef.current = nextManualMap;

        const ctx = latestContextRef.current;

        // Reconstruct any missed Auto Detect intervals (app switch / closed browser / Wi-Fi drop)
        if (!skipTelemetryCatchup && ctx.isPaired && ctx.appliances.length > 0) {
          let clearedAtMs = 0;
          try {
            const rawCleared = localStorage.getItem(getClearedAtStorageKey(uid));
            if (rawCleared) clearedAtMs = Math.max(0, Number(rawCleared) || 0);
          } catch (_) {}

          const nowMs = Date.now();
          const defaultLookbackMs = nowMs - 12 * 3_600_000;
          let autoHighWaterMs = clearedAtMs;

          for (const s of autoRows) {
            const ts = Date.parse(s.endedAt || s.lastSeenAt || s.startedAt);
            if (Number.isFinite(ts) && ts > autoHighWaterMs) {
              autoHighWaterMs = ts;
            }
          }

          const queryStartMs = Math.max(
            clearedAtMs,
            autoHighWaterMs > 0 ? autoHighWaterMs - 60_000 : defaultLookbackMs
          );
          const queryStartIso = new Date(queryStartMs).toISOString();

          const allSamples: TelemetrySampleInput[] = [];
          for (let page = 0; page < MAX_SAMPLE_PAGES; page++) {
            if (page > 0) await yieldToMain();
            const from = page * SAMPLES_PAGE_SIZE;
            const to = from + SAMPLES_PAGE_SIZE - 1;
            const { data: samplePage, error: sampleErr } = await supabase
              .from("device_telemetry_samples")
              .select("recorded_at, voltage_v, current_a, power_w, energy_kwh, frequency_hz, pf")
              .eq("device_id", deviceId)
              .gte("recorded_at", queryStartIso)
              .order("recorded_at", { ascending: true })
              .range(from, to);

            if (sampleErr || !samplePage || samplePage.length === 0) break;
            allSamples.push(...(samplePage as TelemetrySampleInput[]));
            if (samplePage.length < SAMPLES_PAGE_SIZE) break;
          }

          if (allSamples.length > 0 || autoRows.some((s) => s.status !== "completed")) {
            if (allSamples.length > 0) await yieldToMain();
            const reconciled = reconcileTelemetrySamplesIntoSessions({
              existingSessions: [...manualRows, ...autoRows],
              samples: allSamples,
              appliances: ctx.appliances,
              baselineWatts: ctx.baselineWatts,
              isBaselineMeasured: ctx.isBaselineMeasured,
              rate: ctx.rate,
              deviceId,
              nowMs,
              minStartMs: clearedAtMs,
              manualLockedId: ctx.manualLockedId,
              manualLockStartedAtMs: ctx.manualLockStartedAtMs,
              isDeviceCurrentlyOnline: ctx.isLive,
              currentLiveVoltage: ctx.currentVoltage
            });

            const autoReconciledAll = [
              ...reconciled.activeSessions.filter((s) => !isServerManagedLockSession(s)),
              ...reconciled.completedSessions.filter((s) => !isServerManagedLockSession(s))
            ];
            trackerRef.current = new ApplianceSessionTracker(autoReconciledAll);
            publishCombinedState(uid, true);

            if (reconciled.changedSessions.length > 0 || reconciled.prunedSessionIds.length > 0) {
              void upsertAutoSessionsToCloud(
                uid,
                reconciled.changedSessions,
                true,
                reconciled.prunedSessionIds
              );
            }
            return;
          }
        }

        const hydratedTracker = new ApplianceSessionTracker(autoRows);
        const staleUpdate = hydratedTracker.finalizeStaleEntries(Date.now(), !ctx.isPaired);
        trackerRef.current = hydratedTracker;
        publishCombinedState(uid, true);
        if (staleUpdate.changedSessions.length > 0) {
          void upsertAutoSessionsToCloud(uid, staleUpdate.changedSessions, true);
        }
      } catch (_) {
      } finally {
        isReconcilingRef.current = false;
      }
    },
    [deviceId, publishCombinedState, upsertAutoSessionsToCloud]
  );

  // Hydrate cached & cloud sessions when user logs in
  useEffect(() => {
    if (!userId) {
      trackerRef.current = new ApplianceSessionTracker();
      serverManualMapRef.current = new Map();
      setActiveSessions([]);
      setRecentSessions([]);
      return;
    }

    try {
      const raw = localStorage.getItem(getSessionStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as { active?: UsageSession[]; completed?: UsageSession[] };
        const hydrated = [...(parsed.active ?? []), ...(parsed.completed ?? [])];
        if (hydrated.length > 0) {
          const manualRows = hydrated.filter(isServerManagedLockSession);
          const autoRows = hydrated.filter((s) => !isServerManagedLockSession(s));
          const map = new Map<string, UsageSession>();
          for (const m of manualRows) map.set(m.sessionId, m);
          serverManualMapRef.current = map;
          const localTracker = new ApplianceSessionTracker(autoRows);
          localTracker.finalizeStaleEntries(Date.now(), !isPaired);
          trackerRef.current = localTracker;
          publishCombinedState(null);
        }
      }
    } catch (_) {}

    void hydrateAndReconcileFromCloud(userId);
  }, [userId, publishCombinedState, hydrateAndReconcileFromCloud]);

  // Trigger catch-up once appliances & pairing finish hydrating after initial login mount
  const didPairedCatchupRef = useRef<boolean>(false);
  useEffect(() => {
    if (!userId || !isPaired || appliances.length === 0) {
      didPairedCatchupRef.current = false;
      return;
    }
    if (didPairedCatchupRef.current) return;
    didPairedCatchupRef.current = true;
    void hydrateAndReconcileFromCloud(userId);
  }, [userId, isPaired, appliances.length, hydrateAndReconcileFromCloud]);

  // Realtime subscription to `public.user_sessions` so server-tracked Manual Lock sessions update live
  useEffect(() => {
    if (!userId) return;
    type BrowserSupabaseClient = Awaited<ReturnType<typeof getBrowserSupabaseClientAsync>>;
    let isCancelled = false;
    let supabaseClient: BrowserSupabaseClient | null = null;
    let channel: ReturnType<BrowserSupabaseClient["channel"]> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;

    const subscribeSessionsChannel = () => {
      if (isCancelled || !supabaseClient) return;
      if (channel) {
        supabaseClient.removeChannel(channel);
      }

      channel = supabaseClient
        .channel(`user-sessions-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "user_sessions",
            filter: `user_id=eq.${userId}`
          },
          (payload) => {
            lastRealtimeSessionPushRef.current = Date.now();
            if (payload.eventType === "DELETE") {
              const oldRow = payload.old as Partial<UserSessionRow>;
              if (oldRow?.session_id && serverManualMapRef.current.has(oldRow.session_id)) {
                serverManualMapRef.current.delete(oldRow.session_id);
                publishCombinedState(userId, true);
              }
              return;
            }
            const nextRow = payload.new as UserSessionRow | undefined;
            if (!nextRow?.session_id) return;
            const mapped = mapRowToUsageSession(nextRow);
            if (isServerManagedLockSession(mapped)) {
              serverManualMapRef.current.set(mapped.sessionId, mapped);
              publishCombinedState(userId, true);
            }
          }
        )
        .subscribe((status) => {
          if (isCancelled) return;
          if (status === "SUBSCRIBED") {
            if (reconnectAttempt > 0) {
              void hydrateAndReconcileFromCloud(userId, true);
            }
            reconnectAttempt = 0;
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            const delayMs = Math.min(30_000, 2000 * Math.pow(2, reconnectAttempt));
            reconnectAttempt += 1;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              if (!isCancelled) subscribeSessionsChannel();
            }, delayMs);
          }
        });
    };

    void getBrowserSupabaseClientAsync().then((supabase) => {
      if (isCancelled) return;
      supabaseClient = supabase;
      subscribeSessionsChannel();
    });

    return () => {
      isCancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (channel && supabaseClient) {
        supabaseClient.removeChannel(channel);
      }
    };
  }, [userId, publishCombinedState, hydrateAndReconcileFromCloud]);

  // Poll `user_sessions` lightly ONLY as a Realtime fallback when actively in Manual Lock & online
  useEffect(() => {
    if (!userId || !isPaired || !manualLockedId) return;
    const timer = setInterval(() => {
      if (Date.now() - lastRealtimeSessionPushRef.current >= 8000) {
        void hydrateAndReconcileFromCloud(userId, true);
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [userId, isPaired, manualLockedId, hydrateAndReconcileFromCloud]);

  // Background-to-Foreground Wakeup Catch-Up (switching back from TikTok, Facebook, games, or minimizing)
  useEffect(() => {
    if (!userId || !isPaired) return;

    const handleVisibility = () => {
      if (typeof document === "undefined") return;
      if (document.visibilityState === "hidden") {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        const now = Date.now();
        const awayMs = lastHiddenAtRef.current > 0 ? now - lastHiddenAtRef.current : 0;
        if (awayMs >= RECONCILE_MIN_AWAY_MS && now - lastReconcileAtRef.current >= RECONCILE_MIN_AWAY_MS) {
          void hydrateAndReconcileFromCloud(userId);
        }
      }
    };

    const handleFocus = () => {
      const now = Date.now();
      const awayMs = lastHiddenAtRef.current > 0 ? now - lastHiddenAtRef.current : 0;
      if (awayMs >= RECONCILE_MIN_AWAY_MS && now - lastReconcileAtRef.current >= RECONCILE_MIN_AWAY_MS) {
        void hydrateAndReconcileFromCloud(userId);
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void hydrateAndReconcileFromCloud(userId);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [userId, isPaired, hydrateAndReconcileFromCloud]);

  // Close open Auto Detect sessions immediately when the user unpairs the smart plug
  const prevIsPairedForCloseRef = useRef<boolean>(isPaired);
  useEffect(() => {
    const wasPaired = prevIsPairedForCloseRef.current;
    prevIsPairedForCloseRef.current = isPaired;
    if (wasPaired && !isPaired && userId) {
      const closedUpdate = trackerRef.current.finalizeStaleEntries(Date.now(), true);
      if (closedUpdate.changedSessions.length > 0) {
        publishCombinedState(userId, true);
        void upsertAutoSessionsToCloud(userId, closedUpdate.changedSessions, true);
      }
    }
  }, [isPaired, userId, publishCombinedState, upsertAutoSessionsToCloud]);

  // Step Auto Detect client tracker on incoming live readings (Manual Lock is tracked 24/7 by Postgres)
  useEffect(() => {
    if (!userId || !isPaired || isReconcilingRef.current) return;

    const nowMs = Date.now();
    const isOfflineDrop = presenceState === "OFFLINE" || !isLive;
    const effectiveAutoResult =
      manualLockedId || nilmResult?.method === "manual_lock" ? null : nilmResult;

    const update = trackerRef.current.step({
      nowMs,
      deviceId,
      isLive,
      isOfflineDrop,
      nilmResult: effectiveAutoResult,
      rate
    });

    if (update.changedSessions.length > 0) {
      publishCombinedState(userId, false);
      void upsertAutoSessionsToCloud(userId, update.changedSessions);
    }
  }, [
    userId,
    deviceId,
    isPaired,
    isLive,
    presenceState,
    readingTimestamp,
    nilmResult,
    manualLockedId,
    rate,
    publishCombinedState,
    upsertAutoSessionsToCloud
  ]);

  // Watchdog interval (5s) so Auto Detect GRACE_HOLD sessions expire at 120s when no packets arrive
  useEffect(() => {
    if (!userId || !isPaired) return;

    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (isReconcilingRef.current) return;
      const snapBefore = trackerRef.current.getSnapshot();
      const hasGrace = snapBefore.activeSessions.some((s) => s.status === "grace_hold");
      if (!hasGrace) return;

      const update = trackerRef.current.step({
        nowMs: Date.now(),
        deviceId,
        isLive: false,
        isOfflineDrop: true,
        nilmResult: null,
        rate
      });

      if (update.changedSessions.length > 0) {
        publishCombinedState(userId, true);
        void upsertAutoSessionsToCloud(userId, update.changedSessions, true);
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [userId, deviceId, isPaired, rate, publishCombinedState, upsertAutoSessionsToCloud]);

  const clearSessionHistory = useCallback(async () => {
    trackerRef.current.clearCompletedHistory();
    for (const [sid, s] of Array.from(serverManualMapRef.current.entries())) {
      if (s.status === "completed") {
        serverManualMapRef.current.delete(sid);
      }
    }
    publishCombinedState(userId, true);
    if (!userId) return;
    const clearedTs = Date.now();
    try {
      localStorage.setItem(getClearedAtStorageKey(userId), String(clearedTs));
    } catch (_) {}
    try {
      const supabase = await getBrowserSupabaseClientAsync();
      await Promise.allSettled([
        supabase
          .from("user_sessions")
          .delete()
          .eq("user_id", userId)
          .eq("status", "completed"),
        supabase
          .from("user_settings")
          .upsert(
            {
              user_id: userId,
              setting_key: "sessions_cleared_at",
              setting_value: clearedTs,
              updated_at: new Date().toISOString()
            },
            { onConflict: "user_id,setting_key" }
          )
      ]);
    } catch (_) {}
  }, [userId, publishCombinedState]);

  const refreshSessionsFromCloud = useCallback(
    (skipTelemetryCatchup = false) => {
      if (!userId) return;
      void hydrateAndReconcileFromCloud(userId, skipTelemetryCatchup);
    },
    [userId, hydrateAndReconcileFromCloud]
  );

  return {
    activeSessions,
    recentSessions,
    clearSessionHistory,
    refreshSessionsFromCloud
  };
}
