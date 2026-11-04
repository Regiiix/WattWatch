# Appliance Energy Awareness & Next.js + Supabase Migration Notes

## 1. Product Purpose & Boundary Decision

WattWatch is positioned as an IoT-based appliance energy-monitoring and awareness system. Appliance-level measurement and comparison are the primary purpose. Monthly peso values remain available, but they are explicitly presented as cost projections rather than the household's official electricity bill.

### Why the system was reframed

The system measures one monitored extension-wire circuit, not every appliance in the home. A monthly bill value based on one circuit, assumed daily hours, and a configurable electricity rate cannot be treated as an exact utility bill. The new wording makes that boundary visible while retaining the practical value of measured appliance data.

---

## 2. Full-Stack Migration to Next.js + Supabase (v2.0)

### Architectural Motivation

The original prototype used Vanilla HTML/JS with Firebase Realtime Database and Firebase Custom Tokens (`DEVICE_CUSTOM_TOKEN`). In Firebase, custom tokens expire 1 hour after issuance, and the ESP32 could not mint new tokens without embedding a private Admin Service Account key on the microcontroller—meaning power outages or Wi-Fi changes after 1 hour caused the ESP32 to lose write access until reflashed.

Migrating to **Next.js (App Router, TypeScript)** + **Supabase (PostgreSQL + Row-Level Security + Realtime + Email/Password Auth)** permanently resolved this hardware limitation while hardening multi-user isolation:

1. **Permanent ESP32 Hardware Authentication (Zero 1-Hour Expiry)**:
   - The ESP32 stores a permanent `DEVICE_API_KEY` in `firmware/smart_meter/secrets.h` (generated via `npm run provision`).
   - Only the SHA-256 hash (`device_key_hash`) is stored in `public.devices` in PostgreSQL.
   - Every 2 seconds, the ESP32 invokes the `SECURITY DEFINER` RPC `public.ingest_device_telemetry` over HTTPS (`/rest/v1/rpc/ingest_device_telemetry`), which verifies `encode(digest(p_device_key, 'sha256'), 'hex') = device_key_hash`, updates live telemetry (`voltage`, `current`, `power`, `energy`, `frequency`, `pf`, `pairing_code`), and returns `{"hasPairedUser": true|false}` in a single round-trip.
   - Power outages, router reboots, or switching Wi-Fi networks via the `WattWatch-Setup` captive portal never require reflashing a token.

2. **Email/Password Authentication Only (Zero Anonymous Auth)**:
   - Anonymous authentication is completely disabled and rejected at both the client (`!user.is_anonymous`) and PostgreSQL RLS layer (`public.is_verified_user()`).

3. **Multi-Account Pairing Leases & Relational Data Isolation**:
   - All 7 PostgreSQL tables (`devices`, `device_owners`, `user_devices`, `user_calibrations`, `user_history`, `user_sessions`, `user_settings`) enforce strict Row-Level Security in [`supabase/schema.sql`](../supabase/schema.sql).
   - Any signed-in user can pair with the physical unit using the 6-digit OLED code via `public.pair_device`, which grants a 24-hour continuous lease in `public.device_owners` backed by a 15-minute background client keep-alive heartbeat, while keeping calibrated appliances (`user_devices`), history (`user_history`), and budgets strictly isolated per user (`auth.uid() = user_id`).

4. **24-Hour Continuous Hardware Lease & Client Keep-Alive Heartbeat**:
   - The initial 10-minute lease was prone to timeout during unattended appliance cycle monitoring.
   - `public.pair_device` was updated in `supabase/schema.sql` to grant `active_until = now() + interval '24 hours'`.
   - `src/hooks/useDeviceTelemetry.ts` runs a 15-minute background timer that transparently refreshes the lease window if the user keeps the tab open.
   - Live telemetry is never blocked by inactivity, while any new pairing code entry or account sign-out cleanly reassigns ownership.

5. **Cloud Multi-Device Synchronization (`user_devices` & `user_settings`)**:
   - Appliance inventories and user preferences migrated from volatile `localStorage` to Supabase PostgreSQL.
   - Real-time bi-directional synchronization via `supabase.channel('user-devices-channel')` and `user-settings-channel` ensures appliance additions or calibration edits made on a phone immediately reflect on a laptop or desktop dashboard without manual page refreshes.

6. **UI/UX Modernizations**:
   - **Persistent Standby Arc Gauges**: Active, Apparent, and Reactive power gauges are continuously rendered in all states, preventing visual gauge disappearance and layout jumping.
   - **Telemetry Freshness & Heartbeat**: A 25-second watchdog with an animated pulsing heartbeat signal and interactive diagnostic popover distinguishes active readings from idle or disconnected states.
   - **NILM Active Appliance Load Recognition**: Matches live active wattage against calibrated appliance profiles within a $\pm 15\%$ tolerance band, surfacing dynamic active badges and appliance icons.
   - **Household Monthly Budget Tracker**: Tracks estimated monthly electricity spend against a configurable limit with semantic alert tiers (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$).
   - **Tactile Toast Notifications**: Replaced browser alerts with accessible, auto-dismissing toast notifications.
   - **Executive Energy Summary (Print / PDF)**: Styled one-click printable summary with `@media print` formatting for academic reports.

---

## 3. Current Calculation Model

```text
corrected appliance watts = max(0, measured average watts - ESP32 baseline watts)
monthly energy (kWh) = corrected appliance watts x expected hours per day x 30 / 1000
monthly cost (PHP) = monthly energy x electricity rate
```

The calculation is useful for comparing appliances and exploring usage scenarios. It is not a prediction of the complete household utility bill.

---

## 4. How to Describe the System in the Capstone

Recommended description:

> WattWatch is an IoT-based appliance energy-monitoring and awareness system that uses calibrated consumption measurements to help users understand appliance behavior, compare energy use, and view transparent monthly energy and cost projections.

Use **observed**, **measured**, and **projected** carefully:

- **Observed/measured:** values received from the ESP32 during a live reading or calibration test (with ESP32 baseline idle draw subtracted).
- **Projected:** values calculated from measured appliance behavior and user-provided usage assumptions.
- **Official bill:** not produced by this system; the utility provider remains authoritative.

---

## 5. Automated Test Evidence

The repository includes six automated Node-based verification suites:

```bash
npm test
npm run test:e2e
npm run test:all
```

- `tests/unit.test.js`: Verifies reading normalization, monthly appliance-energy projection, calibration quality classification, ESP32 baseline subtraction, and currency formatting (12 assertions).
- `tests/responsive.test.js`: Verifies mobile and desktop breakpoints, safe-area insets, modals, navigation tabs, and touch targets.
- `tests/features.test.js`: Executes all 12 interactive UI feature and button flows in a sandboxed DOM environment.
- `tests/integration.test.js`: Verifies the Next.js App Router, API routes (`/api/device/ingest`, `/api/device/pair`), Supabase PostgreSQL schema, and dashboard client contract.
- `tests/acceptance.test.js`: Verifies the end-to-end Next.js + Supabase dashboard contract, permanent-key ESP32 firmware contract, non-anonymous RLS policies, and migrated product purpose.
- `tests/e2e.test.mjs`: Automated End-to-End client test verifying all 19 contract assertions: telemetry freshness watchdog, persistent arc gauges, NILM active load matching ($\pm 15\%$), household budget tracking tiers, appliance combinations, multi-device cloud sync, and 24-hour lease renewal.

The acceptance result is recorded in [capstone/acceptance-test-report.md](capstone/acceptance-test-report.md).
