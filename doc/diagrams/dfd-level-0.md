# Data Flow Diagram (DFD) Level 0 - Core System Architecture

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Overview in Plain Language
The Data Flow Diagram (DFD) Level 0 decomposes the **WattWatch** system (`Process 0.0`) into **6 core processes** (`1.0` to `6.0`) and **9 data stores** (`D1` to `D9`). Every process maintains 1-to-1 Parent-Child Boundary Balance with the exploded Level 1 diagrams (`dfd-level-1-process-1` through `dfd-level-1-process-6`), tracing hardware metrology, button-free 20x4 I2C LCD display (`0x27`), `"WattWatch-Setup"` captive portal Wi-Fi provisioning, multi-IP DNS failover + L4 self-healing, 60-slot offline RAM buffering, 45-second direct pairing gate with paired-only auth persistence & cross-device sign-out, zero-load calibration with dual-store realtime appliance sync, 4-stage physics NILM, **3-step Timed Manual Lock (`1m`–`72h`, `configure_manual_tracking_lock` + `ingest_device_telemetry` + `15s` `pg_cron` sweep + `pg_net` closed-app Web Push)**, **server-sample-verified Wi-Fi outage logs (`D8 -> D5`)**, proactive overload/budget/left-on alerts (`alertRules`), and light-default PWA dashboard reporting.

### External Entities
- **ELECTRICAL APPLIANCE (`E1`)**: Physical household load (resistive, motor/inductive, inverter/VFD, SMPS) plugged into the WattWatch smart outlet.
- **HOUSEHOLD CONSUMER (`E2`)**: Homeowner or tenant reading the continuous button-free 20x4 I2C LCD (`0x27`), connecting via 1-tap Direct Account Pairing (45s live presence gate), calibrating & realtime-syncing saved appliances, configuring tariff/budget/alert thresholds, choosing Auto NILM or the 3-step Timed Manual Lock wizard, receiving closed-app Web Push completion notifications, inspecting server-verified Offline Logs, and downloading CSV/PDF reports.

### Data Stores (`D1` – `D9`)
- **D1: `devices` (Meter & Pair State)**: Real-time electrical cache (`voltage`, `current`, `power`, `energy`, `frequency`, `pf`, `timestamp_source`, `updated_at_ms`, `fillfactor = 70`) and legacy internal pairing fields.
- **D2: `device_owners` (Lease & Lock)**: Exclusive active 24-hour user lease (`active_until`, partial unique index `WHERE (paired = true)`), per-user energy baselines (`initial_energy`, `accumulated_kwh`), and Timed Manual Lock state columns (`manual_lock_*`, including `manual_lock_duration_sec` and `manual_lock_expires_at`, with `supabase_realtime` enabled) powering 24/7 server-side tracking and `trg_device_owners_manual_lock` auto-finalization.
- **D3: `user_devices` (Appliances)**: Calibrated appliance signatures (`signature_watts`, `min_watts`, `max_watts`, `modes`, `daily_hours`, `category`, default `±20%` tolerance) kept synchronized with `user_settings["appliances"]` via realtime sync.
- **D4: `user_history` (Daily Rollup)**: Daily energy consumption rollups (`date_key`, `kwh`, `mode`, Asia/Manila) per user.
- **D5: `user_settings` (Prefs & Sync)**: Utility tariff rate (PHP/kWh), monthly budget cap, baseline offset, alert thresholds (`alert_prefs`), server-verified outage logs (`offline_logs` & `offline_logs_cleared_at`), theme preference (`theme_preference`), session clear timestamp (`sessions_cleared_at`), and backup `appliances` JSON catalog for non-destructive dual-store sync.
- **D6: `user_calibrations` (Trials)**: Raw and baseline-subtracted calibration trial arrays (`baseline_watts`, `signature_watts`, `samples`).
- **D7: `user_sessions` (NILM & Lock)**: Active, `grace_hold` (`120s` live-AC standby or `<10V` blackout hold), and `completed` appliance sessions (`device_id`, `category`, `status`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method` incl. `manual_lock`, `target_duration_sec`, `completion_reason`, `completion_notified_at`, `usage_kwh`, `cost`, `started_at`, `last_seen_at`, `ended_at`).
- **D8: `device_telemetry_samples`**: Downsampled time-series telemetry history inserted inside `ingest_device_telemetry()` whenever `>= 10 seconds` elapse or power changes by `>= 3.0 W` (indexed on `(device_id, recorded_at desc)`), used for background Auto Detect catch-up and server-verified `>= 45s` Wi-Fi outage detection.
- **D9: `push_subscriptions` (Web Push)**: User-scoped Web Push endpoints (`endpoint`, `p256dh`, `auth`, `device_label`) used by `_dispatch_manual_lock_completion_push()` (`pg_net` -> `send-lock-notification` Edge Function) for closed-app lock completion alerts.

---

## 3. The 6 Core Processes

### Process 1.0: Measure Power & Send to Cloud
- **What it does**: Samples 230V AC telemetry at `1 Hz` (`1,000ms`) via PZEM-004T (maintaining zero-load heartbeats on `NAN`), manages NVS Wi-Fi credentials with RAM password zeroization and button-free `"WattWatch-Setup"` captive portal fallback, runs multi-IP DNS failover (`8.8.4.4`/`1.1.1.1`), L4 self-healing watchdog, and `60s` hardware WDT, buffers up to `60` downsampled samples in RAM every `10s` after a `12s` offline grace period, dispatches readings at `1 Hz` (draining up to `5` buffered frames/cycle) over persistent TLS (`setReuse(true)`) to `ingest_device_telemetry`, writes `D1` & `D8`, executes 24/7 server-side Timed Manual Lock accumulation (`D2 -> D7`) with `expires_at` timer proration, PZEM `ΔkWh` outage diffing, `<10V` blackout freeze, `120s` live-AC auto-unlock (`D2`), `15s pg_cron` expiry sweep (`_finalize_expired_manual_locks`), and `pg_net` closed-app Web Push dispatch (`D9 -> E2`), while rendering continuous all-in-one telemetry with span-level diffing on the `20x4` I2C LCD (`0x27`).
- **Incoming Data**: `Electricity Draw` (`E1`), `Sync Ack & Device State` (`D1`), `Lock Config & Timer` (`D2`), `Push Endpoints` (`D9`).
- **Outgoing Data**: `Save Live Readings` (`D1`), `Downsample 10s / 3W` (`D8`), `Auto / Timer Unlock` (`D2`), `Save 24/7 Timed Lock` (`D7`), `20x4 LCD V/A/W & Status` (`E2`), `Closed-App Lock Push` (`E2`).

### Process 2.0: Connect Meter to Account
- **What it does**: Executes 1-tap Direct Account Pairing (`claim_device_lease`) within the **45-second live hardware presence gate** (`PAIRING_PRESENCE_GATE_WINDOW_MS = 45000`, aligned with dashboard presence), verifies single-owner exclusivity (`check_device_lease` & `idx_unique_active_device_owner`), enables **paired-only persistent login (`pairedAuthStorage`)**, automatically renews active 24-hour sliding leases every 15 minutes (`renew_device_lease`), supports cross-device global sign-out, and cleanly banks `accumulated_kwh` on explicit unpair (`unpair_device`) or expiry while `trg_device_owners_manual_lock` safely finalizes any active Manual Lock session.
- **Incoming Data**: `1-Tap Pair / Unpair` (`E2`), `45s Live Signal & Energy` (`D1`).
- **Outgoing Data**: `Save 24h Lease & kWh` (`D2`), `24h Lease & Persistent Auth` (`E2`).

### Process 3.0: Learn Appliance Power Use
- **What it does**: Captures the standby idle baseline (`~0.8W`), gates calibration quick-pair CTAs by live plug status, samples active appliance draw (`V, A, W, PF`) across single or multi-setting modes (`modes`), subtracts baseline (`P_net = max(0, P_raw - P_baseline)`), and persists calibrated profiles non-destructively across both `D3: user_devices` and `D5: user_settings["appliances"]` (`mergeCloudAppliances` + `user-sync` realtime channel) alongside `D6` trial logs.
- **Incoming Data**: `Calibrate / Edit Load` (`E2`), `Live Power Samples (W)` (`D1`).
- **Outgoing Data**: `Save & Sync Appliances` (`D3`), `Sync Backup & Baseline` (`D5`), `Save Calibration Trial` (`D6`), `Calibration Saved` (`E2`).

### Process 4.0: Calculate Electric Bill & Usage
- **What it does**: Computes isolated per-user energy consumption (`accumulated_kwh + max(0, energy - initial_energy)`), integrates appliance session kWh trapezoidally (`<= 45s` step cap) with Timed Manual Lock `expires_at` boundary proration, PZEM `ΔkWh` outage bridging, and `<10V` blackout hold protection, verifies genuine hardware `>= 45s` Wi-Fi outages from `D8: device_telemetry_samples` (`detectOfflineEnergyLogsFromSamples` -> `D5: offline_logs`, preventing false tab-resume outage logs), applies utility tariff (PHP/kWh), projects 30-day bills, and records daily rollups.
- **Incoming Data**: `Total Meter kWh` (`D1`), `User Lease Baseline` (`D2`), `Verified Outage Samples` (`D8`), `Price (Pesos/kWh)` (`D5`).
- **Outgoing Data**: `Save Verified Offline Logs` (`D5`), `Save Daily History` (`D4`).

### Process 5.0: Overload & Proactive Safety Alerts
- **What it does**: Evaluates active wattage against **1500W Safe**, **1800W High Load Caution**, and **2200W+ Critical Overload** limits, monitors user-configured sustained high-load draw (`>= highLoadWatts` for `>= 30s`), evaluates `80% / 100%` monthly budget cap warnings, and checks active sessions (`D7`) for continuous left-on appliance runtime reminders (`>= leftOnReminderHours`, e.g., `6h`), dispatching safety banners, toast warnings, and browser alerts.
- **Incoming Data**: `Live Active Watts` (`D1`), `Alert Prefs & Budget Cap` (`D5`), `Active Runtime Hours` (`D7`).
- **Outgoing Data**: `Overload, Budget & Left-On Alerts` (`E2`).

### Process 6.0: Show Web Dashboard & 4-Stage NILM
- **What it does**: Computes 3-state presence hysteresis (`ONLINE <= 18s`, `DELAYED 18–35s`, `OFFLINE > 45s`) with server clock-skew compensation and `visibilitychange`/`focus`/`pageshow` immediate resync; executes the **4-Stage Physics NILM Engine** (ZIP voltage normalization `α = 2/1/0.25/0`, `(P, PF, Q, I)` matching, transient/inrush guard, bounded 0-1 subset-sum `N <= 24, K <= 5` with vector PF aggregation); runs **Background Auto Detect Catch-Up (`reconcileTelemetrySamplesIntoSessions` on `D8`)** on tab reload/wake; drives the **3-step Timed Manual Lock Wizard (`ManualLockConfirmModal`, `1m`–`72h` or unlimited, `configure_manual_tracking_lock` <-> `D2` via `supabase_realtime`)** with live countdown progress bar, Web Push subscription arming (`D9`), completion alerts, and `<10V` blackout immunity; manages **`ApplianceSessionTracker`** (`N_on=3 / N_off=5 / 120s GRACE_HOLD`); syncs cross-device settings/theme (`user-sync` realtime, light mode default); and renders `next/dynamic` PWA views (scrubbable sparkline, 7-day bar chart, verified Offline Logs card, completed end times, and CSV/PDF reports).
- **Incoming Data**: `Live V, W, A, PF & Hz` (`D1`), `Sample History` (`D8`), `Sync Timed Lock` (`D2`), `Saved Appliance Profiles` (`D3`), `Daily History Log` (`D4`), `Budget, Prefs & Offline Logs` (`D5`), `Settings, Auto / 3-Step Lock` (`E2`).
- **Outgoing Data**: `Save Timed Lock` (`D2`), `Save Tariff, Budget & Prefs` (`D5`), `Save Usage Session` (`D7`), `Save Push Subscription` (`D9`), `Presence, Sessions, Alerts & PDF/CSV` (`E2`).
