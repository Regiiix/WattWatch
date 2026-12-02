import type { ApplianceRecord, UsageSession } from "../types/index.ts";
import { isMicroBlipSession } from "./sessionTracker.ts";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";

export interface DailyUsageBucket {
  dateKey: string;
  dayLabel: string;
  kwh: number;
  cost: number;
  sessionCount: number;
}

export interface MeasuredApplianceSummary {
  applianceId: string;
  applianceName: string;
  totalKwh7d: number;
  totalCost7d: number;
  totalDurationSec7d: number;
  sessionCount7d: number;
  activeDaysCount7d: number;
  avgDailyHours: number;
}

export interface SessionAnalyticsSummary {
  totalKwh7d: number;
  totalCost7d: number;
  totalSessions7d: number;
  totalKwh30d: number;
  totalCost30d: number;
  totalSessions30d: number;
  activeDays7d: number;
  dailyBuckets7d: DailyUsageBucket[];
  applianceRollups: MeasuredApplianceSummary[];
}

const MS_PER_DAY = 86_400_000;

let manilaDateKeyFormatter: Intl.DateTimeFormat | null = null;
let manilaWeekdayFormatter: Intl.DateTimeFormat | null = null;

try {
  manilaDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  manilaWeekdayFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    weekday: "short"
  });
} catch {
  manilaDateKeyFormatter = null;
  manilaWeekdayFormatter = null;
}

function toManilaDateKey(ms: number): string {
  if (manilaDateKeyFormatter) {
    try {
      return manilaDateKeyFormatter.format(ms);
    } catch {
      // Fallback below
    }
  }
  return new Date(ms + 8 * 3_600_000).toISOString().slice(0, 10);
}

function toManilaWeekday(ms: number): string {
  if (manilaWeekdayFormatter) {
    try {
      return manilaWeekdayFormatter.format(ms);
    } catch {
      // Fallback below
    }
  }
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(ms + 8 * 3_600_000).getUTCDay()];
}

/**
 * Aggregates real recorded appliance sessions into 7-day / 30-day measured consumption
 * totals, per-day bars (bucketed in Asia/Manila time), and suggested rolling daily operating hours.
 */
export function aggregateSessionAnalytics(
  sessions: UsageSession[],
  appliances: ApplianceRecord[],
  rate: number,
  nowMs: number = Date.now()
): SessionAnalyticsSummary {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;
  const manilaTodayKey = toManilaDateKey(nowMs);
  const parsedTodayStart = Date.parse(`${manilaTodayKey}T00:00:00+08:00`);
  const todayStart = Number.isFinite(parsedTodayStart)
    ? parsedTodayStart
    : nowMs - ((nowMs + 8 * 3_600_000) % MS_PER_DAY);
  const cutoff7d = todayStart - 6 * MS_PER_DAY;
  const cutoff30d = todayStart - 29 * MS_PER_DAY;

  // Build 7 ordered Asia/Manila calendar buckets (6 days ago -> today)
  const bucketMap = new Map<string, DailyUsageBucket>();
  const dailyBuckets7d: DailyUsageBucket[] = [];
  for (let i = 6; i >= 0; i--) {
    const dayNoonMs = todayStart - i * MS_PER_DAY + 12 * 3_600_000;
    const key = toManilaDateKey(dayNoonMs);
    const label = i === 0 ? "Today" : toManilaWeekday(dayNoonMs);
    const bucket: DailyUsageBucket = {
      dateKey: key,
      dayLabel: label,
      kwh: 0,
      cost: 0,
      sessionCount: 0
    };
    bucketMap.set(key, bucket);
    dailyBuckets7d.push(bucket);
  }

  let totalKwh7d = 0;
  let totalCost7d = 0;
  let totalSessions7d = 0;
  let totalKwh30d = 0;
  let totalCost30d = 0;
  let totalSessions30d = 0;
  const activeDayKeys7d = new Set<string>();

  const applianceById = new Map<string, ApplianceRecord>();
  for (const app of appliances) {
    applianceById.set(app.id, app);
  }

  interface AppAcc {
    applianceId: string;
    applianceName: string;
    totalKwh7d: number;
    totalCost7d: number;
    totalDurationSec7d: number;
    sessionCount7d: number;
    activeDayKeys: Set<string>;
  }
  const appAccMap = new Map<string, AppAcc>();

  for (const s of sessions) {
    if (!s || isMicroBlipSession(s)) continue;
    const startMs = Date.parse(s.startedAt);
    if (!Number.isFinite(startMs)) continue;
    const endMs = s.endedAt
      ? Date.parse(s.endedAt)
      : s.lastSeenAt
      ? Date.parse(s.lastSeenAt)
      : startMs;
    const durationSec = Math.max(0, ((Number.isFinite(endMs) ? endMs : startMs) - startMs) / 1000);
    const kwh = Math.max(0, Number(s.usageKwh) || 0);
    const storedCost = Number(s.cost ?? (s as { estimatedCost?: number }).estimatedCost);
    const hasStoredCost =
      Number.isFinite(storedCost) &&
      storedCost >= 0 &&
      (storedCost > 0 || kwh === 0);
    const cost = hasStoredCost ? storedCost : kwh * safeRate;

    if (startMs >= cutoff30d && startMs <= nowMs + MS_PER_DAY) {
      totalKwh30d += kwh;
      totalCost30d += cost;
      totalSessions30d += 1;
    }

    if (startMs >= cutoff7d && startMs <= nowMs + MS_PER_DAY) {
      totalKwh7d += kwh;
      totalCost7d += cost;
      totalSessions7d += 1;

      const dateKey = toManilaDateKey(startMs);
      activeDayKeys7d.add(dateKey);

      const bucket = bucketMap.get(dateKey);
      if (bucket) {
        bucket.kwh += kwh;
        bucket.cost += cost;
        bucket.sessionCount += 1;
      }

      const appId = s.applianceId || s.applianceName || "unknown";
      const existing = appAccMap.get(appId);
      const matchedProfile = applianceById.get(appId);
      const displayName = matchedProfile?.name || s.applianceName || "Appliance";

      if (existing) {
        existing.totalKwh7d += kwh;
        existing.totalCost7d += cost;
        existing.totalDurationSec7d += durationSec;
        existing.sessionCount7d += 1;
        existing.activeDayKeys.add(dateKey);
      } else {
        const daySet = new Set<string>([dateKey]);
        appAccMap.set(appId, {
          applianceId: appId,
          applianceName: displayName,
          totalKwh7d: kwh,
          totalCost7d: cost,
          totalDurationSec7d: durationSec,
          sessionCount7d: 1,
          activeDayKeys: daySet
        });
      }
    }
  }

  const applianceRollups: MeasuredApplianceSummary[] = Array.from(appAccMap.values())
    .map((acc) => {
      const days = Math.max(1, acc.activeDayKeys.size);
      const totalHours = acc.totalDurationSec7d / 3600;
      const rawAvgDailyHours = totalHours / days;
      return {
        applianceId: acc.applianceId,
        applianceName: acc.applianceName,
        totalKwh7d: acc.totalKwh7d,
        totalCost7d: acc.totalCost7d,
        totalDurationSec7d: acc.totalDurationSec7d,
        sessionCount7d: acc.sessionCount7d,
        activeDaysCount7d: acc.activeDayKeys.size,
        avgDailyHours: Math.min(24, Math.max(0.1, parseFloat(rawAvgDailyHours.toFixed(1))))
      };
    })
    .sort((a, b) => b.totalKwh7d - a.totalKwh7d);

  return {
    totalKwh7d,
    totalCost7d,
    totalSessions7d,
    totalKwh30d,
    totalCost30d,
    totalSessions30d,
    activeDays7d: activeDayKeys7d.size,
    dailyBuckets7d,
    applianceRollups
  };
}

export interface BillingCycleComparison {
  billingCycleDay: number;
  currentCycleLabel: string;
  previousCycleLabel: string;
  currentStartDateKey: string;
  currentEndDateKey: string;
  currentKwh: number;
  currentCost: number;
  currentSessions: number;
  previousKwh: number;
  previousCost: number;
  previousSessions: number;
  deltaKwh: number;
  deltaCost: number;
  deltaPct: number | null;
  daysElapsed: number;
  totalCycleDays: number;
  daysRemaining: number;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function sanitizeBillingCycleDay(day: unknown): number {
  const num = Number(day);
  if (!Number.isFinite(num)) return 1;
  return Math.min(28, Math.max(1, Math.round(num)));
}

function shiftYearMonth(year: number, month1To12: number, deltaMonths: number): { year: number; month: number } {
  const zeroMonth = year * 12 + (month1To12 - 1) + deltaMonths;
  const nextYear = Math.floor(zeroMonth / 12);
  const nextMonth = ((zeroMonth % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function makeManilaMidnightMs(year: number, month1To12: number, day: number): number {
  const mm = String(month1To12).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return Date.parse(`${year}-${mm}-${dd}T00:00:00+08:00`);
}

function formatDateKeyShort(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  return `${SHORT_MONTHS[monthIdx] ?? m[2]} ${day}`;
}

export function computeBillingCycleComparison(
  sessions: UsageSession[],
  rate: number,
  billingCycleDay: number = 1,
  nowMs: number = Date.now()
): BillingCycleComparison {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SOLECO_FALLBACK_RATE;
  const safeDay = sanitizeBillingCycleDay(billingCycleDay);
  const manilaTodayKey = toManilaDateKey(nowMs);
  const [yStr, mStr, dStr] = manilaTodayKey.split("-");
  const curYear = Number(yStr) || 2026;
  const curMonth = Number(mStr) || 1;
  const curDay = Number(dStr) || 1;

  const anchor = curDay >= safeDay ? { year: curYear, month: curMonth } : shiftYearMonth(curYear, curMonth, -1);
  const nextAnchor = shiftYearMonth(anchor.year, anchor.month, 1);
  const prevAnchor = shiftYearMonth(anchor.year, anchor.month, -1);

  const curStartMs = makeManilaMidnightMs(anchor.year, anchor.month, safeDay);
  const nextStartMs = makeManilaMidnightMs(nextAnchor.year, nextAnchor.month, safeDay);
  const prevStartMs = makeManilaMidnightMs(prevAnchor.year, prevAnchor.month, safeDay);

  const todayMidnightMs = makeManilaMidnightMs(curYear, curMonth, curDay);
  const totalCycleDays = Math.max(28, Math.round((nextStartMs - curStartMs) / MS_PER_DAY));
  const daysElapsed = Math.min(totalCycleDays, Math.max(1, Math.round((todayMidnightMs - curStartMs) / MS_PER_DAY) + 1));
  const daysRemaining = Math.max(0, totalCycleDays - daysElapsed);

  let currentKwh = 0;
  let currentCost = 0;
  let currentSessions = 0;
  let previousKwh = 0;
  let previousCost = 0;
  let previousSessions = 0;

  for (const s of sessions) {
    if (!s || isMicroBlipSession(s)) continue;
    const startMs = Date.parse(s.startedAt);
    if (!Number.isFinite(startMs)) continue;
    const kwh = Math.max(0, Number(s.usageKwh) || 0);
    const storedCost = Number(s.cost ?? (s as { estimatedCost?: number }).estimatedCost);
    const hasStoredCost =
      Number.isFinite(storedCost) &&
      storedCost >= 0 &&
      (storedCost > 0 || kwh === 0);
    const cost = hasStoredCost ? storedCost : kwh * safeRate;

    if (startMs >= curStartMs && startMs < nextStartMs) {
      currentKwh += kwh;
      currentCost += cost;
      currentSessions += 1;
    } else if (startMs >= prevStartMs && startMs < curStartMs) {
      previousKwh += kwh;
      previousCost += cost;
      previousSessions += 1;
    }
  }

  const deltaKwh = currentKwh - previousKwh;
  const deltaCost = currentCost - previousCost;
  const deltaPct = previousCost > 0.005 ? ((currentCost - previousCost) / previousCost) * 100 : null;

  const currentStartDateKey = toManilaDateKey(curStartMs + 12 * 3_600_000);
  const currentEndDateKey = toManilaDateKey(nextStartMs - 12 * 3_600_000);
  const prevStartDateKey = toManilaDateKey(prevStartMs + 12 * 3_600_000);
  const prevEndDateKey = toManilaDateKey(curStartMs - 12 * 3_600_000);

  return {
    billingCycleDay: safeDay,
    currentCycleLabel: `${formatDateKeyShort(currentStartDateKey)} – ${formatDateKeyShort(currentEndDateKey)}`,
    previousCycleLabel: `${formatDateKeyShort(prevStartDateKey)} – ${formatDateKeyShort(prevEndDateKey)}`,
    currentStartDateKey,
    currentEndDateKey,
    currentKwh,
    currentCost,
    currentSessions,
    previousKwh,
    previousCost,
    previousSessions,
    deltaKwh,
    deltaCost,
    deltaPct,
    daysElapsed,
    totalCycleDays,
    daysRemaining
  };
}
