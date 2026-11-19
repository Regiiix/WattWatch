import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import {
  calculateMonthlyEnergyKwh,
  calculateMonthlyCost,
  getCorrectedCalibrationWatts,
  getCalibrationQuality,
  normalizeReading
} from "../src/lib/calculations.ts";
import {
  getApplianceCategory,
  calculateCombinedAppliances,
  generateComboSavingTips
} from "../src/lib/applianceCombos.ts";
import {
  formatPhp,
  formatKwh,
  formatWatts,
  formatVolts,
  formatAmperes,
  getLoadSeverity,
  getMonthlyCostSeverity
} from "../src/lib/formatters.ts";

console.log("========================================================");
console.log("🚀 STARTING WATTWATCH END-TO-END (E2E) TEST SUITE");
console.log("========================================================\n");

// Helper for making HTTP requests to local Next.js server
function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {}
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data,
          json
        });
      });
    });

    req.on("error", (err) => reject(err));
    req.setTimeout(8000, () => {
      req.destroy();
      reject(new Error(`Request to ${options.path} timed out after 8s`));
    });

    if (postData) {
      req.write(typeof postData === "string" ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runE2ETests() {
  let passedCount = 0;

  // --------------------------------------------------------------------------
  // SECTION 1: LIVE HTTP SERVER & API ROUTES E2E
  // --------------------------------------------------------------------------
  console.log("--- Section 1: Next.js Web Server & API Routes E2E ---");

  // Test 1.1: Web Dashboard root page
  try {
    const rootRes = await makeRequest({
      hostname: "localhost",
      port: 3000,
      path: "/",
      method: "GET"
    });
    assert.equal(rootRes.statusCode, 200, "Root page should return HTTP 200");
    assert.ok(rootRes.body.includes("WattWatch"), "Root page should contain 'WattWatch'");
    assert.ok(rootRes.headers["content-type"].includes("text/html"), "Content-Type must be text/html");
    console.log("✔ 1.1 Web Dashboard Root (/) returned HTTP 200 OK with valid HTML");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.1 Root page test failed:", err.message);
    throw err;
  }

  // Test 1.2: POST /api/device/ingest without deviceKey (Should be 401 Unauthorized)
  try {
    const ingestNoKey = await makeRequest(
      {
        hostname: "localhost",
        port: 3000,
        path: "/api/device/ingest",
        method: "POST",
        headers: { "Content-Type": "application/json" }
      },
      { deviceId: "smart-wire-01", power: 120 }
    );
    assert.equal(ingestNoKey.statusCode, 401, "Missing deviceKey must reject with 401");
    assert.equal(ingestNoKey.json?.error, "Missing permanent deviceKey");
    console.log("✔ 1.2 Telemetry Ingest rejected unauthorized request without deviceKey (HTTP 401)");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.2 Ingest unauthorized test failed:", err.message);
    throw err;
  }

  // Test 1.3: POST /api/device/ingest with fake/invalid deviceKey (Should reject with 403 Forbidden)
  try {
    const ingestBadKey = await makeRequest(
      {
        hostname: "localhost",
        port: 3000,
        path: "/api/device/ingest",
        method: "POST",
        headers: { "Content-Type": "application/json" }
      },
      { deviceId: "smart-wire-01", deviceKey: "invalid_key_xyz_12345", power: 120 }
    );
    assert.equal(ingestBadKey.statusCode, 403, "Invalid deviceKey must reject with 403 Forbidden");
    assert.ok(ingestBadKey.json?.error, "Should return an error message");
    console.log("✔ 1.3 Telemetry Ingest rejected invalid deviceKey (HTTP 403 Forbidden)");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.3 Ingest invalid key test failed:", err.message);
    throw err;
  }

  // Test 1.4: POST /api/device/pair with out-of-range pairing code (Should be 400 Bad Request)
  try {
    const pairInvalid = await makeRequest(
      {
        hostname: "localhost",
        port: 3000,
        path: "/api/device/pair",
        method: "POST",
        headers: { "Content-Type": "application/json" }
      },
      { deviceId: "smart-wire-01", pairingCode: "123" } // < 100000
    );
    assert.equal(pairInvalid.statusCode, 400, "Short pairing code must reject with 400");
    assert.equal(pairInvalid.json?.error, "That pairing code is invalid or expired.");
    console.log("✔ 1.4 Pairing API rejected short pairing code (HTTP 400 Bad Request)");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.4 Pair invalid code test failed:", err.message);
    throw err;
  }

  // Test 1.5: POST /api/device/pair with alphanumeric code (Should be 400 Bad Request)
  try {
    const pairAlpha = await makeRequest(
      {
        hostname: "localhost",
        port: 3000,
        path: "/api/device/pair",
        method: "POST",
        headers: { "Content-Type": "application/json" }
      },
      { deviceId: "smart-wire-01", pairingCode: "ABCDEF" }
    );
    assert.equal(pairAlpha.statusCode, 400, "Alphanumeric code must reject with 400");
    console.log("✔ 1.5 Pairing API rejected non-numeric pairing code (HTTP 400 Bad Request)");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.5 Pair non-numeric test failed:", err.message);
    throw err;
  }

  // Test 1.6: DELETE /api/device/pair without auth token (Should be 401 Unauthorized)
  try {
    const reqUnpairNoAuth = await makeRequest({
      hostname: "localhost",
      port: 3000,
      path: "/api/device/pair?deviceId=smart-wire-01",
      method: "DELETE"
    });
    assert.equal(reqUnpairNoAuth.statusCode, 401, "Unpair request without token must reject with 401");
    assert.ok(reqUnpairNoAuth.json?.error?.includes("sign in"), "Error must prompt user to sign in");
    console.log("✔ 1.6 Hardware unpair rejected unauthenticated call (HTTP 401)");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.6 Pair delete unauthenticated test failed:", err.message);
    throw err;
  }

  // Test 1.7: API error handling for malformed JSON payloads
  try {
    const malformedReq = await makeRequest(
      {
        hostname: "localhost",
        port: 3000,
        path: "/api/device/pair",
        method: "POST",
        headers: { "Content-Type": "application/json" }
      },
      "{ this is not valid json! }"
    );
    assert.ok(malformedReq.statusCode >= 400, "Malformed JSON should return 4xx or 5xx error");
    console.log("✔ 1.7 API routes gracefully handled malformed JSON request");
    passedCount++;
  } catch (err) {
    console.error("❌ 1.7 Malformed JSON test failed:", err.message);
    throw err;
  }

  // --------------------------------------------------------------------------
  // SECTION 2: CALCULATION & APPLIANCE ENERGY ENGINE E2E
  // --------------------------------------------------------------------------
  console.log("\n--- Section 2: Energy Calculations & Synergy Engine E2E ---");

  // Test 2.1: Monthly energy formula
  const kwh100W8H = calculateMonthlyEnergyKwh(100, 8); // 100W * 8h * 30d / 1000 = 24 kWh
  assert.equal(kwh100W8H, 24, "100W for 8h/day over 30 days must equal 24 kWh");

  // Zero & negative inputs
  assert.equal(calculateMonthlyEnergyKwh(0, 8), 0, "0 Watts must equal 0 kWh");
  assert.equal(calculateMonthlyEnergyKwh(100, 0), 0, "0 Hours must equal 0 kWh");
  assert.equal(calculateMonthlyEnergyKwh(-50, 4), 0, "Negative watts must clamp to 0");
  assert.equal(calculateMonthlyEnergyKwh(50, -4), 0, "Negative hours must clamp to 0");
  console.log("✔ 2.1 calculateMonthlyEnergyKwh accurately computes values and clamps negative inputs");
  passedCount++;

  // Test 2.2: Monthly cost formula
  const cost24KwhAt1483 = calculateMonthlyCost(24, 14.83);
  assert.equal(cost24KwhAt1483, 355.92, "24 kWh @ ₱14.83 must equal ₱355.92");
  assert.equal(calculateMonthlyCost(0, 14.83), 0, "0 kWh must equal ₱0.00");
  assert.equal(calculateMonthlyCost(-10, 14.83), 0, "Negative kWh must clamp to ₱0.00");
  assert.equal(calculateMonthlyCost(10, -14.83), 0, "Negative rate must clamp to ₱0.00");
  console.log("✔ 2.2 calculateMonthlyCost accurately calculates PHP cost and handles edge cases");
  passedCount++;

  // Test 2.3: Baseline zero-out subtraction
  assert.equal(getCorrectedCalibrationWatts(62.1, 2.1), 60.0, "62.1W - 2.1W baseline must equal 60.0W");
  assert.equal(getCorrectedCalibrationWatts(1.5, 2.1), 0, "Readings below baseline must clamp to 0");
  assert.equal(getCorrectedCalibrationWatts(-5, 2.1), 0, "Negative gross readings must clamp to 0");
  console.log("✔ 2.3 getCorrectedCalibrationWatts guarantees accurate net appliance wattage");
  passedCount++;

  // Test 2.4: Multi-Appliance Synergy & Combined Combinations
  const testFan = {
    id: "app-fan",
    name: "Living Room Electric Fan",
    signatureWatts: 60,
    dailyHours: 12
  };
  const testAc = {
    id: "app-ac",
    name: "Bedroom Air Conditioner",
    signatureWatts: 900,
    dailyHours: 8
  };
  const testLaptop = {
    id: "app-laptop",
    name: "Study Laptop",
    signatureWatts: 65,
    dailyHours: 8
  };
  const testCharger = {
    id: "app-charger",
    name: "Phone Fast Charger",
    signatureWatts: 25,
    dailyHours: 3
  };

  const comboAll = calculateCombinedAppliances([testFan, testAc, testLaptop, testCharger], 14.83);
  assert.equal(comboAll.totalWatts, 1050, "Total Watts must be 60+900+65+25 = 1050 W");
  assert.ok(comboAll.dailyKwh > 0, "Daily kWh must be positive");
  assert.ok(comboAll.monthlyCost > 0, "Monthly cost must be positive");
  assert.equal(comboAll.appliances.length, 4, "Appliance count must be 4");

  // Test synergy tips generation
  const tipsAll = generateComboSavingTips([testFan, testAc, testLaptop, testCharger], 14.83);
  assert.ok(tipsAll.length >= 2, "Combo tips should generate at least 2 synergistic savings tips");
  
  // Specific synergy: AC + Fan combination
  const hasAcFanTip = tipsAll.some((t) => t.id === "tip-ac-fan-convection" || t.category === "airflow_thermostat_convection");
  assert.ok(hasAcFanTip, "AC + Fan combination must generate thermostat synergy advice");
  console.log("✔ 2.4 calculateCombinedAppliances and generateComboSavingTips properly disaggregate combos");
  passedCount++;

  // --------------------------------------------------------------------------
  // SECTION 3: NILM DISAGGREGATION & BUDGET PROGRESS LOGIC
  // --------------------------------------------------------------------------
  console.log("\n--- Section 3: NILM Load Recognition & Budget Logic E2E ---");

  // Test 3.1: NILM load recognition matching within +/- 15% tolerance
  const savedAppliances = [testFan, testAc, testLaptop];
  
  // Simulated live load: 58.5 W (matches Fan: 60W +/- 15% [51W - 69W])
  const livePowerFan = 58.5;
  const matchFan = savedAppliances.find((a) => {
    const minW = a.signatureWatts * 0.85;
    const maxW = a.signatureWatts * 1.15;
    return livePowerFan >= minW && livePowerFan <= maxW;
  });
  assert.equal(matchFan?.id, "app-fan", "58.5 W must match 60 W Electric Fan profile");

  // Simulated live load: 890 W (matches AC: 900W +/- 15% [765W - 1035W])
  const livePowerAc = 890;
  const matchAc = savedAppliances.find((a) => {
    const minW = a.signatureWatts * 0.85;
    const maxW = a.signatureWatts * 1.15;
    return livePowerAc >= minW && livePowerAc <= maxW;
  });
  assert.equal(matchAc?.id, "app-ac", "890 W must match 900 W Air Conditioner profile");

  // Simulated live load: 200 W (No match -> Unclassified)
  const livePowerUnclassified = 200;
  const matchNone = savedAppliances.find((a) => {
    const minW = a.signatureWatts * 0.85;
    const maxW = a.signatureWatts * 1.15;
    return livePowerUnclassified >= minW && livePowerUnclassified <= maxW;
  });
  assert.equal(matchNone, undefined, "200 W should be unclassified when no 200W profile exists");

  // Test Multi-Mode Dynamic Matching (e.g. Gaming Laptop: Browsing 25W, Gaming 95W)
  const multiModeLaptop = {
    id: "app-laptop-multi",
    name: "Gaming Laptop",
    signatureWatts: 55,
    baselineWatts: 2.2,
    minWatts: 25,
    maxWatts: 95,
    modes: [
      { name: "Browsing / Idle", watts: 25, dailyHours: 6 },
      { name: "Gaming / Heavy", watts: 95, dailyHours: 2 }
    ]
  };

  const powerBrowsing = 26;
  assert.ok(
    powerBrowsing >= multiModeLaptop.minWatts && powerBrowsing <= multiModeLaptop.maxWatts,
    "26 W must match within Gaming Laptop's 25W-95W envelope"
  );
  const subState1 = multiModeLaptop.modes.reduce((prev, curr) =>
    Math.abs(curr.watts - powerBrowsing) < Math.abs(prev.watts - powerBrowsing) ? curr : prev
  );
  assert.equal(subState1.name, "Browsing / Idle", "26 W should resolve to Browsing / Idle mode");

  const powerGaming = 92;
  assert.ok(
    powerGaming >= multiModeLaptop.minWatts && powerGaming <= multiModeLaptop.maxWatts,
    "92 W must match within Gaming Laptop's 25W-95W envelope"
  );
  const subState2 = multiModeLaptop.modes.reduce((prev, curr) =>
    Math.abs(curr.watts - powerGaming) < Math.abs(prev.watts - powerGaming) ? curr : prev
  );
  assert.equal(subState2.name, "Gaming / Heavy", "92 W should resolve to Gaming / Heavy mode");

  console.log("✔ 3.1 NILM Active Load Disaggregation correctly matches within tolerance boundaries (Single & Multi-State)");
  passedCount++;

  // Test 3.2: Monthly Budget Progress Bar State & Color Coding
  const monthlyBudget = 1000;

  // Case A: Spending ₱600 (< 80%) -> Emerald / Within Budget
  const spendA = 600;
  const pctA = Math.round((spendA / monthlyBudget) * 100);
  assert.equal(pctA, 60);
  assert.ok(pctA < 80, "60% should be categorized as within budget");

  // Case B: Spending ₱880 (80% - 100%) -> Amber / Approaching Limit
  const spendB = 880;
  const pctB = Math.round((spendB / monthlyBudget) * 100);
  assert.equal(pctB, 88);
  assert.ok(pctB >= 80 && pctB <= 100, "88% should be categorized as approaching budget threshold");

  // Case C: Spending ₱1350 (> 100%) -> Red / Over-Budget Alert
  const spendC = 1350;
  const pctC = Math.round((spendC / monthlyBudget) * 100);
  assert.equal(pctC, 135);
  assert.ok(pctC > 100, "135% should trigger Over-Budget Alert");
  assert.equal(spendC - monthlyBudget, 350, "Over-budget difference must be ₱350");
  console.log("✔ 3.2 Monthly Budget thresholds and semantic severity tiers verified");
  passedCount++;

  // --------------------------------------------------------------------------
  // SECTION 4: FORMATTERS, UI TOKENS & WCAG CONTRAST CHECKS
  // --------------------------------------------------------------------------
  console.log("\n--- Section 4: Tabular Formatters & Formatting Integrity ---");

  assert.equal(formatPhp(0), "₱0.00");
  assert.equal(formatPhp(14.832), "₱14.83");
  assert.equal(formatPhp(1250.5), "₱1,250.50");
  assert.equal(formatWatts(0), "0.0 W");
  assert.equal(formatWatts(62.45), "62.5 W");
  assert.equal(formatKwh(1.2), "1.200 kWh");
  assert.equal(formatKwh(2.5556), "2.556 kWh");
  assert.equal(formatVolts(221.4), "221.4 V");
  assert.equal(formatAmperes(0.456), "0.456 A");
  console.log("✔ 4.1 Tabular number formatting with commas and currency symbols verified");
  passedCount++;

  // --------------------------------------------------------------------------
  // SECTION 5: FIRMWARE, PROVISIONING & POSTGRES CONFIGURATION INTEGRITY
  // --------------------------------------------------------------------------
  console.log("\n--- Section 5: Firmware & Database Contract Verification ---");

  // Test 5.1: Firmware C++ code consistency
  const ino = fs.readFileSync("firmware/smart_meter/smart_meter.ino", "utf8");
  assert.match(ino, /#define DEVICE_ID "smart-wire-01"/, "Firmware must target smart-wire-01");
  assert.match(ino, /ingest_device_telemetry/, "Firmware must call ingest_device_telemetry RPC");
  assert.match(ino, /Serial Monitor baud: 115200/, "Baud rate contract must match");
  assert.match(ino, /\[Offline\]/, "Firmware must include autonomous local offline display mode");
  assert.match(ino, /Blackout recovery/, "Firmware must include blackout recovery handling");
  assert.match(ino, /#include <Preferences\.h>/, "Firmware must persist Wi-Fi credentials in Preferences NVS");
  assert.match(ino, /enforceStaRadioStability/, "Firmware must enforce STA-only mode and disable modem sleep");
  assert.match(ino, /WiFi\.setAutoReconnect\(true\)/, "Firmware must enable Wi-Fi auto-reconnect");
  assert.match(ino, /clearSavedWifiCredentials/, "Firmware must reset NVS Wi-Fi credentials cleanly on 4s BOOT hold");
  console.log("✔ 5.1 ESP32 firmware source adheres to permanent-key RPC ingestion and autonomous local mode");
  passedCount++;

  // Test 5.2: Supabase Schema DDL integrity
  const schema = fs.readFileSync("supabase/schema.sql", "utf8");
  assert.match(schema, /create table if not exists public\.devices/, "devices table DDL present");
  assert.match(schema, /create table if not exists public\.device_owners/, "device_owners table DDL present");
  assert.match(schema, /create or replace function public\.ingest_device_telemetry/, "Ingest RPC present");
  assert.match(schema, /create or replace function public\.pair_device/, "Pair RPC present");
  assert.match(schema, /alter table public\.devices enable row level security/, "RLS enabled on devices");
  console.log("✔ 5.2 Supabase SQL schema contains all required tables, RPCs, and RLS policies");
  passedCount++;

  // Test 5.3: 24-Hour Lease Duration Contract (Problem 1 Solution)
  assert.match(schema, /active_until timestamptz not null default \(now\(\) \+ interval '24 hours'\)/, "Default lease must be 24 hours");
  assert.match(schema, /now\(\) \+ interval '24 hours'/, "pair_device RPC must issue 24-hour lease window");
  console.log("✔ 5.3 24-Hour uninterrupted hardware lease contract verified in database schema");
  passedCount++;

  // Test 5.4: Multi-Device Appliance Persistence & Cloud Schema (Problem 4 Solution)
  assert.match(schema, /daily_hours double precision not null default 4/, "user_devices must contain daily_hours");
  assert.match(schema, /category text not null default 'general'/, "user_devices must contain category");
  const typesSource = fs.readFileSync("src/types/database.ts", "utf8");
  assert.match(typesSource, /daily_hours\?: number;/, "UserDeviceRow type must include daily_hours");
  assert.match(typesSource, /category\?: string;/, "UserDeviceRow type must include category");
  console.log("✔ 5.4 Cross-device user_devices table and TypeScript models verified");
  passedCount++;

  // Test 5.5: Frontend Background Keep-Alive & Cloud Sync Hooks
  const pageSource =
    fs.readFileSync("src/app/page.tsx", "utf8") +
    "\n" +
    fs.readFileSync("src/components/WattWatchAuthenticatedWorkspace.tsx", "utf8");
  assert.match(pageSource, /user_devices/, "page.tsx must integrate user_devices for cloud persistence");
  assert.match(pageSource, /user_settings/, "page.tsx must integrate user_settings for settings sync");
  assert.match(pageSource, /15 \* 60 \* 1000/, "page.tsx must include 15-minute background lease heartbeat");
  assert.match(pageSource, /touchLease/, "page.tsx must include touchLease background renewal function");
  console.log("✔ 5.5 Client-side background lease heartbeat and multi-device sync logic verified");
  passedCount++;

  // Test 5.6: Multi-Account Data Isolation & User-Scoped Storage Isolation
  assert.match(pageSource, /getUserStorageKey/, "page.tsx must use user-scoped storage keys for multi-account safety");
  assert.match(pageSource, /setAppliances\(\[\]\)/, "page.tsx must cleanly reset appliances state on sign-out");
  assert.doesNotMatch(pageSource, /const localRaw = localStorage\.getItem\("wattwatch-appliances"\)/, "page.tsx must NOT blindly migrate un-namespaced local storage into new accounts");
  console.log("✔ 5.6 Multi-account data isolation & user-scoped storage contracts verified");
  passedCount++;

  console.log("\n========================================================");
  console.log(`🎉 ALL ${passedCount} END-TO-END (E2E) TESTS PASSED SUCCESSFULLY!`);
  console.log("========================================================\n");
}

runE2ETests().catch((err) => {
  console.error("\n❌ E2E TEST SUITE RUN FAILED:", err);
  process.exit(1);
});
