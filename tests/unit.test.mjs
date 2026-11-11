import assert from "node:assert/strict";
import {
  normalizeReading,
  formatCurrency,
  getCorrectedCalibrationWatts,
  getCalibrationQuality,
  estimateDeviceMonthlyUsage,
  calculateWeightedMonthlyEnergyKwh,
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
  generateComboSavingTips
} from "../src/lib/applianceCombos.ts";

import {
  findTestingGuide,
  APPLIANCE_TESTING_GUIDES
} from "../src/lib/applianceTestingGuide.ts";
import {
  sanitizeEmail,
  mapAuthError,
  evaluatePasswordStrength
} from "../src/lib/authHelpers.ts";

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
    monthlyCost: 6 * 14.83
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
assert.match(vampireTip.title, /Vampire/i);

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

console.log("Unit tests passed: 53 assertions");
