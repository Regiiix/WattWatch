const assert = require("node:assert/strict");
const fs = require("node:fs");

const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
const page = fs.readFileSync("src/app/page.tsx", "utf8");
const header = fs.readFileSync("src/components/Header.tsx", "utf8");
const appliances = fs.readFileSync("src/components/AppliancesView.tsx", "utf8");
const firmware = fs.readFileSync("firmware/smart_meter/smart_meter.ino", "utf8");
const provisioner = fs.readFileSync("device-provisioning/provision-device.js", "utf8");
const schema = fs.readFileSync("supabase/schema.sql", "utf8");
const vercelConfig = JSON.parse(fs.readFileSync("vercel.json", "utf8"));

// Next.js App Router & Metadata
assert.match(layout, /WattWatch \| Appliance Energy Monitor/);
assert.match(layout, /IoT-based appliance energy monitoring and awareness/);
assert.match(page, /WattWatchDashboardPage/);
assert.match(header, /Energy Analysis/);
assert.match(appliances, /Measure ESP32 Baseline/);
assert.match(appliances, /Calibrate Appliance/);

// Firmware contract
assert.match(firmware, /#define DEVICE_ID "smart-wire-01"/);
assert.match(firmware, /\/rest\/v1\/rpc\/ingest_device_telemetry/);
assert.match(firmware, /const unsigned long sendInterval = 2000/);
assert.match(firmware, /#include "secrets\.h"/);
assert.match(firmware, /DEVICE_API_KEY/);
assert.match(firmware, /Reading V=/);
assert.match(firmware, /Serial Monitor baud: 115200/);
assert.match(firmware, /currentTimestampMs/);
assert.match(firmware, /Code: %06u/);
assert.doesNotMatch(firmware, /#define DEVICE_CUSTOM_TOKEN "eyJ/);

// Provisioning contract
assert.match(provisioner, /secretsPath/);
assert.match(provisioner, /DEVICE_API_KEY/);
assert.doesNotMatch(provisioner, /writeFileSync\(firmwarePath/);

// Supabase RLS & Vercel
assert.match(schema, /is_anonymous/);
assert.match(schema, /public\.is_verified_user\(\)/);
assert.match(schema, /active_until > now\(\)/);
assert.equal(vercelConfig.framework, "nextjs");

console.log("Acceptance software checks passed: Pure Next.js + Supabase dashboard, permanent-key ESP32 firmware contract, RLS policies, and Vercel configuration");
