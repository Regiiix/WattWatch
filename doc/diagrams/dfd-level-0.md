# Data Flow Diagram (DFD) Level 0 - Core System Architecture

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Overview in Plain Language
The Data Flow Diagram (DFD) Level 0 decomposes the **WattWatch** system (`Process 0.0`) into **6 core processes** (`1.0` to `6.0`) and **8 data stores** (`D1` to `D8`). Every process maintains balanced boundary flows tracing hardware telemetry, 16-slot offline RAM buffering, 20-second pairing gate & 24-hour exclusive leases, zero-load calibration, 4-stage physics NILM, active session persistence, overload alerts, and responsive dashboard reporting.

### External Entities
- **ELECTRICAL APPLIANCE**: Physical household load (resistive, motor/inductive, SMPS) plugged into the WattWatch smart outlet.
- **HOUSEHOLD CONSUMER**: Homeowner or tenant reading the physical 16x2 LCD screen, pairing with the 6-digit PIN, calibrating appliances, tracking live sessions, and viewing the responsive web dashboard & PDF/CSV reports.

### Data Stores (`D1` – `D8`)
- **D1: `devices` (Meter & Pair State)**: Real-time electrical cache (`voltage`, `current`, `power`, `energy`, `frequency`, `pf`, `timestamp_source`, `updated_at_ms`, `fillfactor = 70`) and hardened 6-digit pairing state (`pairing_code`, `pairing_requested`, `pairing_requested_at`, `pairing_failed_attempts`).
- **D2: `device_owners` (24h Lease)**: Exclusive active 24-hour user lease (`active_until`, partial unique index `WHERE (paired = true)`) and per-user energy baselines (`initial_energy`, `accumulated_kwh`).
- **D3: `user_devices` (Appliances)**: Calibrated appliance signatures (`signature_watts`, `min_watts`, `max_watts`, `modes`, `daily_hours`, `category`).
- **D4: `user_history` (Daily Rollup)**: Daily energy consumption rollups (`date_key`, `kwh`, `mode`) per user.
- **D5: `user_settings` (Rate & Budget)**: Utility tariff rate (PHP/kWh), monthly budget cap, baseline offset, and onboarding preferences.
- **D6: `user_calibrations` (Trials)**: Raw and baseline-subtracted calibration trial arrays (`baseline_watts`, `signature_watts`, `samples`).
- **D7: `user_sessions` (NILM FSM)**: Active, 90s grace-hold, and completed appliance sessions (`device_id`, `category`, `status`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method`, `usage_kwh`, `cost`, `started_at`, `last_seen_at`, `ended_at`).
- **D8: `device_telemetry_samples`**: Downsampled time-series telemetry history inserted inside `ingest_device_telemetry()` whenever `>= 10 seconds` elapse or power changes by `>= 3.0 W` (indexed on `(device_id, recorded_at desc)`).

---

## 3. The 6 Core Processes

### Process 1.0: Measure Power & Send to Cloud
- **What it does**: Samples 230V AC telemetry every 1,000ms via PZEM-004T (maintaining zero-load heartbeats on `NAN`), buffers up to 16 downsampled samples in RAM every 10s during Wi-Fi dropouts, dispatches readings every 2,000ms over persistent TLS (`setReuse(true)`) to `ingest_device_telemetry` with NTP ordering protection, writes `D1` & downsampled `D8`, and drives the 16x2 LCD (`60s` offline grace fallback or 6-digit code).
- **Incoming Data**: `Electricity Draw` (`E1`), `6-Digit Pair Code` (`D1`).
- **Outgoing Data**: `Save Live Readings` (`D1`), `Downsample 10s / 3W` (`D8`), `LCD V/W & 6-Digit Code` (`E2`).

### Process 2.0: Connect Meter to Account
- **What it does**: Enforces the **20-second server presence gate** (`PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`), generates 5-minute 6-digit codes, protects against brute force (`>= 5` failed attempts lock & rotate code), verifies single-owner exclusivity (`check_device_lease` & `idx_unique_active_device_owner`), binds 24-hour sliding leases without client 3-minute auto-unpair wipes, and banks `accumulated_kwh` on unpair.
- **Incoming Data**: `6-Digit Pair Code` (`E2`), `20s Signal & Code Match` (`D1`).
- **Outgoing Data**: `Save 24h Lease & kWh` (`D2`), `24h Lease Active` (`E2`).

### Process 3.0: Learn Appliance Power Use
- **What it does**: Captures the standby idle baseline (`~0.8W`), samples active appliance draw (`V, A, W, PF`) across single or multi-setting modes (`modes`), subtracts baseline (`P_net = max(0, P_raw - P_baseline)`), and stores calibrated profiles and trial logs.
- **Incoming Data**: `Calibrate / Edit Load` (`E2`), `Live Power Samples (W)` (`D1`).
- **Outgoing Data**: `Save Appliance Profile` (`D3`), `Save Calibration Trial` (`D6`), `Calibration Saved` (`E2`).

### Process 4.0: Calculate Electric Bill & Usage
- **What it does**: Computes isolated per-user energy consumption (`accumulated_kwh + max(0, energy - initial_energy)`), integrates appliance session kWh trapezoidally (`<= 30s` step cap, skipping `GRACE_HOLD`), applies utility tariff (PHP/kWh), projects 30-day bills, and records daily rollups.
- **Incoming Data**: `Total Meter kWh` (`D1`), `User Lease Baseline` (`D2`), `Price (Pesos/kWh)` (`D5`).
- **Outgoing Data**: `Save Daily History` (`D4`).

### Process 5.0: Overload & Safety Warning System
- **What it does**: Evaluates active wattage against **1500W Safe**, **1800W High Load Caution**, and **2200W+ Critical Overload** limits, issuing high-contrast banners and thermal load-combo guidance.
- **Incoming Data**: `Live Active Watts` (`D1`).
- **Outgoing Data**: `Overload Caution (1800W) & Critical Safety Alert (2200W)` (`E2`).

### Process 6.0: Show Web Dashboard & 4-Stage NILM
- **What it does**: Computes 3-state presence hysteresis (`ONLINE <= 15s`, `DELAYED 15–30s`, `OFFLINE > 30s`) with clock-skew compensation, executes the **4-Stage Physics NILM Engine** (ZIP voltage normalization `α = 2/1/0`, `(P, PF, Q, I)` matching, transient/inrush guard, bounded 0-1 subset-sum `N <= 20, K <= 5`), manages **`ApplianceSessionTracker`** (`N_on=3 / N_off=3 / 90s GRACE_HOLD`), and renders `next/dynamic` responsive views (mobile bottom sheets, `>= 44px` touch targets, scrubbable sparkline, and CSV/PDF reports).
- **Incoming Data**: `Live V, W, A, PF & Hz` (`D1`), `Sample History` (`D8`), `Saved Appliance Profiles` (`D3`), `Daily History Log` (`D4`), `Monthly Peso Budget` (`D5`).
- **Outgoing Data**: `Save Usage Session` (`D7`), `Presence, NILM Active Sessions, Responsive Dashboard & PDF/CSV` (`E2`).
