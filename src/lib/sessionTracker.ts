import type { UsageSession } from "../types/index.ts";
import type { NilmMatchResult, ActiveLoadAttribution } from "./nilmEngine.ts";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";

export const SESSION_OPEN_DEBOUNCE_TICKS = 3; // N_on = 3 sustained samples before opening
export const SESSION_CLOSE_DEBOUNCE_TICKS = 5; // N_off = 5 absent/dimmed samples (~10s) before entering pause hold
export const SESSION_GRACE_HOLD_MS = 120_000; // 120s bridge across Wi-Fi drops, charger tapers & trickle pauses
export const SESSION_STITCH_WINDOW_MS = 300_000; // 300s from endedAt (= full 180s post-grace cooldown) to stitch same load
export const MIN_MEANINGFUL_SESSION_MS = 45_000; // Minimum 45s duration before a completed session counts as meaningful history
export const MIN_MEANINGFUL_SESSION_KWH = 0.0005;
const MAX_INTEGRATION_STEP_MS = 30_000; // Clamp trapezoidal dt to avoid phantom spikes

export function isMicroBlipSession(session: UsageSession): boolean {
  if (session.status !== "completed") return false;
  const startMs = Date.parse(session.startedAt);
  const endMs = session.endedAt
    ? Date.parse(session.endedAt)
    : Date.parse(session.lastSeenAt || session.startedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
  const durationMs = Math.max(0, endMs - startMs);
  return durationMs < MIN_MEANINGFUL_SESSION_MS && session.usageKwh < MIN_MEANINGFUL_SESSION_KWH;
}

export interface InternalSessionEntry {
  session: UsageSession;
  missCount: number;
  lastWatts: number;
  lastTickMs: number;
  graceEnteredAtMs: number | null;
  energyWeightedSumW: number;
  sampleCount: number;
}

export interface SessionTrackerUpdate {
  activeSessions: UsageSession[];
  completedSessions: UsageSession[];
  changedSessions: UsageSession[];
}

export interface TrackerTickInput {
  nowMs: number;
  deviceId: string;
  isLive: boolean;
  isOfflineDrop: boolean; // True when presenceState === "OFFLINE"
  nilmResult: NilmMatchResult | null;
  rate: number;
}

function makeSessionId(applianceId: string, timestampMs: number): string {
  const cleanId = applianceId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "load";
  return `sess_${cleanId}_${timestampMs}`;
}

/**
 * Pure deterministic Appliance Session State Machine:
 * CANDIDATE (N_on = 3) -> ACTIVE -> CLOSING_DEBOUNCE (N_off = 5) -> GRACE_HOLD (120s) -> COMPLETED
 * with 180s cooldown session stitching for the same appliance.
 *
 * Uses trapezoidal energy integration between consecutive live readings so variable/SMPS loads
 * (such as phone chargers) accumulate accurate kWh and PHP cost without fragmenting over short dips or Wi-Fi drops.
 */
export class ApplianceSessionTracker {
  private candidateStreaks = new Map<string, number>();
  private activeEntries = new Map<string, InternalSessionEntry>();
  private completedHistory: UsageSession[] = [];

  constructor(initialSessions?: UsageSession[]) {
    if (initialSessions && Array.isArray(initialSessions)) {
      for (const s of initialSessions) {
        const key = s.applianceId || s.sessionId;
        if (s.status === "completed") {
          this.completedHistory.push(s);
        } else {
          const startedMs = Date.parse(s.startedAt) || Date.now();
          const lastMs = Date.parse(s.lastSeenAt || s.startedAt) || startedMs;
          this.activeEntries.set(key, {
            session: { ...s },
            missCount: 0,
            lastWatts: s.avgWatts ?? 0,
            lastTickMs: lastMs,
            graceEnteredAtMs: s.status === "grace_hold" ? lastMs : null,
            energyWeightedSumW: s.avgWatts ?? 0,
            sampleCount: 1
          });
        }
      }
      this.completedHistory = this.completedHistory
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
        .slice(0, 25);
    }
  }

  public getSnapshot(): { activeSessions: UsageSession[]; completedSessions: UsageSession[] } {
    return {
      activeSessions: Array.from(this.activeEntries.values()).map((e) => ({ ...e.session })),
      completedSessions: this.completedHistory.map((s) => ({ ...s }))
    };
  }

  public clearCompletedHistory(): { activeSessions: UsageSession[]; completedSessions: UsageSession[] } {
    this.completedHistory = [];
    return this.getSnapshot();
  }

  public step(input: TrackerTickInput): SessionTrackerUpdate {
    const { nowMs, deviceId, isLive, isOfflineDrop, nilmResult, rate } = input;
    const changed = new Map<string, UsageSession>();
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;

    // 1. Offline Telemetry Outage / Hardware Drop: Pause live sessions into GRACE_HOLD (90s)
    if (isOfflineDrop || !isLive) {
      // Clear pending candidates on telemetry drop so partial streaks don't stale-fire
      this.candidateStreaks.clear();

      for (const [key, entry] of Array.from(this.activeEntries.entries())) {
        if (entry.session.status === "active") {
          entry.session = {
            ...entry.session,
            status: "grace_hold"
          };
          entry.graceEnteredAtMs = nowMs;
          changed.set(entry.session.sessionId, { ...entry.session });
        } else if (
          entry.session.status === "grace_hold" &&
          entry.graceEnteredAtMs !== null &&
          nowMs - entry.graceEnteredAtMs >= SESSION_GRACE_HOLD_MS
        ) {
          const finalized = this.finalizeEntry(key, entry, entry.lastTickMs);
          changed.set(finalized.sessionId, finalized);
        }
      }

      return {
        ...this.getSnapshot(),
        changedSessions: Array.from(changed.values())
      };
    }

    // 2. Live Telemetry Present: Determine attributed loads (ignore transient inrush spikes)
    const isInrush = Boolean(nilmResult?.stepEvent?.isInrush);
    const activeAttributions: ActiveLoadAttribution[] = [];

    if (!isInrush && nilmResult && nilmResult.activeAppliances && nilmResult.activeAppliances.length > 0) {
      for (const item of nilmResult.activeAppliances) {
        activeAttributions.push(item);
      }
    } else if (!isInrush && nilmResult?.primaryMatch) {
      activeAttributions.push({
        appliance: nilmResult.primaryMatch,
        attributedWatts: nilmResult.primaryMatch.signatureWatts,
        confidence: nilmResult.confidenceScore
      });
    }

    const detectedMap = new Map<string, ActiveLoadAttribution>();
    for (const attr of activeAttributions) {
      detectedMap.set(attr.appliance.id, attr);
    }

    // 3. Update existing ACTIVE / GRACE_HOLD entries
    for (const [appId, entry] of Array.from(this.activeEntries.entries())) {
      const detected = detectedMap.get(appId);

      if (detected) {
        const dtMs = Math.max(0, Math.min(MAX_INTEGRATION_STEP_MS, nowMs - entry.lastTickMs));
        const prevW = entry.session.status === "grace_hold" ? detected.attributedWatts : entry.lastWatts;
        const avgSegmentW = (prevW + detected.attributedWatts) / 2;
        const deltaKwh =
          entry.session.status === "grace_hold"
            ? 0 // Do not charge phantom kWh across an unmonitored outage gap
            : (avgSegmentW * (dtMs / 3_600_000)) / 1000;
        const deltaCost = deltaKwh * safeRate;

        const nextCount = entry.sampleCount + 1;
        const nextSumW = entry.energyWeightedSumW + detected.attributedWatts;
        const nextAvgW = parseFloat((nextSumW / nextCount).toFixed(1));
        const nextPeakW = parseFloat(Math.max(entry.session.peakWatts ?? 0, detected.attributedWatts).toFixed(1));

        entry.session = {
          ...entry.session,
          status: "active",
          applianceName: detected.appliance.name,
          category: detected.appliance.category ?? entry.session.category,
          usageKwh: parseFloat((entry.session.usageKwh + deltaKwh).toFixed(6)),
          cost: parseFloat((entry.session.cost + deltaCost).toFixed(4)),
          avgWatts: nextAvgW,
          peakWatts: nextPeakW,
          confidence: detected.confidence,
          tariffRate: safeRate,
          disaggregationMethod: nilmResult?.method ?? entry.session.disaggregationMethod,
          lastSeenAt: new Date(nowMs).toISOString()
        };
        entry.missCount = 0;
        entry.lastWatts = detected.attributedWatts;
        entry.lastTickMs = nowMs;
        entry.graceEnteredAtMs = null;
        entry.energyWeightedSumW = nextSumW;
        entry.sampleCount = nextCount;
        changed.set(entry.session.sessionId, { ...entry.session });
      } else if (!isInrush) {
        // Explicit absence while sensor is streaming -> pause into GRACE_HOLD (120s) before finalizing
        if (entry.session.status === "grace_hold") {
          if (
            entry.graceEnteredAtMs !== null &&
            nowMs - entry.graceEnteredAtMs >= SESSION_GRACE_HOLD_MS
          ) {
            const finalized = this.finalizeEntry(appId, entry, entry.lastTickMs);
            changed.set(finalized.sessionId, finalized);
          }
        } else {
          entry.missCount += 1;
          if (entry.missCount >= SESSION_CLOSE_DEBOUNCE_TICKS) {
            entry.session = {
              ...entry.session,
              status: "grace_hold"
            };
            entry.graceEnteredAtMs = nowMs;
            changed.set(entry.session.sessionId, { ...entry.session });
          }
        }
      }
    }

    // 4. Advance Candidate Debounce Streaks (N_on = 3) for new or recently stitched appliances
    if (!isInrush) {
      for (const [candidateId] of Array.from(this.candidateStreaks.entries())) {
        if (!detectedMap.has(candidateId)) {
          this.candidateStreaks.delete(candidateId);
        }
      }

      for (const [appId, attr] of detectedMap.entries()) {
        if (this.activeEntries.has(appId)) continue;

        const nextStreak = (this.candidateStreaks.get(appId) ?? 0) + 1;
        if (nextStreak >= SESSION_OPEN_DEBOUNCE_TICKS) {
          this.candidateStreaks.delete(appId);
          const nowIso = new Date(nowMs).toISOString();

          // Check if the exact same appliance completed recently within the 180s stitch window
          const stitchIdx = this.completedHistory.findIndex((s) => {
            if (s.applianceId !== appId) return false;
            const endMs = Date.parse(s.endedAt || s.lastSeenAt || s.startedAt);
            return Number.isFinite(endMs) && nowMs - endMs >= 0 && nowMs - endMs <= SESSION_STITCH_WINDOW_MS;
          });

          if (stitchIdx !== -1) {
            const prev = this.completedHistory[stitchIdx];
            this.completedHistory = this.completedHistory.filter((_, idx) => idx !== stitchIdx);

            const stitchedSession: UsageSession = {
              ...prev,
              applianceName: attr.appliance.name,
              category: attr.appliance.category ?? prev.category,
              status: "active",
              endedAt: undefined,
              lastSeenAt: nowIso,
              confidence: attr.confidence,
              tariffRate: safeRate,
              disaggregationMethod: nilmResult?.method ?? prev.disaggregationMethod,
              peakWatts: parseFloat(Math.max(prev.peakWatts ?? 0, attr.attributedWatts).toFixed(1))
            };
            const priorAvg = prev.avgWatts ?? attr.attributedWatts;
            this.activeEntries.set(appId, {
              session: stitchedSession,
              missCount: 0,
              lastWatts: attr.attributedWatts,
              lastTickMs: nowMs,
              graceEnteredAtMs: null,
              energyWeightedSumW: priorAvg * 3 + attr.attributedWatts,
              sampleCount: 4
            });
            changed.set(stitchedSession.sessionId, { ...stitchedSession });
          } else {
            const newSession: UsageSession = {
              sessionId: makeSessionId(appId, nowMs),
              deviceId,
              applianceId: appId,
              applianceName: attr.appliance.name,
              category: attr.appliance.category,
              status: "active",
              usageKwh: 0,
              cost: 0,
              avgWatts: parseFloat(attr.attributedWatts.toFixed(1)),
              peakWatts: parseFloat(attr.attributedWatts.toFixed(1)),
              confidence: attr.confidence,
              tariffRate: safeRate,
              disaggregationMethod: nilmResult?.method ?? "single",
              startedAt: nowIso,
              lastSeenAt: nowIso
            };
            this.activeEntries.set(appId, {
              session: newSession,
              missCount: 0,
              lastWatts: attr.attributedWatts,
              lastTickMs: nowMs,
              graceEnteredAtMs: null,
              energyWeightedSumW: attr.attributedWatts,
              sampleCount: 1
            });
            changed.set(newSession.sessionId, { ...newSession });
          }
        } else {
          this.candidateStreaks.set(appId, nextStreak);
        }
      }
    }

    return {
      ...this.getSnapshot(),
      changedSessions: Array.from(changed.values())
    };
  }

  /**
   * Finalizes stale active/grace_hold sessions whose last live sample exceeded SESSION_GRACE_HOLD_MS
   * (or closes all open sessions immediately when forceCloseAll is true on unpair/sign-out),
   * stamping `endedAt` at `lastTickMs` rather than inflating duration to `nowMs`.
   */
  public finalizeStaleEntries(nowMs: number, forceCloseAll = false): SessionTrackerUpdate {
    const changed: UsageSession[] = [];
    for (const [appId, entry] of Array.from(this.activeEntries.entries())) {
      const idleMs = nowMs - entry.lastTickMs;
      if (forceCloseAll || idleMs >= SESSION_GRACE_HOLD_MS) {
        const finalized = this.finalizeEntry(appId, entry, entry.lastTickMs);
        changed.push(finalized);
      }
    }
    if (changed.length > 0) {
      this.candidateStreaks.clear();
    }
    return {
      ...this.getSnapshot(),
      changedSessions: changed
    };
  }

  private finalizeEntry(key: string, entry: InternalSessionEntry, endMs: number): UsageSession {
    this.activeEntries.delete(key);
    const endIso = new Date(endMs).toISOString();
    const finalized: UsageSession = {
      ...entry.session,
      status: "completed",
      endedAt: endIso,
      lastSeenAt: entry.session.lastSeenAt ?? endIso
    };
    this.completedHistory = [
      finalized,
      ...this.completedHistory.filter((s) => s.sessionId !== finalized.sessionId)
    ].slice(0, 60);
    return { ...finalized };
  }
}
