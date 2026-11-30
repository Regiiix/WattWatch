import type { ApplianceRecord } from "../types/index.ts";
import { DEFAULT_SOLECO_FALLBACK_RATE } from "./solecoTariff.ts";
import {
  runNilmDisaggregation,
  type NilmMatchResult,
  type NilmTelemetryContext,
  type ActiveLoadAttribution,
  type NilmStepEvent,
  type DisaggregationMethod
} from "./nilmEngine.ts";

export interface NormalizedReading {
  applianceId: string;
  applianceName: string;
  voltage: number;
  current: number;
  power: number;
  energy: number;
  powerFactor: number;
}

export interface DeviceRecord {
  id?: string;
  name?: string;
  applianceName?: string;
  averageWatts?: number;
  powerWatts?: number;
  watts?: number;
  usageHours?: number;
  dailyHours?: number;
  monthlyKwh?: number;
  monthlyCost?: number;
}

export const normalizeReading = (
  raw: Record<string, unknown> | null | undefined
): NormalizedReading | null => {
  if (!raw || typeof raw !== "object") return null;
  const num = (v: unknown, fallback = 0): number => {
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  const applianceId =
    str(raw.applianceId) ||
    str(raw.appliance_id) ||
    str(raw.deviceId) ||
    str(raw.device_id) ||
    str(raw.loadId) ||
    str(raw.load_id) ||
    "";
  const applianceName =
    str(raw.applianceName) ||
    str(raw.appliance_name) ||
    str(raw.name) ||
    "";
  const voltage = num(raw.voltage ?? raw.voltageV ?? raw.V);
  const current = num(raw.current ?? raw.currentA ?? raw.I);
  const power = num(raw.power ?? raw.powerW ?? raw.P);
  const energy = num(raw.energy ?? raw.energyKwh ?? raw.E);
  const powerFactor = num(raw.powerFactor ?? raw.pf ?? raw.PF);

  return {
    applianceId,
    applianceName,
    voltage,
    current,
    power,
    energy,
    powerFactor
  };
};

export const formatCurrency = (value: number): string =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
    .format(Number(value) || 0)
    .replace(/^₱\s?/, "₱ ");

export const getCorrectedCalibrationWatts = (
  averageWatts: number,
  baselineWatts = 0
): number => {
  const net = Math.max(0, (Number(averageWatts) || 0) - (Number(baselineWatts) || 0));
  return parseFloat(net.toFixed(2));
};

export const getCalibrationQuality = (
  sampleCount: number,
  durationSeconds: number,
  _mode: string
): "No data" | "High" | "Medium" | "Limited" => {
  if (!sampleCount || sampleCount <= 0) return "No data";
  if (durationSeconds >= 60 && sampleCount >= 20) return "High";
  if (durationSeconds >= 30 && sampleCount >= 10) return "Medium";
  return "Limited";
};

export const calculateMonthlyEnergyKwh = (watts: number, hours = 1): number =>
  (Math.max(0, Number(watts) || 0) * Math.max(0, Number(hours) || 0) * 30) / 1000;

export const calculateWeightedMonthlyEnergyKwh = (
  modes: { watts: number; dailyHours?: number }[]
): number => {
  if (!modes || modes.length === 0) return 0;
  const totalDailyWattHours = modes.reduce(
    (sum, m) => sum + Math.max(0, Number(m.watts) || 0) * Math.max(0, Number(m.dailyHours) || 0),
    0
  );
  return (totalDailyWattHours * 30) / 1000;
};

export const calculateMonthlyCost = (kwh: number, rate = DEFAULT_SOLECO_FALLBACK_RATE): number =>
  Math.max(0, Number(kwh) || 0) * Math.max(0, Number(rate) || 0);

/**
 * Computes effective daily kWh for an appliance, honoring multi-mode profiles (`modes[]`)
 * when present so Dashboard, Energy Analysis, Alerts, and Appliances Table agree.
 */
export const getEffectiveDailyKwh = (
  app: Pick<ApplianceRecord, "signatureWatts" | "dailyHours" | "modes">
): number => {
  if (app.modes && app.modes.length > 0) {
    const sumModeHours = app.modes.reduce(
      (acc, m) => acc + Math.max(0, Number(m.dailyHours) || 0),
      0
    );
    if (sumModeHours > 0) {
      return app.modes.reduce(
        (sum, m) =>
          sum + (Math.max(0, Number(m.watts) || 0) * Math.max(0, Number(m.dailyHours) || 0)) / 1000,
        0
      );
    }
    const fallbackH = Math.max(0, Number(app.dailyHours ?? 4) || 0);
    const avgWatts =
      app.modes.reduce((sum, m) => sum + Math.max(0, Number(m.watts) || 0), 0) / app.modes.length;
    return (avgWatts * fallbackH) / 1000;
  }
  const w = Math.max(0, Number(app.signatureWatts) || 0);
  const h = Math.max(0, Number(app.dailyHours ?? 4) || 0);
  return (w * h) / 1000;
};

export const getEffectiveMonthlyKwh = (
  app: Pick<ApplianceRecord, "signatureWatts" | "dailyHours" | "modes">
): number => getEffectiveDailyKwh(app) * 30;

export const getEffectiveMonthlyCost = (
  app: Pick<ApplianceRecord, "signatureWatts" | "dailyHours" | "modes">,
  rate = DEFAULT_SOLECO_FALLBACK_RATE
): number => calculateMonthlyCost(getEffectiveMonthlyKwh(app), rate);

export const getEffectiveWeightedWatts = (
  app: Pick<ApplianceRecord, "signatureWatts" | "dailyHours" | "modes">
): number => {
  if (app.modes && app.modes.length > 0) {
    const sumModeHours = app.modes.reduce(
      (acc, m) => acc + Math.max(0, Number(m.dailyHours) || 0),
      0
    );
    if (sumModeHours > 0) {
      const wh = app.modes.reduce(
        (sum, m) =>
          sum + Math.max(0, Number(m.watts) || 0) * Math.max(0, Number(m.dailyHours) || 0),
        0
      );
      return wh / sumModeHours;
    }
    return app.modes.reduce((sum, m) => sum + Math.max(0, Number(m.watts) || 0), 0) / app.modes.length;
  }
  return Math.max(0, Number(app.signatureWatts) || 0);
};

export const getEffectiveDailyHours = (
  app: Pick<ApplianceRecord, "dailyHours" | "modes">
): number => {
  if (app.modes && app.modes.length > 0) {
    const sumModeHours = app.modes.reduce(
      (acc, m) => acc + Math.max(0, Number(m.dailyHours) || 0),
      0
    );
    if (sumModeHours > 0) return sumModeHours;
  }
  return Math.max(0, Number(app.dailyHours ?? 4) || 0);
};

export interface ModeScenarioDetail {
  name: string;
  watts: number;
  dailyHours: number;
  hourlyCost: number;
  dailyCost: number;
  monthlyCost: number;
}

export interface ApplianceModeScenarios {
  hasModes: boolean;
  totalDailyHours: number;
  effectiveWeightedWatts: number;
  weightedMonthlyCost: number;
  weightedDailyCost: number;
  lowMode: ModeScenarioDetail | null;
  highMode: ModeScenarioDetail | null;
  monthlySavingsDelta: number;
  dailySavingsDelta: number;
  hourlySavingsDelta: number;
  modes: ModeScenarioDetail[];
}

export const calculateApplianceModeScenarios = (
  modes: { name: string; watts: number; dailyHours?: number }[] | undefined | null,
  fallbackHours = 4,
  rate = DEFAULT_SOLECO_FALLBACK_RATE
): ApplianceModeScenarios => {
  if (!modes || modes.length === 0) {
    return {
      hasModes: false,
      totalDailyHours: fallbackHours,
      effectiveWeightedWatts: 0,
      weightedMonthlyCost: 0,
      weightedDailyCost: 0,
      lowMode: null,
      highMode: null,
      monthlySavingsDelta: 0,
      dailySavingsDelta: 0,
      hourlySavingsDelta: 0,
      modes: []
    };
  }

  // Calculate total hours across modes, or fallback
  const sumModeHours = modes.reduce((acc, m) => acc + (Number(m.dailyHours) || 0), 0);
  const totalDailyHours = sumModeHours > 0 ? sumModeHours : Math.max(0.1, fallbackHours);

  // Sort modes by wattage ascending (lowest to highest)
  const sortedModes = [...modes].sort((a, b) => (Number(a.watts) || 0) - (Number(b.watts) || 0));

  const modeDetails: ModeScenarioDetail[] = sortedModes.map((m) => {
    const w = Math.max(0, Number(m.watts) || 0);
    const assignedHours = Number(m.dailyHours) > 0 ? Number(m.dailyHours) : totalDailyHours / modes.length;
    const hourlyCost = (w / 1000) * rate;
    const scenarioDailyCost = (w * totalDailyHours * rate) / 1000;
    const scenarioMonthlyCost = scenarioDailyCost * 30;

    return {
      name: m.name || "Mode",
      watts: w,
      dailyHours: assignedHours,
      hourlyCost,
      dailyCost: scenarioDailyCost,
      monthlyCost: scenarioMonthlyCost
    };
  });

  const lowMode = modeDetails[0] || null;
  const highMode = modeDetails[modeDetails.length - 1] || null;

  const totalDailyWattHours = modes.reduce(
    (sum, m) => sum + Math.max(0, Number(m.watts) || 0) * Math.max(0, Number(m.dailyHours) || 0),
    0
  );
  const weightedMonthlyKwh = (totalDailyWattHours * 30) / 1000;
  const weightedMonthlyCost = weightedMonthlyKwh * rate;
  const weightedDailyCost = (totalDailyWattHours * rate) / 1000;
  const effectiveWeightedWatts = totalDailyHours > 0 ? totalDailyWattHours / totalDailyHours : 0;

  const monthlySavingsDelta =
    highMode && lowMode ? Math.max(0, highMode.monthlyCost - lowMode.monthlyCost) : 0;
  const dailySavingsDelta =
    highMode && lowMode ? Math.max(0, highMode.dailyCost - lowMode.dailyCost) : 0;
  const hourlySavingsDelta =
    highMode && lowMode ? Math.max(0, highMode.hourlyCost - lowMode.hourlyCost) : 0;

  return {
    hasModes: modes.length > 1,
    totalDailyHours,
    effectiveWeightedWatts,
    weightedMonthlyCost,
    weightedDailyCost,
    lowMode,
    highMode,
    monthlySavingsDelta,
    dailySavingsDelta,
    hourlySavingsDelta,
    modes: modeDetails
  };
};

export const estimateDeviceMonthlyUsage = (
  record: DeviceRecord,
  currentRate = DEFAULT_SOLECO_FALLBACK_RATE
): { monthlyKwh: number; monthlyCost: number } => {
  if (
    typeof record?.monthlyKwh === "number" &&
    Number.isFinite(record.monthlyKwh) &&
    record.monthlyKwh >= 0
  ) {
    const monthlyKwh = record.monthlyKwh;
    const monthlyCost =
      typeof record.monthlyCost === "number" && Number.isFinite(record.monthlyCost)
        ? record.monthlyCost
        : monthlyKwh * currentRate;
    return { monthlyKwh, monthlyCost };
  }

  const watts = Math.max(
    0,
    Number(record?.averageWatts ?? record?.powerWatts ?? record?.watts ?? 0) || 0
  );
  const hours = Math.max(
    0,
    Number(record?.usageHours ?? record?.dailyHours ?? 1) || 1
  );
  const monthlyKwh = (watts * hours * 30) / 1000;
  const monthlyCost = monthlyKwh * currentRate;
  return { monthlyKwh, monthlyCost };
};

export const getManilaDateKey = (offsetDays = 0): string => {
  const d = new Date(Date.now() - offsetDays * 86400000);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

/**
 * WattWatch Hardware Limits for Smart Plug & Extension Cord Setup
 * (Based on 10A 240V Extension Cord, 18 AWG PZEM Voltage Sensing & WAGO 221 Splicing Specifications)
 */
export const HARDWARE_SAFE_LIMIT_WATTS = 1500;
export const HARDWARE_CAUTION_LIMIT_WATTS = 1800;
export const HARDWARE_CRITICAL_LIMIT_WATTS = 2200;
export const HARDWARE_PROHIBITED_LIMIT_WATTS = 2400;

export interface ApplianceSafetyAssessment {
  tier: "safe" | "caution" | "prohibited";
  level: "info" | "warning" | "danger";
  title: string;
  message: string;
  badge: string;
  requiresAcknowledgment: boolean;
  maxWatts: number;
}

export const getApplianceSafetyRisk = (
  watts: number,
  name = ""
): ApplianceSafetyAssessment => {
  const normalizedWatts = Math.max(0, Number(watts) || 0);
  const normalizedName = (name || "").toLowerCase().trim();

  // Known dangerous appliance keywords that draw high continuous or inrush current
  const dangerousKeywords = [
    "kettle", "water heater", "heater", "iron", "steamer",
    "aircon", "air conditioner", "air fryer", "fryer", "induction",
    "hot plate", "stove", "oven", "hair dryer", "heat gun", "microwave"
  ];
  const isHighRiskName = dangerousKeywords.some((kw) => normalizedName.includes(kw));

  if (normalizedWatts >= HARDWARE_PROHIBITED_LIMIT_WATTS || (isHighRiskName && normalizedWatts >= HARDWARE_CRITICAL_LIMIT_WATTS)) {
    return {
      tier: "prohibited",
      level: "danger",
      title: "Prohibited High Load (Extension Cord Overload)",
      message: `At ${normalizedWatts.toFixed(0)} W, load current exceeds 10 A (~${(normalizedWatts / 230).toFixed(1)} A). This exceeds the maximum manufacturer rating of your 10A 240V extension cord. Ensure all junctions use genuine WAGO 221 lever nuts. Keep testing time strictly under 15 seconds.`,
      badge: "Cord Overload (≥2400W)",
      requiresAcknowledgment: true,
      maxWatts: normalizedWatts
    };
  }

  if (normalizedWatts >= HARDWARE_CAUTION_LIMIT_WATTS || (isHighRiskName && normalizedWatts >= 1500)) {
    return {
      tier: "caution",
      level: "warning",
      title: "High Load Caution (Approaching 10A Limit)",
      message: `At ${normalizedWatts.toFixed(0)} W, load current is ~${(normalizedWatts / 230).toFixed(1)} A. Operating above 1,800 W approaches the 80% continuous safety limit (8 A) of your 10A extension cord. Inspect plug contacts periodically to ensure they remain secure and cool.`,
      badge: "High Load Caution (≥1800W)",
      requiresAcknowledgment: false,
      maxWatts: normalizedWatts
    };
  }

  return {
    tier: "safe",
    level: "info",
    title: "Safe Load for 10A Setup",
    message: `At ${normalizedWatts.toFixed(0)} W (~${(normalizedWatts / 230).toFixed(1)} A), current draw is well within the 10A continuous rating of your extension cord and 18 AWG PZEM voltage connection. Wires and junctions will remain cool.`,
    badge: "Safe Load (<1800W)",
    requiresAcknowledgment: false,
    maxWatts: normalizedWatts
  };
};

/**
 * NILM Active Load Disaggregation Engine
 * Re-exports physics-aware multi-feature disaggregation from nilmEngine.ts
 * while preserving the public disaggregateActiveLoad contract.
 */
export type {
  NilmMatchResult,
  NilmTelemetryContext,
  ActiveLoadAttribution,
  NilmStepEvent,
  DisaggregationMethod
};

export function disaggregateActiveLoad(
  livePower: number,
  appliances: ApplianceRecord[],
  activeOverrideId?: string | null,
  telemetryContext?: NilmTelemetryContext
): NilmMatchResult {
  return runNilmDisaggregation(livePower, appliances, activeOverrideId, telemetryContext);
}
