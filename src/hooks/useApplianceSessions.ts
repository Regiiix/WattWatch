"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { ApplianceSessionTracker, isMicroBlipSession } from "@/lib/sessionTracker";
import type { PresenceState } from "@/hooks/useDeviceTelemetry";
import type { NilmMatchResult } from "@/lib/nilmEngine";
import type { UsageSession, UserSessionRow } from "@/types";

interface UseApplianceSessionsOptions {
  userId?: string | null;
  deviceId: string;
  isPaired: boolean;
  isLive: boolean;
  presenceState: PresenceState;
  readingTimestamp?: number | null;
  nilmResult: NilmMatchResult | null;
  rate: number;
}

const PERSIST_THROTTLE_MS = 10_000;

function getSessionStorageKey(userId: string): string {
  return `wattwatch-sessions-${userId}`;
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
    startedAt: row.started_at,
    lastSeenAt: row.last_seen_at,
    endedAt: row.ended_at
  };
}

export function useApplianceSessions({
  userId,
  deviceId,
  isPaired,
  isLive,
  presenceState,
  readingTimestamp,
  nilmResult,
  rate
}: UseApplianceSessionsOptions) {
  const [activeSessions, setActiveSessions] = useState<UsageSession[]>([]);
  const [recentSessions, setRecentSessions] = useState<UsageSession[]>([]);
  const trackerRef = useRef<ApplianceSessionTracker>(new ApplianceSessionTracker());
  const lastCloudSyncRef = useRef<Map<string, { ts: number; status: UsageSession["status"] }>>(new Map());
  const supportsExtendedColsRef = useRef<boolean>(true);

  const persistSnapshotToLocal = useCallback(
    (uid: string, active: UsageSession[], completed: UsageSession[]) => {
      try {
        localStorage.setItem(
          getSessionStorageKey(uid),
          JSON.stringify({ active, completed: completed.slice(0, 15) })
        );
      } catch (_) {}
    },
    []
  );

  const upsertSessionsToCloud = useCallback(
    async (uid: string, sessionsToSync: UsageSession[], forceImmediate = false) => {
      if (!uid || sessionsToSync.length === 0) return;

      const now = Date.now();
      const due = sessionsToSync.filter((s) => {
        const prev = lastCloudSyncRef.current.get(s.sessionId);
        if (forceImmediate || !prev || prev.status !== s.status || s.status === "completed") {
          return true;
        }
        return now - prev.ts >= PERSIST_THROTTLE_MS;
      });

      if (due.length === 0) return;

      const meaningfulUpserts = due.filter((s) => !isMicroBlipSession(s));
      const microBlipsToPrune = due.filter(
        (s) => isMicroBlipSession(s) && lastCloudSyncRef.current.has(s.sessionId)
      );

      for (const s of due) {
        lastCloudSyncRef.current.set(s.sessionId, { ts: now, status: s.status });
      }

      try {
        const supabase = createBrowserSupabaseClient();
        const nowIso = new Date(now).toISOString();

        if (microBlipsToPrune.length > 0) {
          const blipIds = microBlipsToPrune.map((s) => s.sessionId);
          await supabase
            .from("user_sessions")
            .delete()
            .eq("user_id", uid)
            .in("session_id", blipIds);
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
          // If pre-migration DB lacks extended columns, gracefully downgrade
          const errText = `${error.message ?? ""} ${error.code ?? ""}`.toLowerCase();
          if (errText.includes("column") || errText.includes("42703") || errText.includes("schema cache")) {
            supportsExtendedColsRef.current = false;
          } else {
            return;
          }
        }

        // Fallback minimal schema write (maps grace_hold -> active cleanly)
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

  // Hydrate cached & cloud sessions when user logs in
  useEffect(() => {
    if (!userId) {
      trackerRef.current = new ApplianceSessionTracker();
      setActiveSessions([]);
      setRecentSessions([]);
      return;
    }

    let cancelled = false;

    try {
      const raw = localStorage.getItem(getSessionStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as { active?: UsageSession[]; completed?: UsageSession[] };
        const hydrated = [...(parsed.active ?? []), ...(parsed.completed ?? [])];
        if (hydrated.length > 0) {
          trackerRef.current = new ApplianceSessionTracker(hydrated);
          const snap = trackerRef.current.getSnapshot();
          setActiveSessions(snap.activeSessions);
          setRecentSessions(snap.completedSessions);
        }
      }
    } catch (_) {}

    (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const { data, error } = await supabase
          .from("user_sessions")
          .select("*")
          .eq("user_id", userId)
          .order("started_at", { ascending: false })
          .limit(100);

        if (cancelled || error || !data) return;

        const mapped = (data as UserSessionRow[]).map(mapRowToUsageSession);
        trackerRef.current = new ApplianceSessionTracker(mapped);
        const snap = trackerRef.current.getSnapshot();
        setActiveSessions(snap.activeSessions);
        setRecentSessions(snap.completedSessions);
        persistSnapshotToLocal(userId, snap.activeSessions, snap.completedSessions);
      } catch (_) {}
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, persistSnapshotToLocal]);

  // Step state machine on every incoming reading / presence change
  useEffect(() => {
    if (!userId || !isPaired) return;

    const nowMs = Date.now();
    const isOfflineDrop = presenceState === "OFFLINE" || !isLive;

    const update = trackerRef.current.step({
      nowMs,
      deviceId,
      isLive,
      isOfflineDrop,
      nilmResult,
      rate
    });

    setActiveSessions(update.activeSessions);
    setRecentSessions(update.completedSessions);
    persistSnapshotToLocal(userId, update.activeSessions, update.completedSessions);

    if (update.changedSessions.length > 0) {
      void upsertSessionsToCloud(userId, update.changedSessions);
    }
  }, [
    userId,
    deviceId,
    isPaired,
    isLive,
    presenceState,
    readingTimestamp,
    nilmResult,
    rate,
    persistSnapshotToLocal,
    upsertSessionsToCloud
  ]);

  // Watchdog interval (5s) so GRACE_HOLD sessions expire at 120s even when no telemetry packets arrive
  useEffect(() => {
    if (!userId || !isPaired) return;

    const timer = setInterval(() => {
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
        setActiveSessions(update.activeSessions);
        setRecentSessions(update.completedSessions);
        persistSnapshotToLocal(userId, update.activeSessions, update.completedSessions);
        void upsertSessionsToCloud(userId, update.changedSessions, true);
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [userId, deviceId, isPaired, rate, persistSnapshotToLocal, upsertSessionsToCloud]);

  const clearSessionHistory = useCallback(async () => {
    const snap = trackerRef.current.clearCompletedHistory();
    setRecentSessions(snap.completedSessions);
    if (!userId) return;
    persistSnapshotToLocal(userId, snap.activeSessions, []);
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase
        .from("user_sessions")
        .delete()
        .eq("user_id", userId)
        .eq("status", "completed");
    } catch (_) {}
  }, [userId, persistSnapshotToLocal]);

  return {
    activeSessions,
    recentSessions,
    clearSessionHistory
  };
}
