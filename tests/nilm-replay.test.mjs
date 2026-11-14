import assert from "node:assert/strict";
import {
  normalizeWattsForVoltage,
  detectTransientStep,
  runNilmDisaggregation
} from "../src/lib/nilmEngine.ts";
import { ApplianceSessionTracker, isMicroBlipSession } from "../src/lib/sessionTracker.ts";

console.log("Running NILM Replay & Appliance Session Tracker test suite...");

const kettle = {
  id: "app-kettle",
  name: "Electric Kettle",
  category: "cooking_thermal",
  signatureWatts: 1000,
  baselineWatts: 1.5,
  minWatts: 880,
  maxWatts: 1120,
  monthlyCap: 1500,
  tolerancePct: 0.12,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const fan = {
  id: "app-fan",
  name: "Stand Electric Fan",
  category: "fan",
  signatureWatts: 65,
  baselineWatts: 1.5,
  minWatts: 55,
  maxWatts: 75,
  monthlyCap: 400,
  tolerancePct: 0.15,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const tv = {
  id: "app-tv",
  name: "Living Room Smart TV",
  category: "tv_media",
  signatureWatts: 110,
  baselineWatts: 1.5,
  minWatts: 92,
  maxWatts: 128,
  monthlyCap: 400,
  tolerancePct: 0.15,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const laptop = {
  id: "app-laptop",
  name: "Laptop Charger",
  category: "computing",
  signatureWatts: 45,
  baselineWatts: 1.5,
  minWatts: 36,
  maxWatts: 54,
  monthlyCap: 300,
  tolerancePct: 0.18,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const aircon = {
  id: "app-ac",
  name: "Bedroom Inverter Aircon",
  category: "ac",
  signatureWatts: 780,
  baselineWatts: 1.5,
  minWatts: 680,
  maxWatts: 880,
  monthlyCap: 3000,
  tolerancePct: 0.14,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const householdInventory = [kettle, fan, tv, laptop, aircon];

// =========================================================================
// Test 1: Stage 1 ZIP Voltage Sag Normalization (230V -> 212V)
// =========================================================================
const saggedKettleWatts = 1000 * Math.pow(212 / 230, 2); // ~849.59W resistive load at 212V
const normalizedKettle = normalizeWattsForVoltage(saggedKettleWatts, 212, 2);
assert.ok(Math.abs(normalizedKettle - 1000) < 0.5, "Resistive normalization should recover 1000W");

const sagResult = runNilmDisaggregation(saggedKettleWatts, [kettle, fan, tv], null, {
  voltage: 212,
  pf: 0.99
});
assert.equal(sagResult.status, "matched");
assert.equal(sagResult.primaryMatch?.id, "app-kettle", "Should keep matching Kettle during 212V sag");
assert.ok(sagResult.powerDelta < 5, "Voltage-compensated delta should remain near 0W");
console.log("✔ Replay 1: ZIP voltage sag normalization (230V -> 212V) passed");

// =========================================================================
// Test 2: Stage 2 Power Factor & Reactive Power Tie-Breaking (60W Fan vs 60W Iron)
// =========================================================================
const fan60 = {
  id: "tie-fan",
  name: "Compact Desk Fan",
  category: "fan",
  signatureWatts: 60,
  baselineWatts: 1,
  minWatts: 52,
  maxWatts: 68,
  monthlyCap: 200,
  tolerancePct: 0.15,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};
const iron60 = {
  id: "tie-iron",
  name: "Mini Craft Clothes Iron",
  category: "cooking_thermal",
  signatureWatts: 60,
  baselineWatts: 1,
  minWatts: 52,
  maxWatts: 68,
  monthlyCap: 200,
  tolerancePct: 0.15,
  calibratedAt: "2026-11-01T00:00:00.000Z"
};

const noPfTie = runNilmDisaggregation(60, [fan60, iron60]);
assert.equal(noPfTie.isAmbiguous, true, "Without PF telemetry, identical wattage remains ambiguous");

const inductiveMatch = runNilmDisaggregation(60, [fan60, iron60], null, {
  voltage: 230,
  pf: 0.71,
  current: 60 / (230 * 0.71)
});
assert.equal(inductiveMatch.primaryMatch?.id, "tie-fan", "PF 0.71 must resolve tie to Motor Fan");
assert.equal(inductiveMatch.isAmbiguous, false);

const resistiveMatch = runNilmDisaggregation(60, [fan60, iron60], null, {
  voltage: 230,
  pf: 0.99,
  current: 60 / (230 * 0.99)
});
assert.equal(resistiveMatch.primaryMatch?.id, "tie-iron", "PF 0.99 must resolve tie to Resistive Iron");
assert.equal(resistiveMatch.isAmbiguous, false);
console.log("✔ Replay 2: Power factor + reactive power tie-breaking passed");

// =========================================================================
// Test 3: Stage 3 Motor Inrush Rejection + Session Debounce (N_on = 3)
// =========================================================================
const spikeStep = detectTransientStep([0, 0, 0, 290]);
assert.equal(spikeStep.isInrush, true);
assert.equal(spikeStep.type, "inrush_ignored");

const settleStep = detectTransientStep([0, 0, 0, 290, 65]);
assert.equal(settleStep.isInrush, false, "Settled 65W sample after inrush spike is valid steady load");
assert.equal(settleStep.recoveredFromInrush, true);
assert.equal(settleStep.deltaWatts, 65);

// Replay sample stream through SessionTracker:
// t0-t2: 0W | t3: 290W inrush spike (near high-watt load range!) | t4-t6: 65W sustained fan
const highLoad = { ...fan, id: "app-toaster", name: "Mini Toaster", category: "cooking_thermal", signatureWatts: 290, minWatts: 250, maxWatts: 330 };
const inrushStream = [0, 0, 0, 290, 65, 65, 65];
const trackerInrush = new ApplianceSessionTracker();
let historyBuf = [];
for (let i = 0; i < inrushStream.length; i++) {
  const w = inrushStream[i];
  historyBuf = [...historyBuf.slice(-11), w];
  const res = runNilmDisaggregation(w, [fan, highLoad], null, { powerHistory: historyBuf });
  trackerInrush.step({
    nowMs: 1_700_000_000_000 + i * 2000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: res,
    rate: 14.83
  });
}
const snapAfterInrush = trackerInrush.getSnapshot();
assert.equal(snapAfterInrush.activeSessions.length, 1, "Only the settled fan session should open");
assert.equal(snapAfterInrush.activeSessions[0].applianceId, "app-fan");
assert.equal(snapAfterInrush.completedSessions.length, 0, "Inrush spike must NOT create phantom toaster session");
console.log("✔ Replay 3: Motor inrush spike rejection & N_on=3 session opening passed");

// =========================================================================
// Test 4: Stage 4 Multi-Appliance Combinatorial Replay (F1 >= 0.90, SAE <= 0.08)
// =========================================================================
const replayFrames = [
  { p: 65, truth: ["app-fan"], weights: { "app-fan": 65 } },
  { p: 110, truth: ["app-tv"], weights: { "app-tv": 110 } },
  { p: 176, truth: ["app-fan", "app-tv"], weights: { "app-fan": 65, "app-tv": 110 } },
  { p: 1175, truth: ["app-kettle", "app-tv", "app-fan"], weights: { "app-kettle": 1000, "app-tv": 110, "app-fan": 65 } },
  { p: 846, truth: ["app-ac", "app-fan"], weights: { "app-ac": 780, "app-fan": 65 } },
  { p: 892, truth: ["app-ac", "app-fan", "app-laptop"], weights: { "app-ac": 780, "app-fan": 65, "app-laptop": 45 } },
  { p: 1045, truth: ["app-kettle", "app-laptop"], weights: { "app-kettle": 1000, "app-laptop": 45 } }
];

let tp = 0;
let fp = 0;
let fn = 0;
let totalTrueWatts = 0;
let totalPredWatts = 0;
let prevIds = [];

for (const frame of replayFrames) {
  const res = runNilmDisaggregation(frame.p, householdInventory, null, {
    voltage: 230,
    previousActiveIds: prevIds
  });
  const predSet = new Set((res.activeAppliances ?? []).map((a) => a.appliance.id));
  const truthSet = new Set(frame.truth);

  for (const id of predSet) {
    if (truthSet.has(id)) tp += 1;
    else fp += 1;
  }
  for (const id of truthSet) {
    if (!predSet.has(id)) fn += 1;
  }
  for (const attr of res.activeAppliances ?? []) {
    totalPredWatts += attr.attributedWatts;
  }
  for (const w of Object.values(frame.weights)) {
    totalTrueWatts += w;
  }
  prevIds = Array.from(predSet);
}

const precision = tp / (tp + fp);
const recall = tp / (tp + fn);
const f1 = (2 * precision * recall) / (precision + recall);
const sae = Math.abs(totalPredWatts - totalTrueWatts) / totalTrueWatts;

assert.ok(f1 >= 0.9, `Expected F1 >= 0.90, got ${f1.toFixed(3)}`);
assert.ok(sae <= 0.08, `Expected SAE <= 0.08, got ${sae.toFixed(4)}`);
console.log(`✔ Replay 4: Multi-appliance subset-sum accuracy passed (F1=${f1.toFixed(3)}, SAE=${sae.toFixed(4)})`);

// =========================================================================
// Test 5: GRACE_HOLD Continuity Across 30s Wi-Fi Drop vs 90s Timeout Close
// =========================================================================
const trackerGrace = new ApplianceSessionTracker();
const fanMatch = runNilmDisaggregation(65, [fan]);
const t0 = 1_700_000_000_000;

// 4 ticks (0s, 2s, 4s, 6s): opens on tick 3 (4s) and integrates 2s -> 6s segment
for (let s = 0; s <= 6; s += 2) {
  trackerGrace.step({
    nowMs: t0 + s * 1000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: fanMatch,
    rate: 14.83
  });
}

let snapBeforeDrop = trackerGrace.getSnapshot();
assert.equal(snapBeforeDrop.activeSessions.length, 1);
const originalSessionId = snapBeforeDrop.activeSessions[0].sessionId;
const kwhBeforeDrop = snapBeforeDrop.activeSessions[0].usageKwh;
assert.ok(kwhBeforeDrop > 0, "Should integrate kWh while actively streaming");

// 30s outage drop at t = 8s -> moves to GRACE_HOLD without adding kWh
trackerGrace.step({
  nowMs: t0 + 8_000,
  deviceId: "smart-wire-01",
  isLive: false,
  isOfflineDrop: true,
  nilmResult: null,
  rate: 14.83
});
const snapDuringDrop = trackerGrace.getSnapshot();
assert.equal(snapDuringDrop.activeSessions[0].status, "grace_hold");
assert.equal(snapDuringDrop.activeSessions[0].usageKwh, kwhBeforeDrop, "Outage must NOT integrate phantom kWh");

// Resume at t = 38s (30s gap <= 90s grace window): SAME sessionId preserved!
trackerGrace.step({
  nowMs: t0 + 38_000,
  deviceId: "smart-wire-01",
  isLive: true,
  isOfflineDrop: false,
  nilmResult: fanMatch,
  rate: 14.83
});
const snapResumed = trackerGrace.getSnapshot();
assert.equal(snapResumed.activeSessions.length, 1);
assert.equal(snapResumed.activeSessions[0].sessionId, originalSessionId, "Must resume same sessionId after 30s outage");
assert.equal(snapResumed.activeSessions[0].status, "active");

// Drop again at t = 40s and stay offline > 120s (t = 165s) -> finalized completed
trackerGrace.step({
  nowMs: t0 + 40_000,
  deviceId: "smart-wire-01",
  isLive: false,
  isOfflineDrop: true,
  nilmResult: null,
  rate: 14.83
});
trackerGrace.step({
  nowMs: t0 + 165_000,
  deviceId: "smart-wire-01",
  isLive: false,
  isOfflineDrop: true,
  nilmResult: null,
  rate: 14.83
});
const snapExpired = trackerGrace.getSnapshot();
assert.equal(snapExpired.activeSessions.length, 0);
assert.equal(snapExpired.completedSessions.length, 1);
assert.equal(snapExpired.completedSessions[0].sessionId, originalSessionId);
console.log("✔ Replay 5: 120s GRACE_HOLD session continuity across 30s outage passed");

// =========================================================================
// Test 6: Low-Wattage SMPS Phone Charger Taper Hysteresis (8.2W -> 4.5W CV Taper)
// =========================================================================
const tightPhoneCharger = {
  id: "app-phone-vivo",
  name: "Vivo Phone Charger",
  category: "computing",
  signatureWatts: 8.2,
  baselineWatts: 1.5,
  minWatts: 8.1, // Simulates narrow 30s calibration min/max
  maxWatts: 8.2,
  monthlyCap: 150,
  tolerancePct: 0.2,
  calibratedAt: "2026-11-14T00:00:00.000Z"
};
const speakerCharger = {
  id: "app-speaker-xiaomi",
  name: "Xiaomi Sound Party Speaker Charger",
  category: "tv_media",
  signatureWatts: 15.1,
  baselineWatts: 1.5,
  minWatts: 14.9,
  maxWatts: 15.3,
  monthlyCap: 150,
  tolerancePct: 0.2,
  calibratedAt: "2026-11-14T00:00:00.000Z"
};

// Initial match with jitter (7.5W within minimum ±2.5W low-watt floor)
const chargerInitial = runNilmDisaggregation(7.5, [tightPhoneCharger, speakerCharger], null, {
  voltage: 230
});
assert.equal(chargerInitial.status, "matched");
assert.equal(chargerInitial.primaryMatch?.id, "app-phone-vivo");

// Phone tapers down to 4.5W while already active -> Schmitt-trigger hold keeps Vivo locked
const chargerTaper = runNilmDisaggregation(4.5, [tightPhoneCharger, speakerCharger], null, {
  voltage: 230,
  previousActiveIds: ["app-phone-vivo"]
});
assert.equal(chargerTaper.status, "matched");
assert.equal(chargerTaper.primaryMatch?.id, "app-phone-vivo", "Tapered 4.5W phone charge must stay matched");
console.log("✔ Replay 6: SMPS Phone Charger taper hysteresis & narrow-band immunity passed");

// =========================================================================
// Test 7: Online Pause Hold (N_off = 5) + 180s Cooldown Session Stitching
// =========================================================================
const chargerTracker = new ApplianceSessionTracker();
const tStart = 1_700_000_500_000;
const chargerMatch = runNilmDisaggregation(8.2, [tightPhoneCharger]);
const idleMatch = runNilmDisaggregation(0.5, [tightPhoneCharger]);

// Open charger session (0s, 2s, 4s, 6s)
for (let s = 0; s <= 6; s += 2) {
  chargerTracker.step({
    nowMs: tStart + s * 1000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: chargerMatch,
    rate: 14.83
  });
}
const openedId = chargerTracker.getSnapshot().activeSessions[0].sessionId;

// 5 online idle frames (8s..16s = 5 ticks) -> transitions to PAUSED (grace_hold), NOT completed!
for (let s = 8; s <= 16; s += 2) {
  chargerTracker.step({
    nowMs: tStart + s * 1000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: idleMatch,
    rate: 14.83
  });
}
const afterOnlineMisses = chargerTracker.getSnapshot();
assert.equal(afterOnlineMisses.activeSessions.length, 1);
assert.equal(afterOnlineMisses.activeSessions[0].status, "grace_hold", "Online dip must enter grace_hold instead of fragmenting");
assert.equal(afterOnlineMisses.completedSessions.length, 0);

// Stay paused past 120s grace window (16s + 125s = 141s) -> expires cleanly into completed
chargerTracker.step({
  nowMs: tStart + 141_000,
  deviceId: "smart-wire-01",
  isLive: true,
  isOfflineDrop: false,
  nilmResult: idleMatch,
  rate: 14.83
});
const finalizedSnap = chargerTracker.getSnapshot();
assert.equal(finalizedSnap.activeSessions.length, 0);
assert.equal(finalizedSnap.completedSessions.length, 1);
assert.equal(isMicroBlipSession(finalizedSnap.completedSessions[0]), true, "6s test run is flagged as <45s micro-blip for history filtering");

// Charger returns 60s after completion (within 180s stitch window) -> stitches back into openedId!
for (let i = 0; i < 3; i++) {
  chargerTracker.step({
    nowMs: tStart + 201_000 + i * 2000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: chargerMatch,
    rate: 14.83
  });
}
const stitchedSnap = chargerTracker.getSnapshot();
assert.equal(stitchedSnap.activeSessions.length, 1);
assert.equal(stitchedSnap.activeSessions[0].sessionId, openedId, "Must stitch back into original sessionId within 180s cooldown");
assert.equal(stitchedSnap.completedSessions.length, 0, "Stitched session must be removed from completedHistory");
console.log("✔ Replay 7: Online pause grace-hold, micro-blip classification & 180s session stitch passed");

// =========================================================================
// Test 8: Cold-Start SMPS Phone Charger Taper Detection at Measured PF 0.46
// =========================================================================
const coldStartTaper = runNilmDisaggregation(4.5, [tightPhoneCharger, speakerCharger], null, {
  voltage: 232.4,
  current: 0.051,
  pf: 0.46,
  previousActiveIds: []
});
assert.equal(coldStartTaper.status, "matched", "Cold start after reload must recognize tapering 4.5W phone charger");
assert.equal(coldStartTaper.primaryMatch?.id, "app-phone-vivo");
console.log("✔ Replay 8: Cold-start SMPS taper recognition with real PF=0.46 passed");

// =========================================================================
// Test 9: Manual Single-Appliance Lock Bypasses ±15% Tolerance & Uses Live Watts
// =========================================================================
const lockedSurge = runNilmDisaggregation(125.4, householdInventory, null, {
  voltage: 230,
  manualLockApplianceId: "app-laptop"
});
assert.equal(lockedSurge.status, "matched");
assert.equal(lockedSurge.method, "manual_lock");
assert.equal(lockedSurge.primaryMatch?.id, "app-laptop");
assert.equal(lockedSurge.activeAppliances?.[0]?.attributedWatts, 125.4, "Manual lock must attribute real measured live watts");

const lockedSleep = runNilmDisaggregation(18.2, householdInventory, null, {
  voltage: 230,
  manualLockApplianceId: "app-laptop"
});
assert.equal(lockedSleep.status, "matched");
assert.equal(lockedSleep.method, "manual_lock");
assert.equal(lockedSleep.activeAppliances?.[0]?.attributedWatts, 18.2, "Manual lock must track low-power dips below -15%");
console.log("✔ Replay 9: Manual single-appliance lock bypasses ±15% bounds with true live watts passed");

// =========================================================================
// Test 10: Variable Load Session Continuity & Accurate Peak Under Manual Lock
// =========================================================================
const lockTracker = new ApplianceSessionTracker();
const lockWattsStream = [45, 45, 45, 125.4, 90.0, 18.2, 68.5];
let lockHist = [];
for (let i = 0; i < lockWattsStream.length; i++) {
  const w = lockWattsStream[i];
  lockHist = [...lockHist.slice(-11), w];
  const res = runNilmDisaggregation(w, householdInventory, null, {
    voltage: 230,
    powerHistory: lockHist,
    manualLockApplianceId: "app-laptop"
  });
  lockTracker.step({
    nowMs: 1_700_001_000_000 + i * 2000,
    deviceId: "smart-wire-01",
    isLive: true,
    isOfflineDrop: false,
    nilmResult: res,
    rate: 14.83
  });
}
const lockSnap = lockTracker.getSnapshot();
assert.equal(lockSnap.activeSessions.length, 1, "Single locked session must stay open across 18W..125W swings");
assert.equal(lockSnap.activeSessions[0].disaggregationMethod, "manual_lock");
assert.equal(lockSnap.activeSessions[0].peakWatts, 125.4, "Peak watts must capture full 125.4W surge instead of static 45W");
assert.ok(lockSnap.activeSessions[0].usageKwh > 0, "Session energy must accumulate continuously across spikes");
console.log("✔ Replay 10: Manual lock continuous variable-wattage session tracking passed");

// =========================================================================
// Test 11: Multi-Mode Single Match Sort & Multi-Mode Subset-Sum Separation
// =========================================================================
const modeRiceCooker = {
  id: "app-cooker",
  name: "Rice Cooker",
  category: "cooking_thermal",
  signatureWatts: 35, // Keep-Warm default saved on profile
  baselineWatts: 1,
  minWatts: 30,
  maxWatts: 560,
  monthlyCap: 0,
  tolerancePct: 0.2,
  calibratedAt: "2026-11-14T00:00:00.000Z",
  modes: [
    { name: "Keep Warm", watts: 35, dailyHours: 4 },
    { name: "Cook Mode", watts: 550, dailyHours: 1.5 }
  ]
};
const competingOven = {
  id: "app-oven",
  name: "Mini Toaster Oven",
  category: "cooking_thermal",
  signatureWatts: 480,
  baselineWatts: 1,
  minWatts: 380,
  maxWatts: 580,
  monthlyCap: 0,
  tolerancePct: 0.2,
  calibratedAt: "2026-11-14T00:00:00.000Z"
};

// Without PF, 550W must pick Cook Mode (550W, delta 0W) over competing 480W oven (delta 70W)
const modeSingleMatch = runNilmDisaggregation(550, [competingOven, modeRiceCooker], null, {
  voltage: 230
});
assert.equal(modeSingleMatch.primaryMatch?.id, "app-cooker", "Mode-matched expectedWatts delta must beat stale signatureWatts");

// Multi-mode subset sum: Rice Cooker Keep Warm (35W) + Desk Fan (65W) = 100W total
const multiModeCombo = runNilmDisaggregation(100, [modeRiceCooker, fan], null, {
  voltage: 230
});
assert.equal(multiModeCombo.isMultiLoad, true);
const comboIds = new Set((multiModeCombo.activeAppliances ?? []).map((a) => a.appliance.id));
assert.equal(comboIds.has("app-cooker") && comboIds.has("app-fan"), true, "Subset-sum must test all modes, not just highest/closest-to-total mode");
console.log("✔ Replay 11: Multi-mode expectedWatts sorting & subset-sum mode expansion passed");
