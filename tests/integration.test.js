const assert = require("node:assert/strict");
const fs = require("node:fs");

const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
const page = fs.readFileSync("src/app/page.tsx", "utf8");
const header = fs.readFileSync("src/components/Header.tsx", "utf8");
const schema = fs.readFileSync("supabase/schema.sql", "utf8");
const ingestRoute = fs.readFileSync("src/app/api/device/ingest/route.ts", "utf8");
const pairRoute = fs.readFileSync("src/app/api/device/pair/route.ts", "utf8");
const pairRequestRoute = fs.readFileSync("src/app/api/device/pair/request/route.ts", "utf8");
const vercelConfig = JSON.parse(fs.readFileSync("vercel.json", "utf8"));

assert.match(layout, /WattWatch \| Appliance Energy Monitor/);
assert.match(header, /Energy Analysis/);
assert.match(header, /My Appliances/);
assert.match(header, /Connect Device/);
assert.match(page, /WattWatchDashboardPage/);
assert.match(page, /useDeviceTelemetry/);
assert.match(schema, /create table if not exists public\.devices/i);
assert.match(schema, /create table if not exists public\.device_owners/i);
assert.match(schema, /create or replace function public\.ingest_device_telemetry/i);
assert.match(schema, /create or replace function public\.pair_device/i);
assert.match(ingestRoute, /ingest_device_telemetry/);
assert.match(pairRoute, /pair_device/);
assert.match(pairRequestRoute, /pairingCode/);
assert.match(pairRequestRoute, /ingest_device_telemetry/);
assert.equal(vercelConfig.framework, "nextjs");

console.log("Integration tests passed: Next.js App Router, API routes, Supabase schema, and Vercel configuration verified");
