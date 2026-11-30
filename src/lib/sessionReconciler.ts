import type {
  ApplianceRecord,
  DeviceTelemetrySampleRow,
  UsageSession
} from "../types/index.ts";
import { runNilmDisaggregation, type ActiveLoadAttribution, type NilmMatchResult } from "./nilmEngine.ts";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";
import {
  isMicroBlipSession,
  MIN_MEANINGFUL_SESSION_KWH,
  SESSION_GRACE_HOLD_MS,
  SESSION_STITCH_WINDOW_MS
} from "./sessionTracker.ts";

export type TelemetrySampleInput = Pick<
  DeviceTelemetrySampleRow,
  "recorded_at" | "voltage_v" | "current_a" | "power_w" | "energy_kwh" | "frequency_hz" | "pf"
>;

export interface ReconcileSessionsInput {
  existingSessions: UsageSession[];
  samples: TelemetrySampleInput[];
  appliances: ApplianceRecord[];
  baselineWatts: number;
  isBaselineMeasured: boolean;
  rate: number;
  deviceId: string;
  nowMs: number;
  minStartMs?: number;
  manualLockedId?: string | null;
  manualLockStartedAtMs?: number | null;
  isDeviceCurrentlyOnline?: boolean;
  currentLiveVoltage?: number;
}

export interface ReconcileSessionsResult {
  activeSessions: UsageSession[];
  completedSessions: UsageSession[];
  changedSessions: UsageSession[];
  prunedSessionIds: string[];
  lastProcessedSampleMs: number;
}

interface TimeInterval {
  startMs: number;
  endMs: number;
}

interface ReconEntry {
  session: UsageSession;
  lastWatts: number;
  lastSampleMs: number;
  absentSinceMs: number | null;
  energyWeightedSumW: number;
  sampleCount: number;
}

interface CandidateStreak {
  count: number;
  firstMs: number;
  firstAttr: ActiveLoadAttribution;
  method: string;
}

const MAX_CONTINUOUS_SAMPLE_GAP_MS = 45_000;
const AUTO_CLOSE_ABSENCE_MS = 10_000;

function makeAutoSessionId(applianceId: string, timestampMs: number): string {
  const cleanId = applianceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "load";
  return `sess_${cleanId}_${timestampMs}`;
}

function isManualLockSession(s: UsageSession): boolean {
  return s.disaggregationMethod === "manual_lock" || s.sessionId.startsWith("mlock_");
}

function buildManualLockIntervals(
  manualSessions: UsageSession[],
  manualLockedId: string | null | undefined,
  manualLockStartedAtMs: number | null | undefined,
  nowMs: number
): TimeInterval[] {
  const intervals: TimeInterval[] = [];
  for (const s of manualSessions) {
    const startMs = Date.parse(s.startedAt);
    if (!Number.isFinite(startMs)) continue;
    const rawEnd =
      s.status === "completed" && s.endedAt
        ? Date.parse(s.endedAt)
        : Math.max(Date.parse(s.lastSeenAt || s.startedAt) || startMs, nowMs);
    const endMs = Number.isFinite(rawEnd) ? Math.max(startMs, rawEnd) : nowMs;
    intervals.push({ startMs, endMs });
  }
  if (manualLockedId && manualLockStartedAtMs && Number.isFinite(manualLockStartedAtMs)) {
    intervals.push({
      startMs: manualLockStartedAtMs,
      endMs: Math.max(manualLockStartedAtMs, nowMs + 60_000)
    });
  }
  return intervals;
}

function isInAnyInterval(ms: number, intervals: TimeInterval[]): boolean {
  for (const iv of intervals) {
    if (ms >= iv.startMs && ms <= iv.endMs) return true;
  }
  return false;
}

function extractAttributions(
  nilmResult: NilmMatchResult | null
): ActiveLoadAttribution[] {
  if (!nilmResult || nilmResult.stepEvent?.isInrush) return [];
  if (nilmResult.activeAppliances && nilmResult.activeAppliances.length > 0) {
    return nilmResult.activeAppliances;
  }
  if (nilmResult.primaryMatch) {
    return [
      {
        appliance: nilmResult.primaryMatch,
        attributedWatts: nilmResult.primaryMatch.signatureWatts,
        confidence: nilmResult.confidenceScore
      }
    ];
  }
  return [];
}

/**
 * Reconstructs & advances Auto Detect appliance sessions using downsampled
 * `public.device_telemetry_samples` + PZEM EEPROM `energy_kwh` outage deltas
 * recorded while the browser tab was closed, minimized, or backgrounded.
 */
export function reconcileTelemetrySamplesIntoSessions(
  input: ReconcileSessionsInput
): ReconcileSessionsResult {
  const {
    existingSessions,
    samples,
    appliances,
    baselineWatts,
    isBaselineMeasured,
    rate,
    deviceId,
    nowMs,
    minStartMs = 0,
    manualLockedId = null,
    manualLockStartedAtMs = null,
    isDeviceCurrentlyOnline = false,
    currentLiveVoltage = 0
  } = input;

  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;
  const safeBaseline = isBaselineMeasured && Number.isFinite(baselineWatts) ? Math.max(0, baselineWatts) : 0;

  const manualSessions = existingSessions.filter(isManualLockSession);
  const autoExisting = existingSessions.filter((s) => !isManualLockSession(s));
  const manualIntervals = buildManualLockIntervals(
    manualSessions,
    manualLockedId,
    manualLockStartedAtMs,
    nowMs
  );

  // Determine the highest already-recorded Auto Detect timestamp so replay is strictly idempotent
  let autoCursorMs = Math.max(0, minStartMs);
  for (const s of autoExisting) {
    const seen = Date.parse(s.endedAt || s.lastSeenAt || s.startedAt);
    if (Number.isFinite(seen) && seen > autoCursorMs) {
      autoCursorMs = seen;
    }
  }

  const sortedSamples = samples
    .map((s) => ({ ...s, ms: Date.parse(s.recorded_at) }))
    .filter((s) => Number.isFinite(s.ms))
    .sort((a, b) => a.ms - b.ms);

  // Keep the latest sample at or before autoCursorMs as the hardware energy anchor
  let prevLiveSample: { ms: number; energyKwh: number; powerW: number; voltageV: number } | null = null;
  for (const s of sortedSamples) {
    if (s.ms <= autoCursorMs && s.voltage_v >= 10) {
      prevLiveSample = { ms: s.ms, energyKwh: s.energy_kwh, powerW: s.power_w, voltageV: s.voltage_v };
    }
  }

  const activeEntries = new Map<string, ReconEntry>();
  let completedHistory: UsageSession[] = [];

  for (const s of autoExisting) {
    if (s.status === "completed") {
      completedHistory.push({ ...s });
    } else {
      const appKey = s.applianceId || s.sessionId;
      const lastMs = Date.parse(s.lastSeenAt || s.startedAt) || autoCursorMs || nowMs;
      activeEntries.set(appKey, {
        session: { ...s },
        lastWatts: s.avgWatts ?? 0,
        lastSampleMs: lastMs,
        absentSinceMs: s.status === "grace_hold" ? lastMs : null,
        energyWeightedSumW: s.avgWatts ?? 0,
        sampleCount: 1
      });
    }
  }
  completedHistory.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));

  const changedMap = new Map<string, UsageSession>();
  const prunedSet = new Set<string>();
  const candidates = new Map<string, CandidateStreak>();
  const powerHistory: number[] = [];
  let lastSampleProcessedMs = autoCursorMs;

  const finalizeEntry = (key: string, entry: ReconEntry) => {
    activeEntries.delete(key);
    const endIso = entry.session.lastSeenAt || new Date(entry.lastSampleMs).toISOString();
    const finalized: UsageSession = {
      ...entry.session,
      status: "completed",
      endedAt: endIso
    };
    if (isMicroBlipSession(finalized)) {
      prunedSet.add(finalized.sessionId);
      changedMap.delete(finalized.sessionId);
      return;
    }
    completedHistory = [
      finalized,
      ...completedHistory.filter((c) => c.sessionId !== finalized.sessionId)
    ].slice(0, 60);
    changedMap.set(finalized.sessionId, finalized);
  };

  const openOrStitchSession = (
    appKey: string,
    attr: ActiveLoadAttribution,
    startedAtMs: number,
    seenAtMs: number,
    initialKwh: number,
    method: string
  ) => {
    const startIso = new Date(startedAtMs).toISOString();
    const seenIso = new Date(seenAtMs).toISOString();
    const safeKwh = parseFloat(Math.max(0, initialKwh).toFixed(6));
    const safeCost = parseFloat((safeKwh * safeRate).toFixed(4));

    const stitchIdx = completedHistory.findIndex((c) => {
      if (c.applianceId !== appKey) return false;
      const endMs = Date.parse(c.endedAt || c.lastSeenAt || c.startedAt);
      return Number.isFinite(endMs) && startedAtMs - endMs >= 0 && startedAtMs - endMs <= SESSION_STITCH_WINDOW_MS;
    });

    if (stitchIdx !== -1) {
      const prev = completedHistory[stitchIdx];
      completedHistory = completedHistory.filter((_, idx) => idx !== stitchIdx);
      const nextKwh = parseFloat((prev.usageKwh + safeKwh).toFixed(6));
      const stitched: UsageSession = {
        ...prev,
        applianceName: attr.appliance.name,
        category: attr.appliance.category ?? prev.category,
        status: "active",
        usageKwh: nextKwh,
        cost: parseFloat((nextKwh * safeRate).toFixed(4)),
        endedAt: undefined,
        lastSeenAt: seenIso,
        confidence: attr.confidence,
        tariffRate: safeRate,
        disaggregationMethod: method,
        peakWatts: parseFloat(Math.max(prev.peakWatts ?? 0, attr.attributedWatts).toFixed(1))
      };
      activeEntries.set(appKey, {
        session: stitched,
        lastWatts: attr.attributedWatts,
        lastSampleMs: seenAtMs,
        absentSinceMs: null,
        energyWeightedSumW: (prev.avgWatts ?? attr.attributedWatts) * 3 + attr.attributedWatts,
        sampleCount: 4
      });
      changedMap.set(stitched.sessionId, { ...stitched });
      return;
    }

    const newSess: UsageSession = {
      sessionId: makeAutoSessionId(appKey, startedAtMs),
      deviceId,
      applianceId: appKey,
      applianceName: attr.appliance.name,
      category: attr.appliance.category ?? "Other",
      status: "active",
      usageKwh: safeKwh,
      cost: safeCost,
      avgWatts: parseFloat(attr.attributedWatts.toFixed(1)),
      peakWatts: parseFloat(attr.attributedWatts.toFixed(1)),
      confidence: attr.confidence,
      tariffRate: safeRate,
      disaggregationMethod: method,
      startedAt: startIso,
      lastSeenAt: seenIso
    };
    activeEntries.set(appKey, {
      session: newSess,
      lastWatts: attr.attributedWatts,
      lastSampleMs: seenAtMs,
      absentSinceMs: null,
      energyWeightedSumW: attr.attributedWatts,
      sampleCount: 1
    });
    changedMap.set(newSess.sessionId, { ...newSess });
  };

  for (const s of sortedSamples) {
    if (s.ms <= autoCursorMs) continue;
    lastSampleProcessedMs = Math.max(lastSampleProcessedMs, s.ms);

    // Respect Manual Lock windows exclusively
    if (isInAnyInterval(s.ms, manualIntervals)) {
      candidates.clear();
      powerHistory.length = 0;
      for (const [key, entry] of Array.from(activeEntries.entries())) {
        finalizeEntry(key, entry);
      }
      if (s.voltage_v >= 10) {
        prevLiveSample = { ms: s.ms, energyKwh: s.energy_kwh, powerW: s.power_w, voltageV: s.voltage_v };
      }
      continue;
    }

    // Blackout / unpowered interval
    if (s.voltage_v < 10) {
      candidates.clear();
      powerHistory.length = 0;
      for (const [, entry] of activeEntries.entries()) {
        if (entry.session.status === "active") {
          entry.session = { ...entry.session, status: "grace_hold" };
          changedMap.set(entry.session.sessionId, { ...entry.session });
        }
      }
      continue;
    }

    const netW = Math.max(0, s.power_w - safeBaseline);
    const dtMs = prevLiveSample ? Math.max(0, s.ms - prevLiveSample.ms) : 0;

    if (prevLiveSample && dtMs > MAX_CONTINUOUS_SAMPLE_GAP_MS) {
      powerHistory.length = 0;
    }
    powerHistory.push(netW);
    if (powerHistory.length > 12) powerHistory.shift();

    const medianW =
      powerHistory.length >= 3
        ? [...powerHistory.slice(-3)].sort((a, b) => a - b)[1]
        : netW;

    const activeIds = Array.from(activeEntries.keys());
    const nilmResult =
      appliances.length > 0
        ? runNilmDisaggregation(medianW, appliances, null, {
            voltage: s.voltage_v,
            current: s.current_a,
            pf: s.pf,
            frequency: s.frequency_hz ?? 60,
            previousActiveIds: activeIds,
            powerHistory
          })
        : null;

    const attrs = extractAttributions(nilmResult);
    const detectedMap = new Map<string, ActiveLoadAttribution>();
    for (const a of attrs) {
      detectedMap.set(a.appliance.id, a);
    }

    // Bridge extended Wi-Fi outage (>45s gap) via PZEM hardware EEPROM cumulative energy delta
    if (prevLiveSample && dtMs > MAX_CONTINUOUS_SAMPLE_GAP_MS) {
      const pzemDelta = Math.max(0, s.energy_kwh - prevLiveSample.energyKwh);
      const baseKwh = (safeBaseline * (Math.min(dtMs, 86_400_000) / 3_600_000)) / 1000;
      const outageNetKwh = Math.max(0, pzemDelta - baseKwh);

      if (outageNetKwh > 0 && activeEntries.size > 0) {
        const totalOpenW = Array.from(activeEntries.values()).reduce(
          (sum, e) => sum + Math.max(1, e.lastWatts),
          0
        );
        for (const [, entry] of activeEntries.entries()) {
          const share = totalOpenW > 0 ? Math.max(1, entry.lastWatts) / totalOpenW : 1 / activeEntries.size;
          const addKwh = outageNetKwh * share;
          const nextKwh = parseFloat((entry.session.usageKwh + addKwh).toFixed(6));
          entry.session = {
            ...entry.session,
            usageKwh: nextKwh,
            cost: parseFloat((nextKwh * safeRate).toFixed(4)),
            lastSeenAt: new Date(s.ms).toISOString()
          };
          entry.lastSampleMs = s.ms;
          changedMap.set(entry.session.sessionId, { ...entry.session });
        }
      } else if (
        outageNetKwh >= MIN_MEANINGFUL_SESSION_KWH &&
        activeEntries.size === 0 &&
        attrs.length > 0
      ) {
        const totalAttrW = attrs.reduce((sum, a) => sum + Math.max(1, a.attributedWatts), 0);
        for (const attr of attrs) {
          const share = totalAttrW > 0 ? Math.max(1, attr.attributedWatts) / totalAttrW : 1 / attrs.length;
          openOrStitchSession(
            attr.appliance.id,
            attr,
            prevLiveSample.ms,
            s.ms,
            outageNetKwh * share,
            nilmResult?.method ?? "single"
          );
        }
      } else if (outageNetKwh === 0 && dtMs >= SESSION_GRACE_HOLD_MS) {
        for (const [key, entry] of Array.from(activeEntries.entries())) {
          finalizeEntry(key, entry);
        }
      }
    }

    // Update existing open Auto entries on normal/buffered telemetry sample
    const seenIso = new Date(s.ms).toISOString();
    for (const [appKey, entry] of Array.from(activeEntries.entries())) {
      const detected = detectedMap.get(appKey);
      if (detected) {
        const segMs =
          dtMs > 0 && dtMs <= MAX_CONTINUOUS_SAMPLE_GAP_MS
            ? Math.max(0, s.ms - entry.lastSampleMs)
            : 0;
        const clampedSegMs = segMs <= MAX_CONTINUOUS_SAMPLE_GAP_MS ? segMs : 0;
        const prevW = entry.session.status === "grace_hold" ? detected.attributedWatts : entry.lastWatts;
        const avgSegW = (prevW + detected.attributedWatts) / 2;
        const deltaKwh =
          entry.session.status === "grace_hold"
            ? 0
            : (avgSegW * (clampedSegMs / 3_600_000)) / 1000;

        const nextCount = entry.sampleCount + 1;
        const nextSumW = entry.energyWeightedSumW + detected.attributedWatts;
        const nextKwh = parseFloat((entry.session.usageKwh + deltaKwh).toFixed(6));

        entry.session = {
          ...entry.session,
          status: "active",
          applianceName: detected.appliance.name,
          category: detected.appliance.category ?? entry.session.category,
          usageKwh: nextKwh,
          cost: parseFloat((nextKwh * safeRate).toFixed(4)),
          avgWatts: parseFloat((nextSumW / nextCount).toFixed(1)),
          peakWatts: parseFloat(Math.max(entry.session.peakWatts ?? 0, detected.attributedWatts).toFixed(1)),
          confidence: detected.confidence,
          tariffRate: safeRate,
          disaggregationMethod: nilmResult?.method ?? entry.session.disaggregationMethod,
          lastSeenAt: seenIso
        };
        entry.lastWatts = detected.attributedWatts;
        entry.lastSampleMs = s.ms;
        entry.absentSinceMs = null;
        entry.energyWeightedSumW = nextSumW;
        entry.sampleCount = nextCount;
        changedMap.set(entry.session.sessionId, { ...entry.session });
      } else if (!nilmResult?.stepEvent?.isInrush) {
        const absentSince = entry.absentSinceMs ?? s.ms;
        entry.absentSinceMs = absentSince;
        const absentDurationMs = Math.max(0, s.ms - absentSince);

        if (absentDurationMs >= SESSION_GRACE_HOLD_MS) {
          finalizeEntry(appKey, entry);
        } else if (absentDurationMs >= AUTO_CLOSE_ABSENCE_MS && entry.session.status === "active") {
          entry.session = { ...entry.session, status: "grace_hold" };
          changedMap.set(entry.session.sessionId, { ...entry.session });
        }
      }
    }

    // Advance Candidate streaks (N_on = 2 sustained ~10s samples) & open with first-seen backfill
    if (!nilmResult?.stepEvent?.isInrush) {
      for (const [candId] of Array.from(candidates.entries())) {
        if (!detectedMap.has(candId)) {
          candidates.delete(candId);
        }
      }

      for (const [appKey, attr] of detectedMap.entries()) {
        if (activeEntries.has(appKey)) continue;
        const prevCand = candidates.get(appKey);
        if (!prevCand) {
          candidates.set(appKey, {
            count: 1,
            firstMs: s.ms,
            firstAttr: attr,
            method: nilmResult?.method ?? "single"
          });
        } else {
          const spanMs = Math.max(0, s.ms - prevCand.firstMs);
          if (spanMs <= MAX_CONTINUOUS_SAMPLE_GAP_MS) {
            const avgStartW = (prevCand.firstAttr.attributedWatts + attr.attributedWatts) / 2;
            const initialKwh = (avgStartW * (spanMs / 3_600_000)) / 1000;
            candidates.delete(appKey);
            openOrStitchSession(
              appKey,
              attr,
              prevCand.firstMs,
              s.ms,
              initialKwh,
              nilmResult?.method ?? prevCand.method
            );
          } else {
            candidates.set(appKey, {
              count: 1,
              firstMs: s.ms,
              firstAttr: attr,
              method: nilmResult?.method ?? "single"
            });
          }
        }
      }
    }

    prevLiveSample = {
      ms: s.ms,
      energyKwh: s.energy_kwh,
      powerW: s.power_w,
      voltageV: s.voltage_v
    };
  }

  // Trailing edge closure: if the device went offline/blackout for >120s since last active sample
  const shouldSweepStaleActive =
    !isDeviceCurrentlyOnline ||
    currentLiveVoltage < 10 ||
    (lastSampleProcessedMs > 0 && nowMs - lastSampleProcessedMs >= SESSION_GRACE_HOLD_MS);

  if (shouldSweepStaleActive) {
    for (const [key, entry] of Array.from(activeEntries.entries())) {
      const seenMs = Date.parse(entry.session.lastSeenAt || entry.session.startedAt) || entry.lastSampleMs;
      if (nowMs - seenMs >= SESSION_GRACE_HOLD_MS) {
        finalizeEntry(key, entry);
      }
    }
  }

  const combinedActive = [
    ...manualSessions.filter((s) => s.status !== "completed"),
    ...Array.from(activeEntries.values()).map((e) => ({ ...e.session }))
  ].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));

  const combinedCompleted = [
    ...manualSessions.filter((s) => s.status === "completed"),
    ...completedHistory
  ]
    .filter((s) => !isMicroBlipSession(s))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, 60);

  return {
    activeSessions: combinedActive,
    completedSessions: combinedCompleted,
    changedSessions: Array.from(changedMap.values()),
    prunedSessionIds: Array.from(prunedSet),
    lastProcessedSampleMs: lastSampleProcessedMs
  };
}
