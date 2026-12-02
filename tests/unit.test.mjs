import assert from "node:assert/strict";
import {
  normalizeReading,
  formatCurrency,
  getCorrectedCalibrationWatts,
  getCalibrationQuality,
  estimateDeviceMonthlyUsage,
  calculateWeightedMonthlyEnergyKwh,
  getEffectiveDailyKwh,
  getEffectiveMonthlyCost,
  HARDWARE_SAFE_LIMIT_WATTS,
  HARDWARE_CAUTION_LIMIT_WATTS,
  HARDWARE_CRITICAL_LIMIT_WATTS,
  HARDWARE_PROHIBITED_LIMIT_WATTS,
  getApplianceSafetyRisk,
  disaggregateActiveLoad,
  calculateApplianceModeScenarios
} from "../src/lib/calculations.ts";
import {
  getApplianceCategory,
  calculateCombinedAppliances,
  generateComboSavingTips,
  getSingleApplianceSavingTips
} from "../src/lib/applianceCombos.ts";

import {
  findTestingGuide,
  APPLIANCE_TESTING_GUIDES
} from "../src/lib/applianceTestingGuide.ts";
import {
  detectOfflineEnergyLog,
  detectOfflineEnergyLogsFromSamples,
  formatOfflineDuration
} from "../src/lib/offlineLogs.ts";
import {
  computeClientOwnerToken,
  resolvePresenceOwnership
} from "../src/lib/devicePresence.ts";
import {
  sanitizeEmail,
  mapAuthError,
  evaluatePasswordStrength,
  performEmailSignUp,
  isRegistrationInProgress
} from "../src/lib/authHelpers.ts";
import {
  mapCloudDeviceRow,
  toCloudDeviceRow,
  mergeCloudAppliances,
  applyRealtimeDeviceEvent
} from "../src/lib/applianceSync.ts";
import { aggregateSessionAnalytics } from "../src/lib/sessionAnalytics.ts";
import { reconcileTelemetrySamplesIntoSessions } from "../src/lib/sessionReconciler.ts";
import { evaluateUsageAlerts, DEFAULT_ALERT_PREFS } from "../src/lib/alertRules.ts";

assert.equal(formatCurrency(12.5), "₱ 12.50");
assert.deepEqual(
  JSON.parse(
    JSON.stringify(
      normalizeReading({
        voltageV: "230",
        currentA: 1.2,
        powerW: "276",
        energyKwh: 0.04,
        pf: 0.91,
        device_id: "plug-1"
      })
    )
  ),
  {
    applianceId: "plug-1",
    applianceName: "",
    voltage: 230,
    current: 1.2,
    power: 276,
    energy: 0.04,
    powerFactor: 0.91
  }
);
assert.equal(normalizeReading(null), null);
assert.deepEqual(
  JSON.parse(JSON.stringify(estimateDeviceMonthlyUsage({ averageWatts: 100, usageHours: 2 }))),
  {
    monthlyKwh: 6,
    monthlyCost: 6 * 17.6336
  }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(estimateDeviceMonthlyUsage({ monthlyKwh: 4, monthlyCost: 50 }))),
  {
    monthlyKwh: 4,
    monthlyCost: 50
  }
);
assert.equal(estimateDeviceMonthlyUsage({ averageWatts: -100, usageHours: 2 }).monthlyKwh, 0);
assert.equal(getCalibrationQuality(0, 60, "variable"), "No data");
assert.equal(getCalibrationQuality(20, 60, "variable"), "High");
assert.equal(getCalibrationQuality(10, 30, "constant"), "Medium");
assert.equal(getCalibrationQuality(5, 10, "constant"), "Limited");
assert.equal(getCorrectedCalibrationWatts(-4), 0);
assert.equal(getCorrectedCalibrationWatts(125.4), 125.4);
assert.equal(getCorrectedCalibrationWatts(125.4, 5.4), 120);
assert.equal(getCorrectedCalibrationWatts(1.41, 1.4), 0.01);
assert.equal(getCorrectedCalibrationWatts(1.5, 2.0), 0);

// Multi-speed / mode calculations test
const fanModes = [
  { name: "Speed 1 (Low)", watts: 38, dailyHours: 18 },
  { name: "Speed 3 (High)", watts: 54, dailyHours: 6 }
];
const modeScenarios = calculateApplianceModeScenarios(fanModes, 24, 14.83);
assert.equal(modeScenarios.hasModes, true);
assert.equal(modeScenarios.totalDailyHours, 24);
assert.equal(modeScenarios.lowMode?.name, "Speed 1 (Low)");
assert.equal(modeScenarios.highMode?.name, "Speed 3 (High)");
assert.equal(modeScenarios.effectiveWeightedWatts, 42); // (38*18 + 54*6) / 24 = 1008 / 24 = 42
assert.ok(modeScenarios.monthlySavingsDelta > 170 && modeScenarios.monthlySavingsDelta < 172);
assert.ok(modeScenarios.lowMode.monthlyCost < modeScenarios.weightedMonthlyCost);
assert.ok(modeScenarios.highMode.monthlyCost > modeScenarios.weightedMonthlyCost);

// --- Combined Appliances & Combo Synergy Tips Unit Tests ---
assert.equal(getApplianceCategory("Phone Charger"), "charger");
assert.equal(getApplianceCategory("Laptop Charger"), "computing");
assert.equal(getApplianceCategory("Xiaomi Sound Party Speaker Charger"), "tv_media");
assert.equal(getApplianceCategory("Living Room Electric Fan"), "fan");
assert.equal(getApplianceCategory("Split-type Air Conditioner"), "ac");
assert.equal(getApplianceCategory("Kitchen Refrigerator"), "refrigerator");
assert.equal(getApplianceCategory("Electric Kettle"), "cooking_thermal");

// Test combination 1: Laptop + Phone Charger (User's primary example)
const sampleLaptop = {
  id: "app-laptop",
  name: "Laptop Charger",
  signatureWatts: 65,
  baselineWatts: 1.5,
  minWatts: 50,
  maxWatts: 70,
  monthlyCap: 0,
  dailyHours: 8,
  tolerancePct: 0.2,
  calibratedAt: new Date().toISOString()
};
const samplePhone = {
  id: "app-phone",
  name: "Phone Charger",
  signatureWatts: 18,
  baselineWatts: 1.5,
  minWatts: 10,
  maxWatts: 20,
  monthlyCap: 0,
  dailyHours: 2.5,
  tolerancePct: 0.2,
  calibratedAt: new Date().toISOString()
};

const laptopPhoneSummary = calculateCombinedAppliances([sampleLaptop, samplePhone], 14.83);
assert.equal(laptopPhoneSummary.totalWatts, 83);
assert.ok(laptopPhoneSummary.dailyCost > 0);
assert.ok(laptopPhoneSummary.monthlyCost > 0);
assert.ok(laptopPhoneSummary.annualCost > laptopPhoneSummary.monthlyCost);

// Verify vampire load tip exists for Laptop + Phone Charger
const laptopPhoneTips = generateComboSavingTips([sampleLaptop, samplePhone], 14.83);
const vampireTip = laptopPhoneTips.find((t) => t.category === "phantom_vampire_load");
assert.ok(vampireTip, "Should generate phantom_vampire_load tip for Laptop + Phone combo");
assert.match(vampireTip.title, /Wasted Power.*Chargers/i);

// Test combination 2: Air Conditioner + Electric Fan (Thermostat synergy)
const sampleAC = {
  id: "app-ac",
  name: "Air Conditioner",
  signatureWatts: 1100,
  baselineWatts: 2.0,
  minWatts: 800,
  maxWatts: 1400,
  monthlyCap: 0,
  dailyHours: 8,
  tolerancePct: 0.2,
  calibratedAt: new Date().toISOString()
};
const sampleFan = {
  id: "app-fan",
  name: "Electric Fan",
  signatureWatts: 60,
  baselineWatts: 2.0,
  minWatts: 40,
  maxWatts: 70,
  monthlyCap: 0,
  dailyHours: 8,
  tolerancePct: 0.2,
  calibratedAt: new Date().toISOString()
};
const acFanTips = generateComboSavingTips([sampleAC, sampleFan], 14.83);
const acFanTip = acFanTips.find((t) => t.category === "airflow_thermostat_convection");
assert.ok(acFanTip, "Should generate airflow_thermostat_convection tip for AC + Fan combo");
assert.match(acFanTip.title, /Fan Airflow & Raise AC/i);

// Test calculateWeightedMonthlyEnergyKwh for multi-state duty cycles (e.g. Laptop 25W for 6h + 95W for 2h)
const weightedKwh = calculateWeightedMonthlyEnergyKwh([
  { watts: 25, dailyHours: 6 },
  { watts: 95, dailyHours: 2 }
]);
assert.equal(weightedKwh, 10.2, "Weighted duty cycle (150Wh + 190Wh)*30/1000 must equal 10.2 kWh");

// Test uncalibrated vs calibrated power calculation contract for low idle draws (<= 1.0W)
const computeDisplayPower = (rawPower, baselineWatts, isBaselineMeasured) => {
  return isBaselineMeasured ? Math.max(0, rawPower - baselineWatts) : rawPower;
};
assert.equal(computeDisplayPower(1.0, 0, false), 1.0, "Uncalibrated 1.0W idle plug draw must display 1.0W (not clamped to 0)");
assert.equal(computeDisplayPower(0.8, 0, false), 0.8, "Uncalibrated 0.8W idle plug draw must display 0.8W");
assert.equal(computeDisplayPower(1.0, 1.0, true), 0.0, "Calibrated 1.0W with 1.0W baseline must net out to 0.0W for empty plug");
assert.equal(computeDisplayPower(13.0, 1.0, true), 12.0, "13.0W phone charger minus 1.0W baseline must net out to 12.0W");

// Hardware Thermal Limits & Safety Assessment Tests (10A 240V Extension Cord Setup)
assert.equal(HARDWARE_SAFE_LIMIT_WATTS, 1500);
assert.equal(HARDWARE_CAUTION_LIMIT_WATTS, 1800);
assert.equal(HARDWARE_CRITICAL_LIMIT_WATTS, 2200);
assert.equal(HARDWARE_PROHIBITED_LIMIT_WATTS, 2400);

const safeLaptop = getApplianceSafetyRisk(65, "Gaming Laptop");
assert.equal(safeLaptop.tier, "safe");
assert.equal(safeLaptop.requiresAcknowledgment, false);

const cautionMicrowave = getApplianceSafetyRisk(1900, "Microwave Oven");
assert.equal(cautionMicrowave.tier, "caution");
assert.equal(cautionMicrowave.requiresAcknowledgment, false);

const prohibitedKettle = getApplianceSafetyRisk(2500, "Electric Kettle");
assert.equal(prohibitedKettle.tier, "prohibited");
assert.equal(prohibitedKettle.requiresAcknowledgment, true);

const prohibitedAircon = getApplianceSafetyRisk(2300, "Inverter Air Conditioner");
assert.equal(prohibitedAircon.tier, "prohibited");
assert.equal(prohibitedAircon.requiresAcknowledgment, true);

// --- NILM Active Load Disaggregation & Collision Resolution Tests ---
const sameWattAppA = {
  id: "app-a",
  name: "Asus Vivobook Charger",
  signatureWatts: 65,
  minWatts: 55,
  maxWatts: 75,
  tolerancePct: 0.15
};
const sameWattAppB = {
  id: "app-b",
  name: "Tough Mama Electric Fan",
  signatureWatts: 64,
  minWatts: 54,
  maxWatts: 74,
  tolerancePct: 0.15
};
const sameWattAppC = {
  id: "app-c",
  name: "Predator Eco Mode",
  signatureWatts: 67,
  minWatts: 57,
  maxWatts: 77,
  tolerancePct: 0.15
};
const sameWattGroup = [sameWattAppA, sameWattAppB, sameWattAppC];

// 1. Idle test (< 2W)
const idleResult = disaggregateActiveLoad(0.8, sameWattGroup);
assert.equal(idleResult.status, "idle");
assert.equal(idleResult.primaryMatch, null);
assert.equal(idleResult.candidates.length, 0);

// 2. Unrecognized test (e.g. 250W load not matching any profile)
const unrecResult = disaggregateActiveLoad(250, sameWattGroup);
assert.equal(unrecResult.status, "unrecognized");
assert.equal(unrecResult.primaryMatch, null);

// 3. Collision test: 64.2W matches all three, but app-b is closest!
const collisionResult = disaggregateActiveLoad(64.2, sameWattGroup);
assert.equal(collisionResult.isAmbiguous, true, "Should detect ambiguous collision when 3 appliances match");
assert.equal(collisionResult.candidates.length, 3);
assert.equal(collisionResult.primaryMatch.id, "app-b", "Should rank app-b first because 64W is closest to 64.2W");
assert.ok(collisionResult.confidenceScore < 85, "Ambiguity penalty should lower confidence below 85%");

// 4. User-Assisted Disambiguation Override: User selects app-a
const overriddenResult = disaggregateActiveLoad(64.2, sameWattGroup, "app-a");
assert.equal(overriddenResult.primaryMatch.id, "app-a", "Active override must prioritize user-confirmed appliance");

// 5. Appliance Testing Guidance & State Recommendations
const riceGuide = findTestingGuide("Rice Cooker");
assert.ok(riceGuide, "Should match Rice Cooker");
assert.match(riceGuide.recommendedSetting, /COOK/);
assert.match(riceGuide.pitfallWarning, /Warm/);
assert.equal(riceGuide.isMultiModeRecommended, true);

const acGuide = findTestingGuide("Carrier Window Aircon");
assert.ok(acGuide, "Should match Aircon by keyword");
assert.match(acGuide.recommendedSetting, /24°C/);
assert.match(acGuide.shortTip, /compressor/);

const washerGuide = findTestingGuide("Panasonic Washing Machine");
assert.ok(washerGuide, "Should match Washing Machine");
assert.match(washerGuide.recommendedSetting, /Wash Agitation/);

const tvGuide = findTestingGuide("Smart TV 55");
assert.ok(tvGuide, "Should match Television");
assert.match(tvGuide.pitfallWarning, /standby/i);

const plantsaGuide = findTestingGuide("plantsa");
assert.ok(plantsaGuide, "Should match plantsa alias for electric iron");
assert.match(plantsaGuide.name, /Iron/);

const speakerGuide = findTestingGuide("Xiaomi Sound Party Speaker Charger");
assert.ok(speakerGuide, "Should match speaker-audio for Xiaomi Sound Party Speaker Charger");
assert.equal(speakerGuide.id, "speaker-audio");
assert.match(speakerGuide.name, /Speaker/i);
assert.match(speakerGuide.recommendedSetting, /Speaker/i);

const laptopGuide = findTestingGuide("Study Laptop");
assert.ok(laptopGuide, "Should match laptop-charger for Study Laptop");
assert.equal(laptopGuide.id, "laptop-charger");

assert.equal(findTestingGuide(""), null);
assert.equal(findTestingGuide("random nonexistent gadget 999"), null);
assert.ok(APPLIANCE_TESTING_GUIDES.length >= 10, "Should have at least 10 appliance guides");

// 6. Auth Helpers: Email Sanitization, Error Mapping & Password Strength
assert.equal(sanitizeEmail("  User@Example.COM "), "user@example.com");
assert.match(mapAuthError(new Error("Invalid login credentials")), /Forgot password/i);
assert.match(mapAuthError(new Error("User already registered")), /already exists/i);
assert.match(mapAuthError(new Error("Email not confirmed")), /confirmation link/i);

const weakPw = evaluatePasswordStrength("abc");
assert.equal(weakPw.hasMinLength, false);
assert.equal(weakPw.label, "Weak");

const fairPw = evaluatePasswordStrength("password123");
assert.equal(fairPw.hasMinLength, true);
assert.equal(fairPw.hasNumberOrSymbol, true);

const strongPw = evaluatePasswordStrength("SuperSecure#2026");
assert.equal(strongPw.label, "Strong");

// 6b. Registration helper stays out of dashboard & handles success/failure outcomes
assert.equal(isRegistrationInProgress(), false);

const signOutScopes = [];
let seenInProgressDuringSignUp = false;
const autoSessionClient = {
  auth: {
    signUp: async () => {
      seenInProgressDuringSignUp = isRegistrationInProgress();
      return {
        data: { user: { id: "u-new", identities: [{}] }, session: { access_token: "tok" } },
        error: null
      };
    },
    signOut: async (opts) => {
      signOutScopes.push(opts?.scope ?? "default");
      return { error: null };
    }
  }
};
const regAutoOk = await performEmailSignUp(autoSessionClient, "new@example.com", "Secret#123");
assert.equal(seenInProgressDuringSignUp, true);
assert.equal(isRegistrationInProgress(), false);
assert.equal(regAutoOk.ok, true);
assert.equal(regAutoOk.needsEmailConfirmation, false);
assert.deepEqual(signOutScopes, ["local"]);

const confirmClient = {
  auth: {
    signUp: async () => ({
      data: { user: { id: "u-conf", identities: [{}] }, session: null },
      error: null
    }),
    signOut: async () => {
      throw new Error("signOut should not be called when session is null");
    }
  }
};
const regConfirmOk = await performEmailSignUp(confirmClient, "conf@example.com", "Secret#123");
assert.equal(regConfirmOk.ok, true);
assert.equal(regConfirmOk.needsEmailConfirmation, true);

const dupClient = {
  auth: {
    signUp: async () => ({
      data: { user: { id: "u-dup", identities: [] }, session: null },
      error: null
    }),
    signOut: async () => ({ error: null })
  }
};
const regDupFail = await performEmailSignUp(dupClient, "dup@example.com", "Secret#123");
assert.equal(regDupFail.ok, false);
assert.match(regDupFail.message, /already exists/i);

const errClient = {
  auth: {
    signUp: async () => ({
      data: { user: null, session: null },
      error: new Error("User already registered")
    }),
    signOut: async () => ({ error: null })
  }
};
const regErrFail = await performEmailSignUp(errClient, "err@example.com", "Secret#123");
assert.equal(regErrFail.ok, false);
assert.equal(isRegistrationInProgress(), false);

// 7. Session Usage Analytics (7-Day / 30-Day Rollups + Daily Hours Sync)
const fixedNowMs = Date.parse("2026-11-14T12:00:00Z");
const oneDayMs = 86_400_000;
const testAppliances = [
  {
    id: "app-fan",
    name: "Electric Fan",
    signatureWatts: 45,
    baselineWatts: 1,
    minWatts: 38,
    maxWatts: 52,
    monthlyCap: 0,
    dailyHours: 8,
    tolerancePct: 0.15,
    calibratedAt: new Date(fixedNowMs).toISOString()
  }
];
const testSessions = [
  // Valid 2-hour session 1 day ago (within 7d)
  {
    sessionId: "sess-1",
    deviceId: "smart-wire-01",
    applianceId: "app-fan",
    applianceName: "Electric Fan",
    startedAt: new Date(fixedNowMs - oneDayMs - 2 * 3_600_000).toISOString(),
    endedAt: new Date(fixedNowMs - oneDayMs).toISOString(),
    lastSeenAt: new Date(fixedNowMs - oneDayMs).toISOString(),
    avgWatts: 45,
    peakWatts: 48,
    usageKwh: 0.09,
    estimatedCost: 1.33,
    status: "completed"
  },
  // Valid 4-hour session today (within 7d, same appliance -> 6h / 2 active days = 3.0h/day)
  {
    sessionId: "sess-2",
    deviceId: "smart-wire-01",
    applianceId: "app-fan",
    applianceName: "Electric Fan",
    startedAt: new Date(fixedNowMs - 4 * 3_600_000).toISOString(),
    endedAt: new Date(fixedNowMs).toISOString(),
    lastSeenAt: new Date(fixedNowMs).toISOString(),
    avgWatts: 45,
    peakWatts: 47,
    usageKwh: 0.18,
    estimatedCost: 2.67,
    status: "completed"
  },
  // Micro-blip completed session (10s, <0.0005 kWh) -> must be ignored
  {
    sessionId: "sess-blip",
    deviceId: "smart-wire-01",
    applianceId: "app-fan",
    applianceName: "Electric Fan",
    startedAt: new Date(fixedNowMs - 20_000).toISOString(),
    endedAt: new Date(fixedNowMs - 10_000).toISOString(),
    lastSeenAt: new Date(fixedNowMs - 10_000).toISOString(),
    avgWatts: 45,
    peakWatts: 45,
    usageKwh: 0.0001,
    estimatedCost: 0.01,
    status: "completed"
  },
  // Older session 15 days ago -> included in 30d only, excluded from 7d
  {
    sessionId: "sess-old",
    deviceId: "smart-wire-01",
    applianceId: "app-fan",
    applianceName: "Electric Fan",
    startedAt: new Date(fixedNowMs - 15 * oneDayMs).toISOString(),
    endedAt: new Date(fixedNowMs - 15 * oneDayMs + 3_600_000).toISOString(),
    lastSeenAt: new Date(fixedNowMs - 15 * oneDayMs + 3_600_000).toISOString(),
    avgWatts: 50,
    peakWatts: 50,
    usageKwh: 0.05,
    estimatedCost: 0.74,
    status: "completed"
  }
];
const analytics = aggregateSessionAnalytics(testSessions, testAppliances, 14.83, fixedNowMs);
assert.equal(analytics.totalSessions7d, 2);
assert.equal(analytics.totalSessions30d, 3);
assert.ok(Math.abs(analytics.totalKwh7d - 0.27) < 0.001);
assert.ok(Math.abs(analytics.totalKwh30d - 0.32) < 0.001);
assert.equal(analytics.dailyBuckets7d.length, 7);
assert.equal(analytics.applianceRollups.length, 1);
assert.equal(analytics.applianceRollups[0].avgDailyHours, 3.0);

// 8. Proactive Usage Alert Rules Engine
const alertsTriggered = evaluateUsageAlerts({
  isLive: true,
  isPaired: true,
  livePowerWatts: 1650,
  highLoadSustainedSinceMs: fixedNowMs - 35_000,
  budgetPercent: 85,
  monthlyBudget: 1000,
  effectiveMonthlyForecast: 850,
  activeSessions: [
    {
      sessionId: "sess-long",
      deviceId: "smart-wire-01",
      applianceId: "app-fan",
      applianceName: "Electric Fan",
      startedAt: new Date(fixedNowMs - 7 * 3_600_000).toISOString(),
      lastSeenAt: new Date(fixedNowMs).toISOString(),
      avgWatts: 45,
      peakWatts: 45,
      usageKwh: 0.315,
      estimatedCost: 4.67,
      status: "active"
    }
  ],
  appliances: testAppliances,
  prefs: DEFAULT_ALERT_PREFS,
  nowMs: fixedNowMs
});
assert.equal(alertsTriggered.length, 3);
assert.equal(alertsTriggered[0].key, "high_load_sustained");
assert.equal(alertsTriggered[1].key, "budget_80");
assert.equal(alertsTriggered[2].key, "left_on:sess-long");

// Brief spike (<30s) should NOT trigger sustained high load
const briefSpikeAlerts = evaluateUsageAlerts({
  isLive: true,
  isPaired: true,
  livePowerWatts: 1700,
  highLoadSustainedSinceMs: fixedNowMs - 10_000,
  budgetPercent: 105,
  monthlyBudget: 1000,
  effectiveMonthlyForecast: 1050,
  activeSessions: [],
  appliances: testAppliances,
  prefs: DEFAULT_ALERT_PREFS,
  nowMs: fixedNowMs
});
assert.equal(briefSpikeAlerts.length, 1);
assert.equal(briefSpikeAlerts[0].key, "budget_100");

// 9. Multi-Mode Consistency, Category Fixes & Historical Cost Preservation
assert.equal(getCalibrationQuality(20, 60, "constant"), "High");
assert.equal(getApplianceCategory("Acer Monitor"), "tv_media");
assert.equal(getApplianceCategory("Room Heater"), "cooking_thermal");

const multiFan = {
  id: "app-multifan",
  name: "Multi-Speed Fan",
  category: "fan",
  signatureWatts: 43.9,
  baselineWatts: 1.0,
  minWatts: 38,
  maxWatts: 55,
  monthlyCap: 0,
  dailyHours: 24,
  tolerancePct: 0.2,
  calibratedAt: new Date(fixedNowMs).toISOString(),
  modes: [
    { name: "Speed 1", watts: 38, dailyHours: 18 },
    { name: "Speed 3", watts: 54, dailyHours: 6 }
  ]
};
// Daily wh = 38*18 + 54*6 = 684 + 324 = 1008 Wh -> 1.008 kWh/day
assert.ok(Math.abs(getEffectiveDailyKwh(multiFan) - 1.008) < 1e-6);
const expectedFanMonthlyCost = 1.008 * 30 * 14.83;
assert.ok(Math.abs(getEffectiveMonthlyCost(multiFan, 14.83) - expectedFanMonthlyCost) < 1e-4);
const multiCombo = calculateCombinedAppliances([multiFan], 14.83);
assert.ok(Math.abs(multiCombo.dailyKwh - 1.008) < 1e-6);
assert.ok(Math.abs(multiCombo.monthlyCost - expectedFanMonthlyCost) < 1e-4);

// Historical session stored cost is preserved even if current rate input differs
const historicAnalytics = aggregateSessionAnalytics(testSessions, testAppliances, 99.0, fixedNowMs);
assert.ok(Math.abs(historicAnalytics.totalCost7d - (1.33 + 2.67)) < 1e-6);

// 10. Non-destructive cloud appliance sync & incremental Realtime merge
const savedFan = {
  id: "app-fan-old",
  name: "Stand Fan",
  category: "fan",
  signatureWatts: 46,
  baselineWatts: 1,
  minWatts: 40,
  maxWatts: 52,
  monthlyCap: 0,
  dailyHours: 8,
  tolerancePct: 0.2,
  calibratedAt: "2026-11-10T08:00:00.000Z"
};
const chargerFromDb = mapCloudDeviceRow({
  appliance_id: "app-vivo",
  name: "Vivo Phone Charger",
  signature_watts: 8.2,
  baseline_watts: 1,
  min_watts: 6,
  max_watts: 10,
  calibrated_at: "2026-11-14T10:00:00.000Z"
});
// Partial user_devices table must NOT erase appliances persisted in user_settings
const mergedOnBoot = mergeCloudAppliances([savedFan, chargerFromDb], [chargerFromDb]);
assert.equal(mergedOnBoot.length, 2);
assert.ok(mergedOnBoot.some((a) => a.id === "app-fan-old"));
assert.ok(mergedOnBoot.some((a) => a.id === "app-vivo"));

// Realtime INSERT of a newly added offline/test appliance keeps existing savedFan intact
const afterTestInsert = applyRealtimeDeviceEvent(mergedOnBoot, "INSERT", {
  appliance_id: "app-test-new",
  name: "Test Appliance",
  signature_watts: 65.1,
  baseline_watts: 0,
  min_watts: 55,
  max_watts: 75,
  calibrated_at: "2026-11-15T01:00:00.000Z"
});
assert.equal(afterTestInsert.length, 3);
assert.ok(afterTestInsert.some((a) => a.id === "app-fan-old"));
assert.ok(afterTestInsert.some((a) => a.id === "app-vivo"));
assert.ok(afterTestInsert.some((a) => a.id === "app-test-new"));

// Explicit Realtime DELETE removes only the deleted appliance_id
const afterSingleDelete = applyRealtimeDeviceEvent(afterTestInsert, "DELETE", null, {
  appliance_id: "app-test-new"
});
assert.equal(afterSingleDelete.length, 2);
assert.ok(!afterSingleDelete.some((a) => a.id === "app-test-new"));

// Upsert row helper preserves id and category
const upsertPayload = toCloudDeviceRow("user-1", savedFan);
assert.equal(upsertPayload.appliance_id, "app-fan-old");
assert.equal(upsertPayload.category, "fan");

// 11. Background & outage telemetry reconciliation (Auto Detect catch-up + PZEM outage bridge + Manual Lock exclusion)
const reconT0 = Date.parse("2026-11-15T10:00:00.000Z");
const reconSamples = [
  // Fan runs 10:00:00 -> 10:00:30 (47W raw - 1W baseline = 46W net)
  { recorded_at: new Date(reconT0).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 10.0, pf: 0.98 },
  { recorded_at: new Date(reconT0 + 10_000).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 10.0001, pf: 0.98 },
  { recorded_at: new Date(reconT0 + 20_000).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 10.0003, pf: 0.98 },
  { recorded_at: new Date(reconT0 + 30_000).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 10.0004, pf: 0.98 },
  // 10-minute Wi-Fi outage (10:00:30 -> 10:10:30) where PZEM hardware counted +0.0096 kWh (~46W * 10m + baseline)
  { recorded_at: new Date(reconT0 + 630_000).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 10.010, pf: 0.98 },
  // Fan unplugged cleanly at 10:10:40 and stays idle through 10:13:00 (>=120s)
  { recorded_at: new Date(reconT0 + 640_000).toISOString(), voltage_v: 230, current_a: 0.01, power_w: 1.0, energy_kwh: 10.010, pf: 0.5 },
  { recorded_at: new Date(reconT0 + 780_000).toISOString(), voltage_v: 230, current_a: 0.01, power_w: 1.0, energy_kwh: 10.010, pf: 0.5 }
];

const reconRes = reconcileTelemetrySamplesIntoSessions({
  existingSessions: [],
  samples: reconSamples,
  appliances: [savedFan],
  baselineWatts: 1.0,
  isBaselineMeasured: true,
  rate: 14.83,
  deviceId: "smart-wire-01",
  nowMs: reconT0 + 780_000,
  isDeviceCurrentlyOnline: true,
  currentLiveVoltage: 230
});
assert.equal(reconRes.activeSessions.length, 0);
assert.equal(reconRes.completedSessions.length, 1);
assert.equal(reconRes.completedSessions[0].applianceId, "app-fan-old");
// Expect ~0.000383 (30s) + ~0.009433 (10m PZEM delta - 1W baseline) ≈ 0.0098 kWh
assert.ok(reconRes.completedSessions[0].usageKwh > 0.009 && reconRes.completedSessions[0].usageKwh < 0.011);

// Blackout safety: voltage < 10V must charge ZERO phantom kWh and pause cleanly without false closure inside 120s
const blackoutSamples = [
  { recorded_at: new Date(reconT0).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 20.0, pf: 0.98 },
  { recorded_at: new Date(reconT0 + 10_000).toISOString(), voltage_v: 230, current_a: 0.21, power_w: 47, energy_kwh: 20.0001, pf: 0.98 },
  { recorded_at: new Date(reconT0 + 60_000).toISOString(), voltage_v: 0, current_a: 0, power_w: 0, energy_kwh: 20.0001, pf: 0 }
];
const blackoutRes = reconcileTelemetrySamplesIntoSessions({
  existingSessions: [],
  samples: blackoutSamples,
  appliances: [savedFan],
  baselineWatts: 1.0,
  isBaselineMeasured: true,
  rate: 14.83,
  deviceId: "smart-wire-01",
  nowMs: reconT0 + 70_000,
  isDeviceCurrentlyOnline: false,
  currentLiveVoltage: 0
});
assert.equal(blackoutRes.activeSessions.length, 1);
assert.equal(blackoutRes.activeSessions[0].status, "grace_hold");
assert.ok(blackoutRes.activeSessions[0].usageKwh < 0.00025);

// Manual Lock exclusivity: Auto Detect reconciler must NEVER double-attribute time ranges owned by manual_lock
const manualOwnedSession = {
  sessionId: "mlock_1731664800000",
  deviceId: "smart-wire-01",
  applianceId: "app-fan-old",
  applianceName: "Stand Fan",
  category: "fan",
  status: "active",
  usageKwh: 0.005,
  cost: 0.074,
  disaggregationMethod: "manual_lock",
  startedAt: new Date(reconT0 - 10_000).toISOString(),
  lastSeenAt: new Date(reconT0 + 60_000).toISOString()
};
const manualExcludedRes = reconcileTelemetrySamplesIntoSessions({
  existingSessions: [manualOwnedSession],
  samples: reconSamples.slice(0, 4),
  appliances: [savedFan],
  baselineWatts: 1.0,
  isBaselineMeasured: true,
  rate: 14.83,
  deviceId: "smart-wire-01",
  nowMs: reconT0 + 60_000,
  manualLockedId: "app-fan-old",
  manualLockStartedAtMs: reconT0 - 10_000,
  isDeviceCurrentlyOnline: true,
  currentLiveVoltage: 230
});
assert.equal(manualExcludedRes.activeSessions.length, 1);
assert.equal(manualExcludedRes.activeSessions[0].sessionId, "mlock_1731664800000");
assert.equal(manualExcludedRes.completedSessions.length, 0);

// Manual Lock Timer & Paired-Only Auth Persistence tests
const {
  clampManualLockHours,
  clampManualLockMinutes,
  hoursToLockSeconds,
  minutesToLockSeconds,
  sanitizeDurationSeconds,
  formatLockDurationLabel,
  formatRemainingCountdown,
  computeTimerProgressPct,
  buildCompletionNotificationCopy
} = await import("../src/lib/manualLockTimer.ts");
const {
  formatDailyRuntime,
  roundDailyHours
} = await import("../src/lib/formatters.ts");
const {
  PAIRED_AUTH_UID_STORAGE_KEY,
  extractUserIdFromAuthPayload,
  createPairedAwareStorage,
  enablePairedAuthPersistence,
  disablePairedAuthPersistence
} = await import("../src/lib/supabase.ts");

assert.ok(Math.abs(clampManualLockHours(0.001) - 1 / 60) < 1e-6);
assert.equal(clampManualLockHours(0.05), 0.05);
assert.equal(clampManualLockHours(8), 8);
assert.equal(clampManualLockHours(120), 72);
assert.equal(clampManualLockMinutes(0), 1);
assert.equal(clampManualLockMinutes(5), 5);
assert.equal(clampManualLockMinutes(9999), 72 * 60);
assert.equal(minutesToLockSeconds(5), 300);
assert.equal(minutesToLockSeconds(15), 900);
assert.equal(minutesToLockSeconds(0), null);
assert.equal(hoursToLockSeconds(8), 28800);
assert.equal(hoursToLockSeconds(0.5), 1800);
assert.equal(hoursToLockSeconds(0), null);
assert.equal(formatDailyRuntime(5 / 60), "5m");
assert.equal(formatDailyRuntime(0.25), "15m");
assert.equal(formatDailyRuntime(1.5), "1h 30m");
assert.equal(formatDailyRuntime(8), "8h");
assert.equal(roundDailyHours(5 / 60), 0.0833);
assert.equal(roundDailyHours(0.001), 0.0167);
assert.equal(sanitizeDurationSeconds(30), 60);
assert.equal(sanitizeDurationSeconds(28800), 28800);
assert.equal(sanitizeDurationSeconds(999999), 72 * 3600);
assert.equal(sanitizeDurationSeconds(null), null);
assert.equal(formatLockDurationLabel(null), "No Limit");
assert.equal(formatLockDurationLabel(28800), "8 hrs");
assert.equal(formatLockDurationLabel(3600), "1 hr");
assert.equal(formatLockDurationLabel(1800), "30 min");
assert.equal(formatRemainingCountdown(1_000_000 + 28800_000, 1_000_000), "8h left");
assert.equal(formatRemainingCountdown(1_000_000, 1_005_000), "Finalizing...");
assert.equal(computeTimerProgressPct(1_000_000, 1_000_000 + 100_000, 1_000_000 + 50_000), 50);

const fanDoneCopy = buildCompletionNotificationCopy({
  applianceName: "Electric Fan",
  usageKwh: 0.3512,
  cost: 5.21,
  targetDurationSec: 28800,
  completionReason: "timer_completed"
});
assert.ok(fanDoneCopy.title.includes("8 hrs Test Complete"));
assert.ok(fanDoneCopy.body.includes("Electric Fan"));
assert.ok(fanDoneCopy.body.includes("0.351 kWh"));
assert.ok(fanDoneCopy.body.includes("\u20B15.21"));

const smallDoneCopy = buildCompletionNotificationCopy({
  applianceName: "Vivo Phone Charger",
  usageKwh: 0.0008,
  cost: 0.01,
  targetDurationSec: 60,
  completionReason: "timer_completed"
});
assert.equal(smallDoneCopy.title, "1 min Test Complete");
assert.ok(smallDoneCopy.body.includes("Vivo Phone Charger"));
assert.ok(smallDoneCopy.body.includes("0.8 Wh"));

const makeMemStore = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    get length() {
      return map.size;
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
    _clearSessionOnClose: () => map.clear()
  };
};

const fakeLocal = makeMemStore();
const fakeSession = makeMemStore();
const pairedStorage = createPairedAwareStorage(fakeSession, fakeLocal);
const authKey = "sb-owpthganawwyywasxddv-auth-token";
const unpairedPayload = JSON.stringify({ access_token: "tok1", user: { id: "user-unpaired" } });
const pairedPayload = JSON.stringify({ access_token: "tok2", user: { id: "user-paired" } });

assert.equal(extractUserIdFromAuthPayload(pairedPayload), "user-paired");

// Unpaired sign-in stays ephemeral in sessionStorage only
pairedStorage.setItem(authKey, unpairedPayload);
assert.equal(fakeSession.getItem(authKey), unpairedPayload);
assert.equal(fakeLocal.getItem(authKey), null);
fakeSession._clearSessionOnClose();
assert.equal(pairedStorage.getItem(authKey), null);

// Paired sign-in persists in localStorage and survives tab/browser restart (empty sessionStorage)
pairedStorage.setItem(authKey, pairedPayload);
enablePairedAuthPersistence("user-paired", fakeSession, fakeLocal);
assert.equal(fakeLocal.getItem(PAIRED_AUTH_UID_STORAGE_KEY), "user-paired");
assert.equal(fakeLocal.getItem(authKey), pairedPayload);
fakeSession._clearSessionOnClose();
assert.equal(pairedStorage.getItem(authKey), pairedPayload);

// Switching to a different unpaired user NEVER leaks into persistent localStorage
pairedStorage.setItem(authKey, unpairedPayload);
assert.equal(fakeSession.getItem(authKey), unpairedPayload);
assert.equal(fakeLocal.getItem(authKey), null);

// Re-pairing & then unpairing / signing out wipes persistent localStorage immediately while keeping current tab alive until closed
pairedStorage.setItem(authKey, pairedPayload);
enablePairedAuthPersistence("user-paired", fakeSession, fakeLocal);
disablePairedAuthPersistence(fakeLocal);
assert.equal(fakeLocal.getItem(PAIRED_AUTH_UID_STORAGE_KEY), null);
assert.equal(fakeLocal.getItem(authKey), null);
assert.equal(fakeSession.getItem(authKey), pairedPayload);
fakeSession._clearSessionOnClose();
assert.equal(pairedStorage.getItem(authKey), null);

// Offline Outage Energy Log Detection
const t0 = 1_700_000_000_000;
assert.equal(
  detectOfflineEnergyLog({
    prevEnergy: 12.5,
    prevTimestampMs: t0,
    currentEnergy: 12.55,
    currentTimestampMs: t0 + 10_000,
    rate: 14.83
  }),
  null,
  "Normal 10s packet interval must not create an offline log"
);
assert.equal(
  detectOfflineEnergyLog({
    prevEnergy: 12.5,
    prevTimestampMs: t0,
    currentEnergy: 12.5,
    currentTimestampMs: t0 + 120_000,
    rate: 14.83
  }),
  null,
  "Zero energy delta during outage must not create a noisy offline log"
);
const outageEntry = detectOfflineEnergyLog({
  prevEnergy: 12.5,
  prevTimestampMs: t0,
  currentEnergy: 12.625,
  currentTimestampMs: t0 + 135_000,
  rate: 14.83
});
assert.ok(outageEntry, "Should log energy accumulated during >=30s Wi-Fi outage");
assert.equal(outageEntry.durationSec, 135);
assert.equal(outageEntry.deltaKwh, 0.125);
assert.equal(outageEntry.estimatedCost, 1.85);
assert.equal(formatOfflineDuration(135), "2m 15s");
assert.equal(formatOfflineDuration(3720), "1h 2m");

// Server-sample Wi-Fi outage verification (prevents false outage alerts on tab minimize/close)
const continuousSamples = Array.from({ length: 61 }, (_, idx) => ({
  recorded_at: new Date(t0 + idx * 10_000).toISOString(),
  voltage_v: 230.2,
  energy_kwh: 12.5 + idx * 0.002
}));
const continuousResult = detectOfflineEnergyLogsFromSamples({
  samples: continuousSamples,
  rate: 14.83,
  pairedAtMs: t0
});
assert.equal(
  continuousResult.entries.length,
  0,
  "Continuous 10s server samples while tab is minimized/closed must NOT produce a false Wi-Fi outage"
);
assert.equal(continuousResult.latestSampleMs, t0 + 600_000);

// Real >=45s hardware Wi-Fi outage while AC mains stayed powered MUST be detected
const mixedSamples = [
  { recorded_at: new Date(t0).toISOString(), voltage_v: 230.1, energy_kwh: 10.0 },
  { recorded_at: new Date(t0 + 10_000).toISOString(), voltage_v: 230.0, energy_kwh: 10.002 },
  // 2m30s (150s) Wi-Fi outage while Manual Lock appliance consumed +0.075 kWh
  { recorded_at: new Date(t0 + 160_000).toISOString(), voltage_v: 229.8, energy_kwh: 10.077 },
  { recorded_at: new Date(t0 + 170_000).toISOString(), voltage_v: 229.9, energy_kwh: 10.079 }
];
const realOutageResult = detectOfflineEnergyLogsFromSamples({
  samples: mixedSamples,
  rate: 14.83,
  pairedAtMs: t0
});
assert.equal(realOutageResult.entries.length, 1, "Should detect genuine >=45s hardware Wi-Fi gap");
assert.equal(realOutageResult.entries[0].durationSec, 150);
assert.equal(realOutageResult.entries[0].deltaKwh, 0.075);
assert.equal(realOutageResult.entries[0].estimatedCost, 1.11);

// Blackout / 0V unplugged gap must NOT be logged as a Wi-Fi outage
const outageBlackoutSamples = [
  { recorded_at: new Date(t0).toISOString(), voltage_v: 0, energy_kwh: 10.0 },
  { recorded_at: new Date(t0 + 180_000).toISOString(), voltage_v: 230.0, energy_kwh: 10.05 }
];
assert.equal(
  detectOfflineEnergyLogsFromSamples({ samples: outageBlackoutSamples, rate: 14.83 }).entries.length,
  0,
  "Unpowered/0V blackout gap must not be mislabeled as a Wi-Fi outage"
);

// Pre-pairing and previously cleared outages must be ignored
assert.equal(
  detectOfflineEnergyLogsFromSamples({
    samples: mixedSamples,
    rate: 14.83,
    pairedAtMs: t0 + 165_000
  }).entries.length,
  0,
  "Must not leak Wi-Fi outages from before the user paired the smart plug"
);
assert.equal(
  detectOfflineEnergyLogsFromSamples({
    samples: mixedSamples,
    rate: 14.83,
    pairedAtMs: t0,
    minReconnectedAtMs: t0 + 160_000
  }).entries.length,
  0,
  "Must not resurrect Wi-Fi outages that were already cleared or scanned"
);

// Sanitized Device Presence Ownership Resolution
const tokenA = await computeClientOwnerToken("user-a-uuid", "smart-wire-01");
const tokenB = await computeClientOwnerToken("user-b-uuid", "smart-wire-01");
assert.ok(tokenA && tokenA.length === 64, "Should compute 64-char SHA-256 hex token");
assert.notEqual(tokenA, tokenB);
assert.deepEqual(
  resolvePresenceOwnership({ is_paired: false, owner_token: null }, tokenA),
  { isPaired: false, isOwnerPaired: false, isPairedByOtherUser: false }
);
assert.deepEqual(
  resolvePresenceOwnership({ is_paired: true, owner_token: tokenA }, tokenA),
  { isPaired: true, isOwnerPaired: true, isPairedByOtherUser: false }
);
assert.deepEqual(
  resolvePresenceOwnership({ is_paired: true, owner_token: tokenA }, tokenB),
  { isPaired: true, isOwnerPaired: false, isPairedByOtherUser: true }
);

// Ambiguous manual naming disambiguation & sub-type tailored saving tips
assert.equal(getApplianceCategory("Mobile Hotspot"), "general");
assert.equal(getApplianceCategory("Wi-Fi Router"), "general");
assert.equal(getApplianceCategory("Hair Dryer"), "general");
assert.equal(getApplianceCategory("Washing Machine"), "laundry");
assert.equal(getApplianceCategory("LG OLED TV"), "tv_media");
assert.equal(getApplianceCategory("Wine Cooler"), "refrigerator");

const speakerChargerApp = {
  id: "app-speaker-chg",
  name: "Xiaomi Sound Party Speaker Charger",
  category: "tv_media",
  signatureWatts: 15.1,
  baselineWatts: 0.4,
  minWatts: 10,
  maxWatts: 22,
  monthlyCap: 0,
  dailyHours: 6,
  tolerancePct: 0.25,
  calibratedAt: new Date(fixedNowMs).toISOString()
};
const speakerTips = getSingleApplianceSavingTips(speakerChargerApp, 14.83);
assert.ok(speakerTips.length >= 2, "Speaker charger should get tailored charger + audio tips");
assert.ok(
  !speakerTips.some((t) => /\bTV\b|watching/i.test(`${t.title} ${t.description} ${t.actionableStep}`)),
  "Speaker charger tips must never show TV watching copy"
);
assert.match(speakerTips[0].title, /Speaker Charger/i);

const monitorTips = getSingleApplianceSavingTips(
  { ...speakerChargerApp, id: "app-mon", name: "Acer Monitor", signatureWatts: 28 },
  14.83
);
assert.ok(!/\bTV\b|remote/i.test(monitorTips[0].title + monitorTips[0].actionableStep));

const ps5Tips = getSingleApplianceSavingTips(
  { ...speakerChargerApp, id: "app-ps5", name: "PS5 Console", signatureWatts: 140 },
  14.83
);
assert.match(ps5Tips[0].title, /Rest Mode/i);

const waterHeaterTips = getSingleApplianceSavingTips(
  { ...speakerChargerApp, id: "app-wh", name: "Shower Water Heater", category: "cooking_thermal", signatureWatts: 1800 },
  14.83
);
assert.match(waterHeaterTips[0].title, /Water Heater/i);
assert.ok(!/kettle|vinegar/i.test(waterHeaterTips[0].actionableStep));

const airFryerTips = getSingleApplianceSavingTips(
  { ...speakerChargerApp, id: "app-af", name: "Air Fryer", category: "cooking_thermal", signatureWatts: 1400 },
  14.83
);
assert.ok(!/pot lids/i.test(airFryerTips[0].actionableStep));

const washerTips = getSingleApplianceSavingTips(
  { ...speakerChargerApp, id: "app-wash", name: "Washing Machine", category: "laundry", signatureWatts: 450 },
  14.83
);
assert.match(washerTips[0].title, /Full Loads/i);

const speakerComboTips = generateComboSavingTips([speakerChargerApp, sampleLaptop], 14.83);
const mediaRuleTip = speakerComboTips.find((t) => t.id === "tip-tv-media-workspace");
assert.ok(mediaRuleTip, "Speaker charger + laptop combo should still emit workspace standby tip");
assert.match(mediaRuleTip.title, /Audio & Desk/i);
assert.ok(!/remote/i.test(mediaRuleTip.description));

// Rate Limiter Security Tests
const { checkRateLimit } = await import("../src/lib/rateLimit.ts");
const rlNow = 2_000_000_000_000;
assert.equal(checkRateLimit("test-bucket-1", 2, 60_000, rlNow).allowed, true);
assert.equal(checkRateLimit("test-bucket-1", 2, 60_000, rlNow + 100).allowed, true);
const blockedRl = checkRateLimit("test-bucket-1", 2, 60_000, rlNow + 200);
assert.equal(blockedRl.allowed, false);
assert.equal(blockedRl.remaining, 0);
assert.ok(blockedRl.retryAfterSec > 0);
assert.equal(checkRateLimit("test-bucket-1", 2, 60_000, rlNow + 60_001).allowed, true);

// Cross-Device Sync & Performance Optimization Tests
const {
  getTabClientId,
  shouldVerifySessionOnResume,
  isRevokedAuthError,
  shouldPollFallbackTelemetry,
  shouldRunResumeFetch,
  broadcastGlobalSignOut
} = await import("../src/lib/crossDeviceSync.ts");

const tabId1 = getTabClientId();
const tabId2 = getTabClientId();
assert.ok(tabId1 && tabId1 === tabId2, "getTabClientId should stay stable within the same tab");

assert.equal(shouldVerifySessionOnResume(100_000, 102_000, 1_000), false);
assert.equal(shouldVerifySessionOnResume(100_000, 102_000, 3_500), true);
assert.equal(shouldVerifySessionOnResume(100_000, 116_000, 500), true);

assert.equal(isRevokedAuthError({ status: 401 }), true);
assert.equal(isRevokedAuthError({ code: "session_not_found" }), true);
assert.equal(isRevokedAuthError({ message: "Session from session_id claim in JWT does not exist" }), true);
assert.equal(isRevokedAuthError({ status: 500, message: "Temporary database timeout" }), false);

assert.equal(
  shouldPollFallbackTelemetry({
    isHidden: true,
    isRealtimeSubscribed: false,
    lastRealtimeAtMs: 0,
    lastHeartbeatAtMs: 0,
    nowMs: 100_000,
    slowPollMs: 15_000,
    delayedWindowMs: 20_000,
    pollTickMs: 2_000,
    fastPollMs: 2_000
  }),
  false
);
assert.equal(
  shouldPollFallbackTelemetry({
    isHidden: false,
    isRealtimeSubscribed: true,
    lastRealtimeAtMs: 96_000,
    lastHeartbeatAtMs: 96_000,
    nowMs: 100_000,
    slowPollMs: 15_000,
    delayedWindowMs: 20_000,
    pollTickMs: 2_000,
    fastPollMs: 2_000
  }),
  false,
  "Should skip redundant REST polling while Realtime pushed within 15s"
);
assert.equal(
  shouldPollFallbackTelemetry({
    isHidden: false,
    isRealtimeSubscribed: false,
    lastRealtimeAtMs: 96_000,
    lastHeartbeatAtMs: 96_000,
    nowMs: 100_000,
    slowPollMs: 15_000,
    delayedWindowMs: 20_000,
    pollTickMs: 2_000,
    fastPollMs: 2_000
  }),
  true,
  "Should fall back to REST polling when Realtime is disconnected"
);
assert.equal(shouldRunResumeFetch(100_000, 101_500, false), false);
assert.equal(shouldRunResumeFetch(100_000, 101_500, true), true);

let sentEvent = null;
const mockExistingCh = {
  topic: "realtime:user-sync-u123",
  subscribe: () => mockExistingCh,
  send: async (msg) => {
    sentEvent = msg;
    return "ok";
  }
};
await broadcastGlobalSignOut(
  {
    getChannels: () => [mockExistingCh],
    channel: () => mockExistingCh
  },
  "u123"
);
assert.equal(sentEvent?.event, "force_signout");
assert.equal(sentEvent?.payload?.userId, "u123");
assert.equal(sentEvent?.payload?.originClientId, tabId1);

// Stale Session Auto-Finalization & Unpair Cleanup Tests
const { ApplianceSessionTracker } = await import("../src/lib/sessionTracker.ts");
const staleStartIso = new Date(1_700_000_000_000).toISOString();
const staleLastSeenIso = new Date(1_700_000_300_000).toISOString(); // 5 mins after start
const restoredTracker = new ApplianceSessionTracker([
  {
    sessionId: "sess_fan_stale",
    deviceId: "smart-wire-01",
    applianceId: "fan-1",
    applianceName: "Tough Mama Electric Fan",
    status: "active",
    usageKwh: 0.0309,
    cost: 0.49,
    avgWatts: 45.1,
    peakWatts: 45.2,
    startedAt: staleStartIso,
    lastSeenAt: staleLastSeenIso
  }
]);
// 11.5 hours later, stale entry must close with endedAt clamped to lastSeenAt (not inflated by 11h)
const staleClosed = restoredTracker.finalizeStaleEntries(1_700_041_700_000, false);
assert.equal(staleClosed.activeSessions.length, 0);
assert.equal(staleClosed.changedSessions.length, 1);
assert.equal(staleClosed.changedSessions[0].status, "completed");
assert.equal(staleClosed.changedSessions[0].endedAt, staleLastSeenIso);

// Unpairing while an active session was just updated (10s ago) must force-close immediately
const recentUnpairTracker = new ApplianceSessionTracker([
  {
    sessionId: "sess_fan_live",
    deviceId: "smart-wire-01",
    applianceId: "fan-1",
    applianceName: "Tough Mama Electric Fan",
    status: "active",
    usageKwh: 0.012,
    cost: 0.19,
    avgWatts: 45.0,
    peakWatts: 45.2,
    startedAt: staleStartIso,
    lastSeenAt: staleLastSeenIso
  }
]);
const forcedClose = recentUnpairTracker.finalizeStaleEntries(1_700_000_310_000, true);
assert.equal(forcedClose.activeSessions.length, 0);
assert.equal(forcedClose.changedSessions.length, 1);
assert.equal(forcedClose.changedSessions[0].status, "completed");
assert.equal(forcedClose.changedSessions[0].endedAt, staleLastSeenIso);

// SOLECO Tariff Parser & Exact / Rounded Formatters
const {
  DEFAULT_SOLECO_FALLBACK_RATE,
  formatExactTariffInput,
  formatServicePeriodLabel,
  parseSolecoMainlandResidential,
  parseSolecoMainlandRates,
  getSolecoRateForConsumerType
} = await import("../src/lib/solecoTariff.ts");

assert.equal(DEFAULT_SOLECO_FALLBACK_RATE, 17.6336);
const parsedSoleco = parseSolecoMainlandResidential([
  { ServicePeriod: "2026-11-01", TypeCaption: "COMMERCIAL", ConsumerType: "CL", RatePerKwh: 16.3209 },
  { ServicePeriod: "2026-11-01", TypeCaption: "RESIDENTIAL", ConsumerType: "RR", RatePerKwh: 17.6336 }
]);
assert.deepEqual(parsedSoleco, { rate: 17.6336, servicePeriod: "2026-11-01" });
assert.equal(parseSolecoMainlandResidential([]), null);
assert.equal(parseSolecoMainlandResidential(null), null);
assert.equal(parseSolecoMainlandResidential([{ ConsumerType: "RR", RatePerKwh: 0.5 }]), null);
assert.equal(parseSolecoMainlandResidential([{ ConsumerType: "RR", RatePerKwh: 150 }]), null);
assert.equal(formatServicePeriodLabel("2026-11-01"), "Nov 2026");
assert.equal(formatServicePeriodLabel("invalid"), "Latest");
assert.equal(formatExactTariffInput(17.6336), "17.6336");
assert.equal(formatExactTariffInput(17.635), "17.635");
assert.equal(formatExactTariffInput(12.05), "12.05");
assert.equal(formatExactTariffInput(14), "14.00");

const allSolecoRates = parseSolecoMainlandRates([
  { ServicePeriod: "2026-11-01", ConsumerType: "IH", TypeCaption: "INDUSTRIAL", RatePerKwh: 13.1245 },
  { ServicePeriod: "2026-11-01", ConsumerType: "CL", TypeCaption: "COMMERCIAL", RatePerKwh: 16.3209 },
  { ServicePeriod: "2026-11-01", ConsumerType: "PL", TypeCaption: "PUBLIC BUILDING", RatePerKwh: 16.3209 },
  { ServicePeriod: "2026-11-01", ConsumerType: "SL", TypeCaption: "STREET LIGHTS", RatePerKwh: 16.3209 },
  { ServicePeriod: "2026-11-01", ConsumerType: "RR", TypeCaption: "RESIDENTIAL", RatePerKwh: 17.6336 }
]);
assert.equal(allSolecoRates.length, 5);
assert.equal(allSolecoRates[0].consumerType, "RR");
assert.equal(allSolecoRates[4].consumerType, "IH");
const commercialPick = getSolecoRateForConsumerType(
  {
    rate: 17.6336,
    servicePeriod: "2026-11-01",
    periodLabel: "Nov 2026",
    grid: "Mainland",
    consumerType: "RR",
    source: "live",
    fetchedAt: new Date().toISOString(),
    rates: allSolecoRates
  },
  "CL"
);
assert.equal(commercialPick.rate, 16.3209);
assert.equal(commercialPick.label, "Commercial");

// CSV Export & Formula Injection Neutralization Tests
const {
  escapeCsvCell,
  buildAppliancesCsv,
  buildUsageSessionsCsv,
  buildOfflineLogsCsv
} = await import("../src/lib/csvExport.ts");

assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
assert.equal(escapeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
assert.equal(escapeCsvCell("-1+1"), "'-1+1");
assert.equal(escapeCsvCell("@evil"), "'@evil");
assert.equal(escapeCsvCell(-12.5), "-12.5");
assert.equal(escapeCsvCell('Fan, "Large"'), '"Fan, ""Large"""');

const appliancesCsv = buildAppliancesCsv(
  [
    {
      id: "app-csv-1",
      name: "=Hyperlink Fan",
      room: "Bedroom",
      category: "fan",
      signatureWatts: 45,
      baselineWatts: 1,
      minWatts: 35,
      maxWatts: 55,
      monthlyCap: 0,
      dailyHours: 8,
      tolerancePct: 0.2,
      calibratedAt: "2026-11-15T10:00:00Z"
    }
  ],
  17.6336
);
assert.ok(appliancesCsv.startsWith("\uFEFFName,Room,Category,Watts (W)"));
assert.ok(appliancesCsv.includes("'=Hyperlink Fan,Bedroom,fan"));

const sessionsCsv = buildUsageSessionsCsv([
  {
    sessionId: "sess-csv-1",
    applianceName: "Rice Cooker",
    status: "completed",
    usageKwh: 0.45,
    cost: 7.94,
    avgWatts: 550,
    peakWatts: 610,
    disaggregationMethod: "manual_lock",
    startedAt: "2026-11-20T09:00:00.000Z",
    endedAt: "2026-11-20T09:45:00.000Z"
  }
]);
assert.ok(sessionsCsv.includes("Rice Cooker,Manual Lock"));
assert.ok(sessionsCsv.includes(",45,0.45,7.94,"));

const offlineCsv = buildOfflineLogsCsv([
  {
    id: "off-csv-1",
    reconnectedAt: "2026-11-21T08:00:00.000Z",
    durationSec: 1200,
    startEnergy: 10,
    endEnergy: 10.5,
    deltaKwh: 0.5,
    estimatedCost: 8.82
  }
]);
assert.ok(offlineCsv.includes("2026-11-21T08:00:00.000Z,1200,10,10.5,0.5,8.82"));

// Billing Cycle Comparison Tests (Asia/Manila cycle boundaries)
const {
  sanitizeBillingCycleDay,
  computeBillingCycleComparison
} = await import("../src/lib/sessionAnalytics.ts");

assert.equal(sanitizeBillingCycleDay(0), 1);
assert.equal(sanitizeBillingCycleDay(31), 28);
assert.equal(sanitizeBillingCycleDay(15), 15);

const cycleNowMs = Date.parse("2026-12-02T14:00:00+08:00");
const cycleComparison = computeBillingCycleComparison(
  [
    {
      sessionId: "c1",
      applianceName: "Fan",
      status: "completed",
      usageKwh: 1.5,
      cost: 25,
      startedAt: "2026-11-20T10:00:00+08:00",
      endedAt: "2026-11-20T12:00:00+08:00"
    },
    {
      sessionId: "p1",
      applianceName: "Fan",
      status: "completed",
      usageKwh: 3.0,
      cost: 50,
      startedAt: "2026-10-20T10:00:00+08:00",
      endedAt: "2026-10-20T12:00:00+08:00"
    }
  ],
  17.6336,
  15,
  cycleNowMs
);
assert.equal(cycleComparison.currentCycleLabel, "Nov 15 – Dec 14");
assert.equal(cycleComparison.previousCycleLabel, "Oct 15 – Nov 14");
assert.equal(cycleComparison.currentKwh, 1.5);
assert.equal(cycleComparison.currentCost, 25);
assert.equal(cycleComparison.previousKwh, 3.0);
assert.equal(cycleComparison.previousCost, 50);
assert.equal(cycleComparison.deltaCost, -25);
assert.equal(cycleComparison.deltaPct, -50);

console.log("Unit tests passed: 100+ assertions");
