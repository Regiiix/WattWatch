"use client";

import { useEffect, useState, useRef } from "react";
import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";
import type { TelemetryReading, DeviceRow } from "@/types";

export type PresenceState = "ONLINE" | "DELAYED" | "OFFLINE" | "UNKNOWN";

interface UseDeviceTelemetryOptions {
  deviceId?: string;
  initialReading?: TelemetryReading | null;
  enabled?: boolean;
}

// Timing constants — tuned for ESP32 that ingest every ~5 s
const ONLINE_WINDOW_MS  = 12000; // <= 12 s since last packet => ONLINE (was 15 s)
const DELAYED_WINDOW_MS = 20000; // 12–20 s since last packet => DELAYED
const OFFLINE_TIMEOUT_MS = 25000; // > 25 s sustained silence => OFFLINE (was 30 s)

// How often the adaptive poll runs (ms)
const FAST_POLL_INTERVAL_MS = 3000; // while device has not been heard from recently
const SLOW_POLL_INTERVAL_MS = 10000; // while Realtime is streaming and heartbeat is fresh

export function useDeviceTelemetry({
  deviceId = "smart-wire-01",
  initialReading = null,
  enabled = true
}: UseDeviceTelemetryOptions = {}) {
  const [reading, setReading] = useState<TelemetryReading | null>(initialReading);
  const [isLive, setIsLive] = useState(false);
  const [presenceState, setPresenceState] = useState<PresenceState>("UNKNOWN");
  const [lastPacketAt, setLastPacketAt] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const lastHeartbeatRef = useRef<number>(0);
  const lastSeenServerUpdatedAtRef = useRef<string | null>(null);
  const clockOffsetMsRef = useRef<number>(0); // Date.now() - serverTimeMs
  const hasCalibratedOffsetRef = useRef<boolean>(false);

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
    if (!enabled && lastHeartbeatRef.current === 0) {
      setReading(null);
      setIsLive(false);
      setPresenceState("UNKNOWN");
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

        setPresenceState(nextPresence);
        setLastPacketAt(lastHeartbeatRef.current || localReceiptMs);
        setIsLive(true);

        const newV = Number(row.voltage || 0);
        const newC = Number(row.current || 0);
        const newP = Number(row.power || 0);
        const newE = Number(row.energy || 0);
        const newF = Number(row.frequency ?? 60);
        const newPf = Number(row.pf ?? 0);
        const packetTimestamp = fromRealtime || rowAdvanced ? localReceiptMs : serverRowTime || localReceiptMs;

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
      } else if (lastHeartbeatRef.current === 0) {
        setPresenceState("OFFLINE");
        setReading(null);
        setIsLive(false);
      }
    };

    // Safe pre-pairing / RLS-fallback probe via /api/device/pair (server-side age eliminates clock skew)
    let lastProbeTime = 0;
    let isProbing = false;
    const probeApiForPresence = async (force = false) => {
      const now = Date.now();
      if (isProbing) return;
      if (!force && now - lastProbeTime < 3000) return;
      isProbing = true;
      lastProbeTime = now;
      try {
        const client = supabaseClient ?? (await getBrowserSupabaseClientAsync());
        if (!isMounted) return;
        supabaseClient = client;
        const {
          data: { session }
        } = await client.auth.getSession();
        if (!session?.access_token || !isMounted) return;

        const res = await fetch(
          `/api/device/pair?deviceId=${encodeURIComponent(deviceId)}`,
          {
            headers: { Authorization: `Bearer ${session.access_token}` },
            cache: "no-store"
          }
        );

        if (res.ok && isMounted) {
          const pairData = await res.json();
          const receiptNow = Date.now();
          if (typeof pairData.serverNowMs === "number" && pairData.lastSeen) {
            const seenMs = new Date(pairData.lastSeen).getTime();
            const srvAge = Math.max(0, pairData.serverNowMs - seenMs);
            if (srvAge <= OFFLINE_TIMEOUT_MS) {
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
          } else if (lastHeartbeatRef.current === 0) {
            setPresenceState("OFFLINE");
            setIsLive(false);
          }
        }
      } catch (_) {
      } finally {
        isProbing = false;
      }
    };

    const fetchLatestSnapshot = (forceProbe = false) => {
      if (!isMounted || !supabaseClient) return;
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
          // Calibrate clock offset on first fetch via /api/device/pair once, then track row advances directly
          applyFreshReading(data as DeviceRow, Date.now(), false);
          if (!hasCalibratedOffsetRef.current || Date.now() - lastHeartbeatRef.current > ONLINE_WINDOW_MS) {
            probeApiForPresence(false);
          }
        });
    };

    // Single calibrated initial snapshot via /api/device/pair (eliminates duplicate mount fetch)
    probeApiForPresence(true);

    // Realtime subscription with automatic exponential-backoff recovery on drop
    let activeChannel: ReturnType<BrowserSupabaseClient["channel"]> | null = null;
    let isRealtimeSubscribed = false;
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
            applyFreshReading(payload.new as DeviceRow, Date.now(), true);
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

    // Adaptive fallback poll: always runs while the tab is visible.
    // - When Realtime is healthy AND a fresh heartbeat arrived < SLOW threshold => slow cadence (10 s)
    // - Otherwise (device silent or Realtime not yet subscribed) => fast cadence (3 s)
    // This guarantees OFFLINE shows within ~OFFLINE_TIMEOUT_MS regardless of Realtime health.
    let pollTick = 0;
    const pollInterval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      pollTick += FAST_POLL_INTERVAL_MS;
      const silenceMs = lastHeartbeatRef.current > 0
        ? Date.now() - lastHeartbeatRef.current
        : Infinity;
      // Slow path: Realtime is live and device was heard recently — poll every 10 s
      if (
        isRealtimeSubscribed &&
        silenceMs < SLOW_POLL_INTERVAL_MS &&
        pollTick % SLOW_POLL_INTERVAL_MS < FAST_POLL_INTERVAL_MS
      ) {
        fetchLatestSnapshot(false);
        return;
      }
      // Fast path: device may be offline (not heard recently) — poll every 3 s
      if (!isRealtimeSubscribed || silenceMs >= SLOW_POLL_INTERVAL_MS) {
        fetchLatestSnapshot(false);
      }
    }, FAST_POLL_INTERVAL_MS);

    // Immediate sync when returning from background tab or regaining network
    const handleResumeSync = () => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchLatestSnapshot(true);
      probeApiForPresence(true);
    };
    document.addEventListener("visibilitychange", handleResumeSync);
    window.addEventListener("online", handleResumeSync);

    // Hysteresis watchdog: ONLINE (<=12s) -> DELAYED (12-25s) -> OFFLINE (>25s)
    // Runs every 2 s; also forces an API probe the moment it first detects OFFLINE
    // so stale Realtime channels (which never fire on silence) don't delay detection.
    let wasOffline = false;
    const watchdog = setInterval(() => {
      if (!isMounted) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (lastHeartbeatRef.current === 0) return;

      const elapsed = Date.now() - lastHeartbeatRef.current;
      if (elapsed > OFFLINE_TIMEOUT_MS) {
        setPresenceState("OFFLINE");
        setIsLive(false);
        setReading(null);
        // Force a probe the first time we cross into OFFLINE so API can confirm
        if (!wasOffline) {
          wasOffline = true;
          probeApiForPresence(true);
        }
      } else if (elapsed > DELAYED_WINDOW_MS) {
        wasOffline = false;
        setPresenceState("DELAYED");
      } else if (elapsed > ONLINE_WINDOW_MS) {
        wasOffline = false;
        setPresenceState("DELAYED");
      } else {
        wasOffline = false;
        setPresenceState("ONLINE");
      }
    }, 2000);

    return () => {
      isMounted = false;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      clearInterval(pollInterval);
      clearInterval(watchdog);
      document.removeEventListener("visibilitychange", handleResumeSync);
      window.removeEventListener("online", handleResumeSync);
      if (activeChannel && supabaseClient) supabaseClient.removeChannel(activeChannel);
    };
  }, [deviceId, enabled]);

  return { reading, isLive, presenceState, lastPacketAt, error };
}
