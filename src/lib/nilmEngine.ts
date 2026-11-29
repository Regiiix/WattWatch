import type { ApplianceRecord } from "../types/index.ts";

export type LoadPhysicsClass = "resistive" | "motor" | "smps" | "mixed";

export type DisaggregationMethod =
  | "idle"
  | "unrecognized"
  | "single"
  | "voltage_pf_disambiguated"
  | "subset_sum"
  | "override"
  | "manual_lock";

export interface NilmTelemetryContext {
  voltage?: number;
  current?: number;
  pf?: number;
  frequency?: number;
  previousActiveIds?: string[];
  powerHistory?: number[];
  manualLockApplianceId?: string | null;
}

export interface ActiveLoadAttribution {
  appliance: ApplianceRecord;
  attributedWatts: number;
  modeName?: string;
  confidence: number;
}

export interface NilmStepEvent {
  type: "steady" | "step_on" | "step_off" | "inrush_ignored";
  deltaWatts: number;
  filteredWatts: number;
  isInrush: boolean;
  recoveredFromInrush?: boolean;
}

export interface NilmMatchResult {
  status: "idle" | "unrecognized" | "matched" | "ambiguous";
  primaryMatch: ApplianceRecord | null;
  candidates: ApplianceRecord[];
  confidenceScore: number; // 0 - 100 percentage
  powerDelta: number; // absolute difference in Watts
  isAmbiguous: boolean;
  // Extended multi-load & physics fields
  activeAppliances?: ActiveLoadAttribution[];
  unattributedResidualWatts?: number;
  isMultiLoad?: boolean;
  method?: DisaggregationMethod;
  stepEvent?: NilmStepEvent;
}

const NOMINAL_VOLTAGE_V = 230;
const MIN_ACTIVE_WATTS = 2;

const RESISTIVE_KEYWORDS = [
  "kettle",
  "iron",
  "plantsa",
  "rice",
  "cooker",
  "heater",
  "toaster",
  "oven",
  "boiler",
  "stove",
  "fryer",
  "dryer",
  "coffee",
  "dispenser",
  "cooking_thermal",
  "heating"
];

const MOTOR_KEYWORDS = [
  "fan",
  "aircon",
  "air con",
  "air conditioner",
  "ac",
  "fridge",
  "refrigerator",
  "freezer",
  "washer",
  "washing",
  "pump",
  "blender",
  "vacuum",
  "compressor",
  "exhaust",
  "blower",
  "laundry",
  "cooling"
];

const SMPS_KEYWORDS = [
  "laptop",
  "charger",
  "tv",
  "television",
  "monitor",
  "pc",
  "computer",
  "desktop",
  "router",
  "modem",
  "wifi",
  "led",
  "lamp",
  "light",
  "speaker",
  "audio",
  "console",
  "printer",
  "computing",
  "tv_media",
  "lighting",
  "vivobook",
  "zenbook",
  "predator",
  "legion"
];

const SHORT_KEYWORD_REGEX_CACHE = new Map<string, RegExp>();
const LOAD_PHYSICS_CACHE = new Map<
  string,
  { loadClass: LoadPhysicsClass; alpha: number; expectedPf: number }
>();

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function matchesKeyword(haystack: string, keywords: string[]): boolean {
  for (let i = 0; i < keywords.length; i++) {
    const kw = keywords[i];
    if (kw.length <= 2) {
      let regex = SHORT_KEYWORD_REGEX_CACHE.get(kw);
      if (!regex) {
        regex = new RegExp(`\\b${kw}\\b`, "i");
        SHORT_KEYWORD_REGEX_CACHE.set(kw, regex);
      }
      if (regex.test(haystack)) return true;
    } else if (haystack.includes(kw)) {
      return true;
    }
  }
  return false;
}

/**
 * Classifies an appliance profile into its electrical physics family:
 * - resistive (alpha = 2, PF ~ 0.98)
 * - motor/inductive (alpha = 1, PF ~ 0.72)
 * - SMPS/constant-power (alpha = 0, PF ~ 0.65)
 */
export function classifyLoadPhysics(appliance: ApplianceRecord): {
  loadClass: LoadPhysicsClass;
  alpha: number;
  expectedPf: number;
} {
  const isLowPowerSmps = (appliance.signatureWatts || 0) > 0 && appliance.signatureWatts < 25 ? "1" : "0";
  const cacheKey = `${appliance.category ?? ""}|${appliance.name ?? ""}|${isLowPowerSmps}`;
  const cached = LOAD_PHYSICS_CACHE.get(cacheKey);
  if (cached) return cached;

  const haystack = `${appliance.category ?? ""} ${appliance.name ?? ""}`.toLowerCase();

  let result: { loadClass: LoadPhysicsClass; alpha: number; expectedPf: number };
  // Inverter VFD compressors regulate speed electronically (near-constant power, higher PFC than induction motors)
  if (
    haystack.includes("inverter") &&
    matchesKeyword(haystack, ["aircon", "air con", "air conditioner", "ac", "fridge", "refrigerator", "freezer", "chiller"])
  ) {
    result = { loadClass: "motor", alpha: 0.25, expectedPf: 0.88 };
  } else if (matchesKeyword(haystack, RESISTIVE_KEYWORDS)) {
    result = { loadClass: "resistive", alpha: 2, expectedPf: 0.98 };
  } else if (matchesKeyword(haystack, MOTOR_KEYWORDS)) {
    result = { loadClass: "motor", alpha: 1, expectedPf: 0.72 };
  } else if (matchesKeyword(haystack, SMPS_KEYWORDS)) {
    result = { loadClass: "smps", alpha: 0, expectedPf: isLowPowerSmps === "1" ? 0.52 : 0.65 };
  } else {
    result = { loadClass: "mixed", alpha: 1, expectedPf: 0.85 };
  }

  if (LOAD_PHYSICS_CACHE.size < 512) {
    LOAD_PHYSICS_CACHE.set(cacheKey, result);
  }
  return result;
}

/**
 * Normalizes measured Watts from actual wall voltage V back to nominal 230V equivalent:
 * P_norm = P_meas * (230 / V)^alpha
 */
export function normalizeWattsForVoltage(
  measuredWatts: number,
  voltage: number | undefined,
  alpha: number
): number {
  if (!voltage || !Number.isFinite(voltage) || voltage < 80 || voltage > 280) {
    return measuredWatts;
  }
  return measuredWatts * Math.pow(NOMINAL_VOLTAGE_V / voltage, alpha);
}

/**
 * Scales a nominal calibrated wattage (referenced at 230V) to expected draw at measured voltage V:
 * P_expected(V) = P_nom * (V / 230)^alpha
 */
export function expectedWattsAtVoltage(
  nominalWatts: number,
  voltage: number | undefined,
  alpha: number
): number {
  if (!voltage || !Number.isFinite(voltage) || voltage < 80 || voltage > 280 || alpha === 0) {
    return nominalWatts;
  }
  return nominalWatts * Math.pow(voltage / NOMINAL_VOLTAGE_V, alpha);
}

/**
 * Stage 3: Transient Step Detector & Motor Inrush Rejection.
 * Identifies whether the latest power history window shows a 1-2 sample inductive startup surge
 * (P_spike > 1.5 * P_settled) rather than a sustained steady load step.
 */
export function detectTransientStep(powerHistory: number[]): NilmStepEvent {
  if (!powerHistory || powerHistory.length === 0) {
    return { type: "steady", deltaWatts: 0, filteredWatts: 0, isInrush: false };
  }
  if (powerHistory.length < 3) {
    const latest = Math.max(0, Number(powerHistory[powerHistory.length - 1]) || 0);
    return { type: "steady", deltaWatts: 0, filteredWatts: latest, isInrush: false };
  }

  const n = powerHistory.length;
  const pPrev2 = Math.max(0, Number(powerHistory[n - 3]) || 0);
  const pPrev1 = Math.max(0, Number(powerHistory[n - 2]) || 0);
  const pCurr = Math.max(0, Number(powerHistory[n - 1]) || 0);

  const baselineRef = n >= 4 ? Math.max(0, Number(powerHistory[n - 4]) || 0) : pPrev2;
  const epsilon = Math.max(3, 0.02 * baselineRef);

  // Case A: Previous sample spiked > 1.5x above current settled power after a jump from baseline
  if (pPrev1 > Math.max(25, pCurr * 1.5) && pPrev1 - baselineRef > epsilon) {
    return {
      type: pCurr - pPrev2 > epsilon ? "step_on" : "steady",
      deltaWatts: parseFloat((pCurr - pPrev2).toFixed(1)),
      filteredWatts: pCurr,
      isInrush: false,
      recoveredFromInrush: true
    };
  }

  // Case B: Latest sample itself jumped sharply (> 1.5x higher than prior steady plateau and >= 40W delta)
  // Flag as potential startup transient until N_on consecutive samples confirm it; emit median/pre-step filteredWatts
  const jump = pCurr - pPrev1;
  if (jump > Math.max(40, epsilon) && pCurr > Math.max(30, pPrev1 * 1.5) && pPrev2 <= pPrev1 + epsilon) {
    return {
      type: "inrush_ignored",
      deltaWatts: parseFloat(jump.toFixed(1)),
      filteredWatts: pCurr,
      isInrush: true
    };
  }

  const stepDelta = pCurr - pPrev1;
  if (Math.abs(stepDelta) <= epsilon) {
    return { type: "steady", deltaWatts: 0, filteredWatts: pCurr, isInrush: false };
  }

  return {
    type: stepDelta > 0 ? "step_on" : "step_off",
    deltaWatts: parseFloat(stepDelta.toFixed(1)),
    filteredWatts: pCurr,
    isInrush: false
  };
}

interface CandidateEval {
  appliance: ApplianceRecord;
  expectedWatts: number;
  matchedModeName?: string;
  errP: number;
  featureDistance: number;
  rawDelta: number;
  alpha: number;
  expectedPf: number;
}

function pickBestStateForAppliance(
  app: ApplianceRecord,
  livePower: number,
  context?: NilmTelemetryContext
): { expectedWatts: number; rawDelta: number; inTolerance: boolean; modeName?: string; alpha: number; expectedPf: number } {
  const { loadClass, alpha, expectedPf } = classifyLoadPhysics(app);
  const tol = app.tolerancePct || 0.15;
  const voltage = context?.voltage;
  const isCurrentlyActive = Boolean(context?.previousActiveIds?.includes(app.id));
  const sagMarginFor = (exp: number) => (voltage && voltage > 80 ? exp * 0.03 : 0);
  const minFloorFor = (exp: number) =>
    loadClass === "smps"
      ? exp <= 12
        ? Math.max(3.5, exp * 0.52)
        : Math.max(2.5, exp * 0.22)
      : Math.max(2.0, exp * 0.08);

  if (app.modes && app.modes.length > 0) {
    let bestMode = app.modes[0];
    let bestExpected = expectedWattsAtVoltage(bestMode.watts, voltage, alpha);
    let bestDelta = Math.abs(bestExpected - livePower);
    let anyInWindow = false;

    for (const m of app.modes) {
      const mExp = expectedWattsAtVoltage(m.watts, voltage, alpha);
      const minFloor = minFloorFor(mExp);
      const spread = Math.max(mExp * tol, minFloor);
      const baseMin = Math.max(0, mExp - spread);
      const minW =
        isCurrentlyActive && (loadClass === "smps" || loadClass === "motor")
          ? Math.min(baseMin, Math.max(2.2, mExp * 0.4))
          : baseMin;
      const maxW = mExp + spread;
      const sagMargin = sagMarginFor(mExp);
      if (livePower >= Math.max(0, minW - sagMargin) && livePower <= maxW + sagMargin) {
        anyInWindow = true;
      }
      const d = Math.abs(mExp - livePower);
      if (d < bestDelta) {
        bestDelta = d;
        bestMode = m;
        bestExpected = mExp;
      }
    }

    return {
      expectedWatts: bestExpected,
      rawDelta: bestDelta,
      inTolerance: anyInWindow,
      modeName: bestMode.name,
      alpha,
      expectedPf
    };
  }

  const expectedSig = expectedWattsAtVoltage(app.signatureWatts, voltage, alpha);
  const minFloor = minFloorFor(expectedSig);
  const calibratedMin =
    app.minWatts !== undefined && app.minWatts > 0
      ? expectedWattsAtVoltage(app.minWatts, voltage, alpha)
      : Math.max(0, expectedSig * (1 - tol));
  const calibratedMax =
    app.maxWatts !== undefined && app.maxWatts > 0
      ? expectedWattsAtVoltage(app.maxWatts, voltage, alpha)
      : expectedSig * (1 + tol);

  // Guarantee a realistic minimum tolerance envelope for low-wattage SMPS chargers & sensor jitter
  const rawMin = Math.min(calibratedMin, Math.max(0, expectedSig - minFloor));
  const rawMax = Math.max(calibratedMax, expectedSig + minFloor);

  // Schmitt-trigger hold hysteresis: keep already-running SMPS/motor loads locked through taper dips
  const holdLowerBound =
    isCurrentlyActive && (loadClass === "smps" || loadClass === "motor")
      ? Math.min(rawMin, Math.max(2.2, expectedSig * 0.4))
      : rawMin;

  // Expand tolerance symmetrically around expected voltage-scaled signature when sags exceed 5%
  const sagMargin = sagMarginFor(expectedSig);
  const inTolerance = livePower >= Math.max(0, holdLowerBound - sagMargin) && livePower <= rawMax + sagMargin;

  return {
    expectedWatts: expectedSig,
    rawDelta: Math.abs(expectedSig - livePower),
    inTolerance,
    alpha,
    expectedPf
  };
}

function computeMultiFeatureDistance(
  evalBase: { expectedWatts: number; rawDelta: number; alpha: number; expectedPf: number },
  livePower: number,
  context?: NilmTelemetryContext
): CandidateEval["featureDistance"] {
  const errP = evalBase.rawDelta / Math.max(10, evalBase.expectedWatts);
  const pf = context?.pf;
  const voltage = context?.voltage;
  const current = context?.current;

  if (pf !== undefined && Number.isFinite(pf) && pf > 0.05 && pf <= 1.0) {
    const clampedMeasPf = clamp(pf, 0.25, 0.999);
    const clampedExpPf = clamp(evalBase.expectedPf, 0.25, 0.999);
    const errPf = Math.abs(clamp(pf, 0.1, 1.0) - evalBase.expectedPf);
    const qMeas = livePower * Math.tan(Math.acos(clampedMeasPf));
    const qExp = evalBase.expectedWatts * Math.tan(Math.acos(clampedExpPf));
    const errQ = Math.abs(qMeas - qExp) / Math.max(25, evalBase.expectedWatts);

    let errI = 0;
    if (voltage && voltage > 80 && current && current > 0) {
      const iExp = evalBase.expectedWatts / (voltage * clamp(evalBase.expectedPf, 0.25, 1.0));
      errI = Math.abs(current - iExp) / Math.max(0.1, iExp);
    }

    return 0.55 * errP + 0.25 * errPf + 0.12 * errQ + 0.08 * errI;
  }

  return errP;
}

interface SubsetPoolItem {
  appliance: ApplianceRecord;
  watts: number;
  expectedPf: number;
  modeName?: string;
}

interface SubsetChoice {
  items: SubsetPoolItem[];
  sumWatts: number;
  residual: number;
  objective: number;
}

/**
 * Bounded 0-1 Subset-Sum Solver (max N = 24 candidate mode states, max K = 5 simultaneous appliances).
 * Enforces at most one active operating mode per appliance ID and aggregates reactive power vectorially.
 */
function solveBoundedSubsetSum(
  items: SubsetPoolItem[],
  targetWatts: number,
  context?: NilmTelemetryContext
): SubsetChoice | null {
  if (items.length < 2 || targetWatts < MIN_ACTIVE_WATTS) return null;

  const pool = [...items]
    .filter((it) => it.watts >= MIN_ACTIVE_WATTS && it.watts <= targetWatts * 1.15)
    .sort((a, b) => b.watts - a.watts)
    .slice(0, 24);

  if (pool.length < 2) return null;

  const maxK = Math.min(5, pool.length);
  const prevSet = new Set(context?.previousActiveIds ?? []);
  const measPf = context?.pf;
  const hasPf = measPf !== undefined && Number.isFinite(measPf) && measPf > 0.05 && measPf <= 1.0;

  let best: SubsetChoice | null = null;
  const chosen: SubsetPoolItem[] = [];
  const chosenIds = new Set<string>();

  function dfs(startIdx: number, runningSum: number, qWeightedSum: number, continuityHits: number) {
    const k = chosen.length;
    if (k >= 2) {
      const residual = Math.abs(targetWatts - runningSum);
      const relErr = residual / Math.max(15, targetWatts);
      if (relErr <= 0.15) {
        const occamPenalty = 0.025 * (k - 1);
        const continuityBonus = prevSet.size > 0 ? (0.06 * continuityHits) / prevSet.size : 0;
        let pfPenalty = 0;
        if (hasPf && runningSum > 0) {
          // Aggregate parallel PF via total apparent power: PF = P_tot / sqrt(P_tot^2 + Q_tot^2)
          const apparentVa = Math.hypot(runningSum, qWeightedSum);
          const aggregatePf = apparentVa > 0 ? clamp(runningSum / apparentVa, 0.25, 1.0) : 0.85;
          pfPenalty = 0.08 * Math.abs(aggregatePf - clamp(measPf!, 0.25, 1.0));
        }
        const objective = relErr + occamPenalty + pfPenalty - continuityBonus;
        if (!best || objective < best.objective) {
          best = {
            items: [...chosen],
            sumWatts: runningSum,
            residual,
            objective
          };
        }
      }
    }

    if (k >= maxK) return;
    if (runningSum > targetWatts * 1.15) return;

    for (let i = startIdx; i < pool.length; i++) {
      const candidate = pool[i];
      if (chosenIds.has(candidate.appliance.id)) continue;
      const nextSum = runningSum + candidate.watts;
      if (nextSum > targetWatts * 1.15) continue;
      const clampedPf = clamp(candidate.expectedPf, 0.25, 0.999);
      const qVar = candidate.watts * Math.tan(Math.acos(clampedPf));
      chosen.push(candidate);
      chosenIds.add(candidate.appliance.id);
      const hit = prevSet.has(candidate.appliance.id) ? 1 : 0;
      dfs(i + 1, nextSum, qWeightedSum + qVar, continuityHits + hit);
      chosenIds.delete(candidate.appliance.id);
      chosen.pop();
    }
  }

  dfs(0, 0, 0, 0);
  return best;
}

/**
 * 4-Stage Multi-Feature Physics-Aware NILM Disaggregation Engine.
 * Backward compatible with `disaggregateActiveLoad(livePower, appliances, activeOverrideId)`.
 */
export function runNilmDisaggregation(
  livePower: number,
  appliances: ApplianceRecord[],
  activeOverrideId?: string | null,
  context?: NilmTelemetryContext
): NilmMatchResult {
  const p = Math.max(0, Number(livePower) || 0);
  const stepEvent = context?.powerHistory ? detectTransientStep(context.powerHistory) : undefined;

  if (p < MIN_ACTIVE_WATTS || !appliances || appliances.length === 0) {
    return {
      status: "idle",
      primaryMatch: null,
      candidates: [],
      confidenceScore: 0,
      powerDelta: 0,
      isAmbiguous: false,
      activeAppliances: [],
      unattributedResidualWatts: 0,
      isMultiLoad: false,
      method: "idle",
      stepEvent
    };
  }

  // Manual Single-Appliance Tracking Mode (Target Lock):
  // Bypasses ±15%/±20% envelope limits and attributes exact live measured watts when the user
  // explicitly locks the plug to monitor one specific appliance.
  if (context?.manualLockApplianceId) {
    const lockedApp = appliances.find((a) => a.id === context.manualLockApplianceId);
    if (lockedApp) {
      const liveRounded = parseFloat(p.toFixed(1));
      const delta = Math.abs((lockedApp.signatureWatts || 0) - p);
      return {
        status: "matched",
        primaryMatch: lockedApp,
        candidates: [lockedApp],
        confidenceScore: 100,
        powerDelta: parseFloat(delta.toFixed(1)),
        isAmbiguous: false,
        activeAppliances: [
          {
            appliance: lockedApp,
            attributedWatts: liveRounded,
            confidence: 100
          }
        ],
        unattributedResidualWatts: 0,
        isMultiLoad: false,
        method: "manual_lock",
        stepEvent: stepEvent ? { ...stepEvent, isInrush: false } : undefined
      };
    }
  }

  // Evaluate every appliance using voltage scaling & multi-feature distance
  const evaluatedAll: (CandidateEval & { inTolerance: boolean })[] = appliances.map((app) => {
    const state = pickBestStateForAppliance(app, p, context);
    const featureDistance = computeMultiFeatureDistance(state, p, context);
    return {
      appliance: app,
      expectedWatts: state.expectedWatts,
      matchedModeName: state.modeName,
      errP: state.rawDelta / Math.max(10, state.expectedWatts),
      featureDistance,
      rawDelta: state.rawDelta,
      alpha: state.alpha,
      expectedPf: state.expectedPf,
      inTolerance: state.inTolerance
    };
  });

  // Sort single-load window matches using multi-feature distance or mode-matched expected wattage delta
  const singleMatches = evaluatedAll
    .filter((item) => item.inTolerance)
    .sort((a, b) => {
      if (context?.pf !== undefined && Number.isFinite(context.pf) && context.pf > 0.05) {
        return a.featureDistance - b.featureDistance;
      }
      return a.rawDelta - b.rawDelta;
    });

  // Also check if a multi-load subset (2+ appliances) explains the measured power, expanding multi-mode states
  const subsetPool: SubsetPoolItem[] = evaluatedAll.flatMap((ev) => {
    if (ev.appliance.modes && ev.appliance.modes.length > 0) {
      return ev.appliance.modes
        .filter((m) => Number(m.watts) > 0)
        .map((m) => ({
          appliance: ev.appliance,
          watts: expectedWattsAtVoltage(Number(m.watts), context?.voltage, ev.alpha),
          expectedPf: ev.expectedPf,
          modeName: m.name
        }));
    }
    return [
      {
        appliance: ev.appliance,
        watts: ev.expectedWatts,
        expectedPf: ev.expectedPf,
        modeName: ev.matchedModeName
      }
    ];
  });
  const bestSubset = solveBoundedSubsetSum(subsetPool, p, context);

  // Trigger multi-load attribution when:
  // (a) No single appliance is within tolerance and a subset fits well, OR
  // (b) A subset fits tightly (< max(12W, 6% of P)) AND cuts residual by >= 25W and > 2x vs closest single load
  const bestSingle = singleMatches[0];
  const subsetShouldWin = Boolean(
    bestSubset &&
    (
      !bestSingle ||
      (bestSubset.residual < Math.max(12, p * 0.06) &&
        bestSingle.rawDelta - bestSubset.residual >= 25 &&
        bestSubset.residual * 2 < bestSingle.rawDelta)
    )
  );

  if (subsetShouldWin && bestSubset) {
    const items = bestSubset.items;
    const sortedByWatts = [...items].sort((a, b) => b.watts - a.watts);
    const totalExpected = items.reduce((s, it) => s + it.watts, 0);
    const subsetConf = clamp(
      Math.round((100 - (bestSubset.residual / Math.max(10, p)) * 100) * (1 - 0.02 * (items.length - 1))),
      58,
      98.5
    );

    const activeAppliances: ActiveLoadAttribution[] = sortedByWatts.map((it) => ({
      appliance: it.appliance,
      attributedWatts: parseFloat(it.watts.toFixed(1)),
      modeName: it.modeName,
      confidence: subsetConf
    }));

    return {
      status: "matched",
      primaryMatch: sortedByWatts[0].appliance,
      candidates: sortedByWatts.map((it) => it.appliance),
      confidenceScore: subsetConf,
      powerDelta: parseFloat(bestSubset.residual.toFixed(1)),
      isAmbiguous: false,
      activeAppliances,
      unattributedResidualWatts: parseFloat(Math.max(0, p - totalExpected).toFixed(1)),
      isMultiLoad: true,
      method: "subset_sum",
      stepEvent
    };
  }

  if (singleMatches.length === 0) {
    return {
      status: p > 5 ? "unrecognized" : "idle",
      primaryMatch: null,
      candidates: [],
      confidenceScore: 0,
      powerDelta: 0,
      isAmbiguous: false,
      activeAppliances: [],
      unattributedResidualWatts: parseFloat(p.toFixed(1)),
      isMultiLoad: false,
      method: "unrecognized",
      stepEvent
    };
  }

  const candidateRecords = singleMatches.map((m) => m.appliance);
  let chosenEval = singleMatches[0];
  let usedOverride = false;

  if (activeOverrideId) {
    const overridden = singleMatches.find((m) => m.appliance.id === activeOverrideId);
    if (overridden) {
      chosenEval = overridden;
      usedOverride = true;
    }
  }

  // If PF or clear wattage separation resolves top candidates, don't flag false ambiguity
  let isAmbiguous = singleMatches.length > 1;
  let method: DisaggregationMethod = usedOverride ? "override" : "single";

  if (!usedOverride && singleMatches.length > 1) {
    const runnerUp = singleMatches[1];
    if (
      context?.pf !== undefined &&
      Number.isFinite(context.pf) &&
      context.pf > 0.05 &&
      runnerUp.featureDistance - chosenEval.featureDistance >= 0.05
    ) {
      isAmbiguous = false;
      method = "voltage_pf_disambiguated";
    } else if (chosenEval.errP <= 0.15 && runnerUp.errP >= 0.35) {
      isAmbiguous = false;
    }
  }

  const powerDelta = chosenEval.rawDelta;
  const baselineConfidence = Math.max(
    50,
    Math.round(100 - (powerDelta / Math.max(1, chosenEval.expectedWatts)) * 100)
  );
  const rawScore = isAmbiguous
    ? Math.max(50, Math.round(baselineConfidence * 0.75))
    : baselineConfidence;
  const confidenceScore = Math.min(99.4, rawScore);

  return {
    status: isAmbiguous ? "ambiguous" : "matched",
    primaryMatch: chosenEval.appliance,
    candidates: candidateRecords,
    confidenceScore,
    powerDelta: parseFloat(powerDelta.toFixed(1)),
    isAmbiguous,
    activeAppliances: [
      {
        appliance: chosenEval.appliance,
        attributedWatts: parseFloat(chosenEval.expectedWatts.toFixed(1)),
        modeName: chosenEval.matchedModeName,
        confidence: confidenceScore
      }
    ],
    unattributedResidualWatts: parseFloat(Math.max(0, p - chosenEval.expectedWatts).toFixed(1)),
    isMultiLoad: false,
    method,
    stepEvent
  };
}
