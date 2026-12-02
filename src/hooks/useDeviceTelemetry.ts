"use client";

import { useEffect, useState, useRef } from "react";
import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";
import {
  computeClientOwnerToken,
  resolvePresenceOwnership,
  type DevicePresenceRow
} from "@/lib/devicePresence";
import {
  shouldPollFallbackTelemetry,
  shouldRunResumeFetch
} from "@/lib/crossDeviceSync";
import type { TelemetryReading, DeviceRow } from "@/types";

export type PresenceState = "ONLINE" | "DELAYED" | "OFFLINE" | "UNKNOWN";

interface UseDeviceTelemetryOptions {
  deviceId?: string;
  userId?: string | null;
  initialReading?: TelemetryReading | null;
  enabled?: boolean;
}

// Timing constants — aligned with backend 45s window to tolerate real-world ESP32 TLS reconnects
const ONLINE_WINDOW_MS  = 18000; // <= 18 s since last packet => ONLINE
const DELAYED_WINDOW_MS = 35000; // 18–35 s since last packet => DELAYED
const OFFLINE_TIMEOUT_MS = 45000; // > 45 s sustained silence => OFFLINE

// How often the adaptive fallback poll runs (ms)
const FAST_POLL_INTERVAL_MS = 2000; // when Realtime is disconnected or device is silent
const SLOW_POLL_INTERVAL_MS = 12000; // start probing after 12 s of Realtime silence before offline triggers

export function useDeviceTelemetry({
  deviceId = "smart-wire-01",
  userId = null,
  initialReading = null,
  enabled = true
}: UseDeviceTelemetryOptions = {}) {
  const [reading, setReading] = useState<TelemetryReading | null>(initialReading);
  const [isLive, setIsLive] = useState(false);
  const [presenceState, setPresenceState] = useState<PresenceState>("UNKNOWN");
  const [lastPacketAt, setLastPacketAt] = useState<number>(0);
  const [isPairedByOtherUser, setIsPairedByOtherUser] = useState<boolean | null>(null);
  const [isOwnerPaired, setIsOwnerPaired] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lastHeartbeatRef = useRef<number>(0);
  const lastSeenServerUpdatedAtRef = useRef<string | null>(null);
  const clockOffsetMsRef = useRef<number>(0); // Date.now() - serverTimeMs
  const hasCalibratedOffsetRef = useRef<boolean>(false);
  const callerTokenRef = useRef<string | null>(null);
  const lastFullTelemetryAtRef = useRef<number>(0);
  const isOwnerPairedRef = useRef<boolean | null>(null);
  isOwnerPairedRef.current = isOwnerPaired;
  const readingRef = useRef<TelemetryReading | null>(initialReading);
  readingRef.current = reading;

  // Allow developer and test harness mock telemetry events regardless of network state
  useEffect(() => {
    const handleMockTelemetry = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      const now = Date.now();
      const liveFlag = detail.isLive !== false;
      lastHeartbeatRef.current = liveFlag ? now + 3600000 : 0;
      setLastPacketAt(now);
      setPresenceState(liveFlag ? "ONLINE" : "OFFLINE");
      setReading({
        voltage: Number(detail.voltage ?? 230.0),
        current: Number(detail.current ?? 0.31),
        power: Number(detail.power ?? 0),
        energy: Number(detail.energy ?? 12.5),
        frequency: Number(detail.frequency ?? 60.0),
        pf: Number(detail.pf ?? 0.98),
        timestamp: now
      });
      setIsLive(liveFlag);
    };
    window.addEventListener("wattwatch:mock-telemetry", handleMockTelemetry);
    return () => window.removeEventListener("wattwatch:mock-telemetry", handleMockTelemetry);
  }, []);

  useEffect(() => {
    let active = true;
    callerTokenRef.current = null;
    if (!userId) {
      setIsPairedByOtherUser(null);
      setIsOwnerPaired(null);
      return;
    }
    void computeClientOwnerToken(userId, deviceId).then((token) => {
      if (active && token) {
        callerTokenRef.current = token;
      }
    });
    return () => {
      active = false;
    };
  }, [userId, deviceId]);

  useEffect(() => {
    if (!enabled && lastHeartbeatRef.current === 0) {
      setReading(null);
      setIsLive(false);
      setPresenceState("UNKNOWN");
      setIsPairedByOtherUser(null);
      setIsOwnerPaired(null);
      return;
    }

    type BrowserSupabaseClient = Awaited<ReturnType<typeof getBrowserSupabaseClientAsync>>;
    let supabaseClient: BrowserSupabaseClient | null = null;
    let isMounted = true;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;

    const applyFreshReading = (
      row: Partial<DeviceRow>,
      localReceiptMs: number,
      fromRealtime: boolean,
      serverAgeMs?: number
    ) => {
      if (!isMounted || !row) return;

      const serverRowTime = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      const rowUpdatedAtStr = row.updated_at || null;
      const rowAdvanced =
        Boolean(rowUpdatedAtStr) &&
        lastSeenServerUpdatedAtRef.current !== null &&
        rowUpdatedAtStr !== lastSeenServerUpdatedAtRef.current;

      if (fromRealtime || rowAdvanced) {
        if (serverRowTime > 0) {
          clockOffsetMsRef.current = localReceiptMs - serverRowTime;
          hasCalibratedOffsetRef.current = true;
        }
        lastHeartbeatRef.current = localReceiptMs;
        if (rowUpdatedAtStr) {
          lastSeenServerUpdatedAtRef.current = rowUpdatedAtStr;
        }
      } else if (typeof serverAgeMs === "number" && Number.isFinite(serverAgeMs)) {
        // Server-computed age eliminates browser clock skew completely
        lastHeartbeatRef.current = localReceiptMs - Math.max(0, serverAgeMs);
        if (serverRowTime > 0) {
          clockOffsetMsRef.current = localReceiptMs - (serverRowTime + serverAgeMs);
          hasCalibratedOffsetRef.current = true;
        }
        if (rowUpdatedAtStr) {
          lastSeenServerUpdatedAtRef.current = rowUpdatedAtStr;
        }
      } else if (serverRowTime > 0) {
        const adjustedRowTime = hasCalibratedOffsetRef.current
          ? serverRowTime + clockOffsetMsRef.current
          : serverRowTime;
        const estimatedAge = Math.abs(localReceiptMs - adjustedRowTime);
        if (estimatedAge <= OFFLINE_TIMEOUT_MS) {
          lastHeartbeatRef.current = localReceiptMs - estimatedAge;
          if (rowUpdatedAtStr) {
            lastSeenServerUpdatedAtRef.current = rowUpdatedAtStr;
          }
        }
      }

      const effectiveAge =
        lastHeartbeatRef.current > 0 ? localReceiptMs - lastHeartbeatRef.current : Infinity;
      const isFresh =
        fromRealtime ||
        rowAdvanced ||
        (effectiveAge >= -5000 && effectiveAge <= OFFLINE_TIMEOUT_MS);

      if (isFresh) {
        const nextPresence: PresenceState =
          effectiveAge <= ONLINE_WINDOW_MS ? "ONLINE" : "DELAYED";  // DELAYED covers 12-25 s
        const nextHeartbeat = lastHeartbeatRef.current || localReceiptMs;

        setPresenceState((prev) => (prev === nextPresence ? prev : nextPresence));
        setLastPacketAt((prev) => (prev === nextHeartbeat ? prev : nextHeartbeat));
        setIsLive((prev) => (prev ? prev : true));

        const newV = Number(row.voltage || 0);
        const newC = Number(row.current || 0);
        const newP = Number(row.power || 0);
        const newE = Number(row.energy || 0);
        const newF = Number(row.frequency ?? 60);
        const newPf = Number(row.pf ?? 0);
        const packetTimestamp =
          fromRealtime || rowAdvanced
            ? localReceiptMs
            : typeof serverAgeMs === "number" && Number.isFinite(serverAgeMs)
            ? localReceiptMs - Math.max(0, serverAgeMs)
            : serverRowTime > 0 && hasCalibratedOffsetRef.current
            ? serverRowTime + clockOffsetMsRef.current
            : localReceiptMs;

        setReading((prev) => {
          if (
            prev &&
            prev.voltage === newV &&
            prev.current === newC &&
            prev.power === newP &&
            prev.energy === newE &&
            prev.frequency === newF &&
            prev.pf === newPf &&
            !fromRealtime &&
            !rowAdvanced &&
            Math.abs(prev.timestamp - packetTimestamp) < 400
          ) {
            return prev;
          }
          return {
            voltage: newV,
            current: newC,
            power: newP,
            energy: newE,
            frequency: newF,
            pf: newPf,
            timestamp: packetTimestamp
          };
        });
      } else if (lastHeartbeatRef.current === 0 && (!serverRowTime || hasCalibratedOffsetRef.current)) {
        setPresenceState("OFFLINE");
        setReading(null);
        setIsLive(false);
      }
    };

    // Safe pre-pairing / RLS-fallback probe via /api/device/pair (server-side age eliminates clock skew)
    let lastProbeTime = 0;
    let isProbing = false;
    let resumeGraceUntilMs = 0;
    const probeApiForPresence = async (force = false, minIntervalMs = 2000) => {
      const now = Date.now();
      if (isProbing) return;
      if (!force && now - lastProbeTime < minIntervalMs) return;
      isProbing = true;
      lastProbeTime = now;
      try {
        const client = supabaseClient ?? (await getBrowserSupabaseClientAsync());
        if (!isMounted) return;
        supabaseClient = client;
        const {
          data: { session }
        } = await client.auth.getSession();
        let accessToken = session?.access_token || "";
        if (!accessToken || !isMounted) return;

        let res = await fetch(
          `/api/device/pair?deviceId=${encodeURIComponent(deviceId)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store"
          }
        );

        // Mobile tabs waking from background sleep can hold an expiring JWT briefly before auto-refresh completes
        if (res.status === 401 && isMounted) {
          const { data: refreshed } = await client.auth.refreshSession().catch(() => ({ data: { session: null } }));
          if (refreshed?.session?.access_token && isMounted) {
            accessToken = refreshed.session.access_token;
            res = await fetch(
              `/api/device/pair?deviceId=${encodeURIComponent(deviceId)}`,
              {
                headers: { Authorization: `Bearer ${accessToken}` },
                cache: "no-store"
              }
            );
          }
        }

        if (res.ok && isMounted) {
          const pairData = await res.json();
          if (typeof pairData.callerToken === "string" && pairData.callerToken.length > 0) {
            callerTokenRef.current = pairData.callerToken;
          }
          if (typeof pairData.isPairedByOtherUser === "boolean") {
            setIsPairedByOtherUser(pairData.isPairedByOtherUser);
          }
          if (typeof pairData.isPaired === "boolean") {
            setIsOwnerPaired(pairData.isPaired);
          }
          const receiptNow = Date.now();
          if (typeof pairData.serverNowMs === "number" && pairData.lastSeen) {
            const seenMs = new Date(pairData.lastSeen).getTime();
            const srvAge = Math.max(0, pairData.serverNowMs - seenMs);
            if (srvAge <= OFFLINE_TIMEOUT_MS) {
              if (pairData.isPaired && !pairData.isPairedByOtherUser) {
                lastFullTelemetryAtRef.current = receiptNow;
              }
              applyFreshReading(
                {
                  updated_at: pairData.lastSeen,
                  voltage: pairData.voltage,
                  current: pairData.current ?? 0,
                  power: pairData.power,
                  energy: pairData.energy,
                  frequency: pairData.frequency ?? 60,
                  pf: pairData.pf ?? 0
                },
                receiptNow,
                false,
                typeof pairData.ageMs === "number" ? pairData.ageMs : srvAge
              );
              return;
            }
          }

          if (pairData.isLive) {
            if (pairData.isPaired && !pairData.isPairedByOtherUser) {
              lastFullTelemetryAtRef.current = receiptNow;
            }
            applyFreshReading(
              {
                updated_at: pairData.lastSeen || new Date().toISOString(),
                voltage: pairData.voltage,
                current: pairData.current ?? 0,
                power: pairData.power,
                energy: pairData.energy,
                frequency: pairData.frequency ?? 60,
                pf: pairData.pf ?? 0
              },
              receiptNow,
              false,
              typeof pairData.ageMs === "number" ? pairData.ageMs : 0
            );
          } else {
            lastHeartbeatRef.current = 0;
            setPresenceState("OFFLINE");
            setIsLive(false);
            setReading(null);
          }
        }
      } catch (_) {
      } finally {
        isProbing = false;
      }
    };

    const fetchLatestSnapshot = (forceProbe = false) => {
      if (!isMounted || !supabaseClient) return;
      if (isOwnerPairedRef.current === false) {
        probeApiForPresence(forceProbe);
        return;
      }
      supabaseClient
        .from("devices")
        .select("voltage, current, power, energy, frequency, pf, updated_at")
        .eq("device_id", deviceId)
        .maybeSingle()
        .then(({ data, error: fetchErr }) => {
          if (!isMounted) return;
          if (fetchErr || !data) {
            probeApiForPresence(forceProbe);
            return;
          }
          lastFullTelemetryAtRef.current = Date.now();
          // Calibrate clock offset on first fetch via /api/device/pair once, then track row advances directly
          applyFreshReading(data as DeviceRow, Date.now(), false);
          if (!hasCalibratedOffsetRef.current) {
            probeApiForPresence(false, 2000);
          } else if (Date.now() - lastHeartbeatRef.current > ONLINE_WINDOW_MS) {
            probeApiForPresence(false, 5000);
          }
        });
    };

    // Single calibrated initial snapshot via /api/device/pair (eliminates duplicate mount fetch)
    probeApiForPresence(true);

    // Realtime subscription with automatic exponential-backoff recovery on drop
    let activeChannel: ReturnType<BrowserSupabaseClient["channel"]> | null = null;
    let isRealtimeSubscribed = false;
    let lastRealtimeAtMs = 0;
    const subscribeRealtime = () => {
      if (!isMounted || !supabaseClient) return;
      if (activeChannel) {
        supabaseClient.removeChannel(activeChannel);
      }

      activeChannel = supabaseClient
        .channel(`device-live-${deviceId}-${Date.now()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "devices",
            filter: `device_id=eq.${deviceId}`
          },
          (payload) => {
            if (!isMounted || !payload.new) return;
            reconnectAttempt = 0;
            isRealtimeSubscribed = true;
            const now = Date.now();
            lastRealtimeAtMs = now;
            lastFullTelemetryAtRef.current = now;
            applyFreshReading(payload.new as DeviceRow, now, true);
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "device_presence",
            filter: `device_id=eq.${deviceId}`
          },
          (payload) => {
            if (!isMounted || !payload.new) return;
            reconnectAttempt = 0;
            isRealtimeSubscribed = true;
            lastRealtimeAtMs = Date.now();
            const pRow = payload.new as Partial<DevicePresenceRow>;
            if (!pRow.device_id) return;

            const ownership = resolvePresenceOwnership(
              {
                is_paired: Boolean(pRow.is_paired),
                owner_token: pRow.owner_token ?? null
              },
              callerTokenRef.current
            );
            if (ownership.isOwnerPaired !== null) {
              setIsOwnerPaired(ownership.isOwnerPaired);
            }
            if (ownership.isPairedByOtherUser !== null) {
              setIsPairedByOtherUser(ownership.isPairedByOtherUser);
            } else if (ownership.isPaired && !callerTokenRef.current) {
              // Refresh callerToken + authoritative ownership if crypto.subtle was unavailable
              void probeApiForPresence(true);
            }

            // If full `devices` Realtime already arrived within the last 3s for the owner, don't overwrite full watts/amps
            const now = Date.now();
            const hasRecentFullTelemetry =
              ownership.isOwnerPaired === true &&
              now - lastFullTelemetryAtRef.current < 3000;
            if (!hasRecentFullTelemetry && pRow.last_seen_at) {
              // Only mask load to 0 when paired by another account or ownership is still unverified;
              // preserve probed watts for unpaired users so live detection never flashes back to 0.0 W.
              const shouldMaskLoad = ownership.isPairedByOtherUser !== false;
              const prevReading = shouldMaskLoad ? null : readingRef.current;
              applyFreshReading(
                {
                  updated_at: pRow.last_seen_at,
                  voltage: Number(pRow.voltage_v ?? 0),
                  current: prevReading ? prevReading.current : 0,
                  power: prevReading ? prevReading.power : 0,
                  energy: prevReading ? prevReading.energy : 0,
                  frequency: prevReading ? prevReading.frequency : 60,
                  pf: prevReading ? prevReading.pf : 0
                },
                now,
                true
              );
              if (!shouldMaskLoad && !ownership.isOwnerPaired && now - lastProbeTime >= 6000) {
                void probeApiForPresence(false);
              }
            }
          }
        )
        .subscribe((status, err) => {
          if (!isMounted) return;
          if (status === "SUBSCRIBED") {
            isRealtimeSubscribed = true;
            reconnectAttempt = 0;
            setError(null);
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            isRealtimeSubscribed = false;
            if (err) setError(err.message);
            const delayMs = Math.min(30000, 2000 * Math.pow(2, reconnectAttempt));
            reconnectAttempt += 1;
            if (reconnectTimeout) clearTimeout(reconnectTimeout);
            reconnectTimeout = setTimeout(() => {
              if (isMounted) subscribeRealtime();
            }, delayMs);
          }
        });
    };

    void getBrowserSupabaseClientAsync().then((client) => {
      if (!isMounted) return;
      supabaseClient = client;
      subscribeRealtime();
    });

    // Adaptive fallback poll: only hits REST when Realtime dropped or went quiet, saving mobile battery/data
    let pollTick = 0;
    let lastResumeAtMs = 0;
    const pollInterval = setInterval(() => {
      const isHidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      pollTick += FAST_POLL_INTERVAL_MS;
      if (
        shouldPollFallbackTelemetry({
          isHidden,
          isRealtimeSubscribed,
          lastRealtimeAtMs,
          lastHeartbeatAtMs: lastHeartbeatRef.current,
          nowMs: Date.now(),
          slowPollMs: SLOW_POLL_INTERVAL_MS,
          delayedWindowMs: DELAYED_WINDOW_MS,
          pollTickMs: pollTick,
          fastPollMs: FAST_POLL_INTERVAL_MS
        })
      ) {
        fetchLatestSnapshot(false);
      }
    }, FAST_POLL_INTERVAL_MS);

    // Throttled resume sync when returning from background tab, regaining network, or bfcache restore
    const handleResumeSync = (e?: Event) => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const isPersistedPageShow = Boolean(e && "persisted" in e && (e as PageTransitionEvent).persisted);
      const isOnlineRecovery = e?.type === "online";
      const now = Date.now();
      const heartbeatStaleOnResume =
        lastHeartbeatRef.current > 0 && now - lastHeartbeatRef.current > ONLINE_WINDOW_MS;
      // Grant 6s server-probe grace so watchdog never flashes false OFFLINE before resume fetches settle
      resumeGraceUntilMs = Math.max(resumeGraceUntilMs, now + 6000);
      if (
        !isOnlineRecovery &&
        !heartbeatStaleOnResume &&
        !shouldRunResumeFetch(lastResumeAtMs, now, isPersistedPageShow)
      ) {
        return;
      }
      lastResumeAtMs = now;
      if (!isRealtimeSubscribed || isOnlineRecovery || isPersistedPageShow) {
        subscribeRealtime();
      }
      fetchLatestSnapshot(true);
      probeApiForPresence(true);
    };
    document.addEventListener("visibilitychange", handleResumeSync);
    window.addEventListener("focus", handleResumeSync);
    window.addEventListener("online", handleResumeSync);
    window.addEventListener("pageshow", handleResumeSync);

    // Hysteresis watchdog: ONLINE (<=18s) -> DELAYED (18-45s) -> OFFLINE (>45s, confirmed with server)
    // Runs every 1 s so transitions fire promptly without prematurely wiping live readings on brief TLS jitter or tab resume.
    let wasOfflineProbeSent = false;
    const watchdog = setInterval(() => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (lastHeartbeatRef.current === 0) return;

      const now = Date.now();
      const elapsed = now - lastHeartbeatRef.current;
      if (elapsed > OFFLINE_TIMEOUT_MS) {
        if (!wasOfflineProbeSent) {
          wasOfflineProbeSent = true;
          probeApiForPresence(true);
        }
        // Only force OFFLINE after server probe completes AND resume/network grace expires
        if (now >= resumeGraceUntilMs && !isProbing && elapsed > OFFLINE_TIMEOUT_MS + 4000) {
          setPresenceState("OFFLINE");
          setIsLive(false);
          setReading(null);
        } else {
          setPresenceState("DELAYED");
        }
      } else if (elapsed > DELAYED_WINDOW_MS) {
        wasOfflineProbeSent = false;
        setPresenceState("DELAYED");
        probeApiForPresence(false, 5000);
      } else if (elapsed > ONLINE_WINDOW_MS) {
        wasOfflineProbeSent = false;
        setPresenceState("DELAYED");
        probeApiForPresence(false, 5000);
      } else {
        wasOfflineProbeSent = false;
        setPresenceState("ONLINE");
      }
    }, 1000);

    return () => {
      isMounted = false;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      clearInterval(pollInterval);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", handleResumeSync);
      window.removeEventListener("focus", handleResumeSync);
      window.removeEventListener("online", handleResumeSync);
      window.removeEventListener("pageshow", handleResumeSync);
      if (activeChannel && supabaseClient) supabaseClient.removeChannel(activeChannel);
    };
  }, [deviceId, enabled, userId]);

  return {
    reading,
    isLive,
    presenceState,
    lastPacketAt,
    isPairedByOtherUser,
    isOwnerPaired,
    error
  };
}
