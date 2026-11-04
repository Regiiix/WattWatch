# WattWatch Acceptance Test Report

**Test date:** 2026-10-30  
**System:** WattWatch | Appliance Energy Monitor (Next.js + Supabase Edition)  
**Architecture:** Next.js App Router + Supabase PostgreSQL / Realtime / RLS + ESP32 Permanent API Key  
**Result:** Software acceptance passed (all 6 automated test suites verified: unit, responsive, feature, integration, acceptance, and E2E); physical hardware acceptance pending

## 1. Automated acceptance checks

| Acceptance item | Result | Evidence |
|---|---|---|
| Next.js + Supabase dashboard contract | PASS | `tests/acceptance.test.js` and `tests/integration.test.js` verified |
| Browser title uses migrated product name | PASS | `WattWatch \| Appliance Energy Monitor` |
| Dashboard describes appliance energy awareness | PASS | Migrated purpose subtitle is present |
| Energy Analysis view is present | PASS | Dashboard HTML contract check |
| Appliance calibration workflow & baseline subtraction | PASS | Baseline controls and `getCorrectedCalibrationWatts(avg, baseline)` verified |
| Appliance comparison data path is present | PASS | Appliance tray and `measurementConfidence` integration checks |
| Firmware uses `smart-wire-01` & OLED pairing code | PASS | Firmware contract check (`Code: %06u` on OLED waiting display) |
| Firmware publishes via permanent `DEVICE_API_KEY` | PASS | `/rest/v1/rpc/ingest_device_telemetry` source contract check (zero 1-hour expiry) |
| Firmware publish interval is two seconds | PASS | `sendInterval = 2000` source check |
| Supabase non-anonymous RLS policy is present | PASS | `public.is_verified_user()` blocks `is_anonymous = true` across all tables |
| Supabase 24-hour pairing lease RPC & RLS rule | PASS | `public.pair_device` (`active_until = now() + interval '24 hours'`) verified in `supabase/schema.sql` |
| Client-side 15-minute keep-alive heartbeat | PASS | `src/hooks/useDeviceTelemetry.ts` renewable lease timer verified |
| Multi-device appliance persistence (`public.user_devices`) | PASS | Schema RLS, bi-directional sync & Realtime publication verified |
| Multi-device settings persistence (`public.user_settings`) | PASS | User tariff & budget synchronization verified |
| Persistent Standby Arc Gauges | PASS | Active, Apparent, and Reactive Power gauges remain visible in all states |
| Telemetry freshness watchdog & animated heartbeat signal | PASS | 25-second watchdog and offline popover verified in `tests/e2e.test.mjs` |
| NILM active appliance load recognition ($\pm 15\%$) | PASS | Real-time appliance matching and active badges verified in `tests/e2e.test.mjs` |
| Household monthly budget tracker & semantic tiers | PASS | Emerald ($<80\%$), Amber ($80\text{--}100\%$), Red Alert ($>100\%$) verified in `tests/e2e.test.mjs` |
| Unit tests (`tests/unit.test.js`) | PASS | 12 assertions passed (including ESP32 baseline subtraction) |
| Responsive contract tests (`tests/responsive.test.js`) | PASS | Breakpoints, safe areas, modals, navigation, and log drawer verified |
| Interactive feature & button suite (`tests/features.test.js`) | PASS | All 12 comprehensive feature and button tests passed |
| Integration tests (`tests/integration.test.js`) | PASS | Next.js App Router, API routes, Supabase schema, and client bridge verified |
| Acceptance contract tests (`tests/acceptance.test.js`) | PASS | Full system specification and boundary checks verified |
| Automated End-to-End Suite (`tests/e2e.test.mjs`) | PASS | All 19 assertions passed (telemetry, NILM, budget, combos, keep-alive) |

## 2. Hardware acceptance items requiring physical evidence

These items are not marked as passed because they require the assembled device, Serial Monitor, electrical test equipment, or qualified inspection:

| Acceptance item | Status | Evidence still required |
|---|---|---|
| ESP32 Wi-Fi provisioning | PENDING | Serial Monitor output, OLED photo, and successful reconnect test |
| Supabase permanent device-key ingestion | PENDING | Serial Monitor `Supabase telemetry sync OK (200)` output and `public.devices` row screenshot |
| Live payload every two seconds | PENDING | Timestamped Supabase `public.devices` observation while device is running |
| Dashboard values match Supabase payload | PENDING | Matching dashboard and database screenshots |
| Pairing and 24-hour lease | PENDING | Signed-in pairing test using 6-digit OLED code, 24-hour lease grant in public.device_owners, 15-minute keep-alive heartbeat, and unpair/sign-out result |
| PZEM and OLED readings | PENDING | Idle/load readings from OLED, Serial Monitor, Supabase, and dashboard |
| Reference-meter accuracy | PENDING | At least three loads with reference watts, WattWatch watts, difference, and error percentage |
| Calibration and baseline correction | PENDING | Baseline result, appliance test result, saved profile, and second-appliance record |
| Wi-Fi/Supabase/PZEM failure recovery | PENDING | Recorded offline, reconnect, sensor-error, and recovery tests |
| Mains safety | PENDING | Enclosure photographs, wiring diagram, ratings, and qualified inspection record |

## 3. Hardware test procedure

Run the physical checks in [firmware/HARDWARE_VALIDATION.md](../../firmware/HARDWARE_VALIDATION.md). Complete low-voltage, Wi-Fi, Supabase ingestion, and pairing checks before connecting an AC load. Do not handle exposed mains wiring while powered.

For reference-meter validation, record at least three samples for each test load:

| Test load | Reference W | WattWatch W | Difference W | Error % |
|---|---:|---:|---:|---:|
| Lamp | | | | |
| Fan | | | | |
| Other | | | | |

Calculate:

```text
error percentage = abs(WattWatch - reference) / reference x 100
```

## 4. Acceptance conclusion

The software portion is ready for hardware demonstration. The complete system must not be described as fully accepted until the pending physical checks are performed and their evidence is attached. In particular, no sensor accuracy percentage should be claimed until comparison with a trusted reference meter is complete.
