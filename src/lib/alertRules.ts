import type { ApplianceRecord, UsageSession } from "../types/index.ts";

export interface AlertPreferences {
  highLoadWatts: number;
  budgetWarningEnabled: boolean;
  leftOnReminderHours: number;
  browserNotifyEnabled: boolean;
}

export const DEFAULT_ALERT_PREFS: AlertPreferences = {
  highLoadWatts: 1500,
  budgetWarningEnabled: true,
  leftOnReminderHours: 6,
  browserNotifyEnabled: false
};

export type AlertRuleKey =
  | "high_load_sustained"
  | "budget_80"
  | "budget_100"
  | `left_on:${string}`;

export interface TriggeredUsageAlert {
  key: AlertRuleKey;
  severity: "info" | "warn" | "danger";
  title: string;
  message: string;
}

export interface AlertEvaluationInput {
  isLive: boolean;
  isPaired: boolean;
  livePowerWatts: number;
  highLoadSustainedSinceMs: number | null;
  budgetPercent: number;
  monthlyBudget: number;
  effectiveMonthlyForecast: number;
  activeSessions: UsageSession[];
  appliances: ApplianceRecord[];
  prefs: AlertPreferences;
  nowMs?: number;
}

const SUSTAINED_HIGH_LOAD_MS = 30_000;

/**
 * Evaluates proactive household energy & safety alerts (sustained high draw,
 * monthly budget thresholds, and long-running active appliance reminders).
 */
export function evaluateUsageAlerts(input: AlertEvaluationInput): TriggeredUsageAlert[] {
  const nowMs = input.nowMs ?? Date.now();
  const alerts: TriggeredUsageAlert[] = [];
  const { prefs } = input;

  // 1. Sustained High-Load Watch (> threshold watts for >= 30s)
  if (
    input.isPaired &&
    input.isLive &&
    prefs.highLoadWatts > 0 &&
    input.livePowerWatts >= prefs.highLoadWatts &&
    input.highLoadSustainedSinceMs !== null &&
    nowMs - input.highLoadSustainedSinceMs >= SUSTAINED_HIGH_LOAD_MS
  ) {
    alerts.push({
      key: "high_load_sustained",
      severity: "danger",
      title: "High Power Draw Alert",
      message: `Live draw has stayed at ${input.livePowerWatts.toFixed(0)} W (above your ${prefs.highLoadWatts} W limit) for over 30 seconds.`
    });
  }

  // 2. Monthly Budget Threshold Warnings (80% approaching & 100% exceeded)
  if (prefs.budgetWarningEnabled && input.monthlyBudget > 0 && input.effectiveMonthlyForecast > 0) {
    if (input.budgetPercent >= 100) {
      alerts.push({
        key: "budget_100",
        severity: "danger",
        title: "Monthly Budget Exceeded",
        message: `Projected monthly bill (₱${input.effectiveMonthlyForecast.toFixed(0)}) is at ${input.budgetPercent}% of your ₱${input.monthlyBudget.toFixed(0)} budget.`
      });
    } else if (input.budgetPercent >= 80) {
      alerts.push({
        key: "budget_80",
        severity: "warn",
        title: "Approaching Monthly Budget",
        message: `Your projected bill has reached ${input.budgetPercent}% of your ₱${input.monthlyBudget.toFixed(0)} monthly target.`
      });
    }
  }

  // 3. Left-On Appliance Reminder (active continuous session > threshold hours)
  if (input.isPaired && prefs.leftOnReminderHours > 0 && input.activeSessions.length > 0) {
    const thresholdMs = prefs.leftOnReminderHours * 3_600_000;
    for (const s of input.activeSessions) {
      if (s.status !== "active") continue;
      const startMs = Date.parse(s.startedAt);
      if (!Number.isFinite(startMs)) continue;
      const elapsedMs = nowMs - startMs;
      if (elapsedMs >= thresholdMs) {
        const hrs = (elapsedMs / 3_600_000).toFixed(1);
        const appName =
          input.appliances.find((a) => a.id === s.applianceId)?.name ||
          s.applianceName ||
          "Appliance";
        alerts.push({
          key: `left_on:${s.sessionId}`,
          severity: "warn",
          title: `${appName} Still Running`,
          message: `${appName} has been running continuously for ${hrs} hours. Check if it can be turned off.`
        });
      }
    }
  }

  return alerts;
}
