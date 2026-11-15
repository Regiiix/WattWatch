# Data Flow Diagram (DFD) Level 0 - Core System Architecture

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Overview in Plain Language
The Data Flow Diagram (DFD) Level 0 decomposes the **WattWatch** system (`Process 0.0`) into **6 core processes** (`1.0` to `6.0`) and **8 data stores** (`D1` to `D8`). Every process maintains 1-to-1 Parent-Child Boundary Balance with the exploded Level 1 diagrams (`dfd-level-1-process-1` through `dfd-level-1-process-6`), tracing hardware metrology, NVS Wi-Fi persistence, 60-slot offline RAM buffering, 20-second direct pairing gate & 24-hour exclusive leases, zero-load calibration with non-destructive dual-store appliance sync, 4-stage physics NILM, **24/7 cloud-persisted Manual Lock (`set_manual_tracking_lock` + `ingest_device_telemetry`)**, **PZEM `ΔkWh` outage bridging**, **`<10V` blackout `GRACE_HOLD` protection**, **background Auto Detect catch-up (`sessionReconciler`)**, overload alerts, and responsive dashboard reporting.

### External Entities
- **ELECTRICAL APPLIANCE (`E1`)**: Physical household load (resistive, motor/inductive, inverter/VFD, SMPS) plugged into the WattWatch smart outlet.
- **HOUSEHOLD CONSUMER (`E2`)**: Homeowner or tenant cycling the 3-page SSD1306 128x64 OLED screen (`BOOT` button), connecting via Direct Account Pairing (20s live gate), calibrating & searching saved appliances, choosing Auto NILM or synced Manual Lock tracking, and viewing the dashboard & PDF/CSV reports.

### Data Stores (`D1` – `D8`)
- **D1: `devices` (Meter & Pair State)**: Real-time electrical cache (`voltage`, `current`, `power`, `energy`, `frequency`, `pf`, `timestamp_source`, `updated_at_ms`, `fillfactor = 70`) and legacy internal pairing fields.
- **D2: `device_owners` (Lease & Lock)**: Exclusive active 24-hour user lease (`active_until`, partial unique index `WHERE (paired = true)`), per-user energy baselines (`initial_energy`, `accumulated_kwh`), and 12 `manual_lock_*` state columns (`supabase_realtime` enabled) powering 24/7 server-side tracking and `trg_device_owners_manual_lock` auto-finalization.
- **D3: `user_devices` (Appliances)**: Calibrated appliance signatures (`signature_watts`, `min_watts`, `max_watts`, `modes`, `daily_hours`, `category`, default `±20%` tolerance) kept synchronized with `user_settings["appliances"]`.
- **D4: `user_history` (Daily Rollup)**: Daily energy consumption rollups (`date_key`, `kwh`, `mode`, Asia/Manila) per user.
- **D5: `user_settings` (Rate & Budget)**: Utility tariff rate (PHP/kWh), monthly budget cap, baseline offset, smart plug location name, and backup `appliances` JSON catalog for non-destructive dual-store sync.
- **D6: `user_calibrations` (Trials)**: Raw and baseline-subtracted calibration trial arrays (`baseline_watts`, `signature_watts`, `samples`).
- **D7: `user_sessions` (NILM & Lock)**: Active, `grace_hold` (`120s` live-AC standby or `<10V` blackout hold), and `completed` appliance sessions (`device_id`, `category`, `status`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method` incl. `manual_lock`, `usage_kwh`, `cost`, `started_at`, `last_seen_at`, `ended_at`).
- **D8: `device_telemetry_samples`**: Downsampled time-series telemetry history inserted inside `ingest_device_telemetry()` whenever `>= 10 seconds` elapse or power changes by `>= 3.0 W` (indexed on `(device_id, recorded_at desc)`).

---

## 3. The 6 Core Processes

### Process 1.0: Measure Power & Send to Cloud
- **What it does**: Samples 230V AC telemetry every 1,000ms via PZEM-004T (maintaining zero-load heartbeats on `NAN`), maintains persistent home Wi-Fi across power-off cycles via NVS (`Preferences "ww_wifi"` + cold-boot radio reset), buffers up to 60 downsampled samples in RAM every 10s during Wi-Fi dropouts, dispatches readings every 2,000ms over persistent TLS (`setReuse(true)`) to `ingest_device_telemetry` with NTP ordering protection, writes `D1` & downsampled `D8`, executes 24/7 server-side Manual Lock accumulation (`D2 -> D7`) via trapezoidal integration and PZEM `ΔkWh` outage diffing (with `<10V` blackout freeze and `120s` live-AC auto-unlock -> `D2`), and drives the 3-page `BOOT`-navigable SSD1306 128x64 OLED (`8s` offline grace transition, `N/60` offline count, overload footers, or pairing prompts).
- **Incoming Data**: `Electricity Draw` (`E1`), `Sync Ack & Device State` (`D1`), `Lock Config` (`D2`).
- **Outgoing Data**: `Save Live Readings` (`D1`), `Downsample 10s / 3W` (`D8`), `Auto-Unlock` (`D2`), `Save 24/7 Lock` (`D7`), `3-Page OLED V/A/W & Status` (`E2`).

### Process 2.0: Connect Meter to Account
- **What it does**: Executes Direct Account Pairing (`claim_device_lease`) within the **20-second live hardware presence gate** (`PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`), verifies single-owner exclusivity (`check_device_lease` & `idx_unique_active_device_owner`), automatically renews active 24-hour sliding leases every 15 minutes (`renew_device_lease`, returning active `manualLock` state), and cleanly banks `accumulated_kwh` on explicit unpair (`unpair_device`) or expiry while `trg_device_owners_manual_lock` safely finalizes any active Manual Lock session.
- **Incoming Data**: `Direct Pair / Unpair` (`E2`), `20s Live Signal & Energy` (`D1`).
- **Outgoing Data**: `Save 24h Lease & kWh` (`D2`), `24h Lease Active` (`E2`).

### Process 3.0: Learn Appliance Power Use
- **What it does**: Captures the standby idle baseline (`~0.8W`), samples active appliance draw (`V, A, W, PF`) across single or multi-setting modes (`modes`), subtracts baseline (`P_net = max(0, P_raw - P_baseline)`), and persists calibrated profiles non-destructively across both `D3: user_devices` and `D5: user_settings["appliances"]` (`mergeCloudAppliances`) alongside `D6` trial logs.
- **Incoming Data**: `Calibrate / Edit Load` (`E2`), `Live Power Samples (W)` (`D1`).
- **Outgoing Data**: `Save & Sync Appliances` (`D3`), `Save Calibration Trial` (`D6`), `Calibration Saved` (`E2`).

### Process 4.0: Calculate Electric Bill & Usage
- **What it does**: Computes isolated per-user energy consumption (`accumulated_kwh + max(0, energy - initial_energy)`), integrates appliance session kWh trapezoidally (`<= 30s` step cap) with PZEM `ΔkWh` outage bridging and `<10V` blackout hold protection, applies utility tariff (PHP/kWh), projects 30-day bills, and records daily rollups.
- **Incoming Data**: `Total Meter kWh` (`D1`), `User Lease Baseline` (`D2`), `Price (Pesos/kWh)` (`D5`).
- **Outgoing Data**: `Save Daily History` (`D4`).

### Process 5.0: Overload & Safety Warning System
- **What it does**: Evaluates active wattage against **1500W Safe**, **1800W High Load Caution**, and **2200W+ Critical Overload** limits, issuing high-contrast banners, OLED footer warnings (`>= 1800W` / `> 2200W`), and thermal load-combo guidance.
- **Incoming Data**: `Live Active Watts` (`D1`).
- **Outgoing Data**: `Overload Caution (1800W) & Critical Safety Alert (2200W)` (`E2`).

### Process 6.0: Show Web Dashboard & 4-Stage NILM
- **What it does**: Computes 3-state presence hysteresis (`ONLINE <= 15s`, `DELAYED 15–30s`, `OFFLINE > 30s`) with clock-skew compensation and `visibilitychange`/`online` immediate resync; executes the **4-Stage Physics NILM Engine** (ZIP voltage normalization `α = 2/1/0.25/0`, `(P, PF, Q, I)` matching, transient/inrush guard, bounded 0-1 subset-sum `N <= 24, K <= 5` with vector PF aggregation); runs **Background Auto Detect Catch-Up (`reconcileDeviceSampleBacklog` on `D8`)** on tab reload/wake; synchronizes **Cloud Manual Single-Appliance Lock (`set_manual_tracking_lock` <-> `D2` via `supabase_realtime`)** with dynamic wattage range learning and `<10V` blackout immunity; manages **`ApplianceSessionTracker`** (`N_on=3 / N_off=5 / 120s GRACE_HOLD`); provides a searchable/category-filtered appliance & mode picker; and renders `next/dynamic` responsive views (scrubbable sparkline and CSV/PDF reports).
- **Incoming Data**: `Live V, W, A, PF & Hz` (`D1`), `Sample History` (`D8`), `Sync Manual Lock` (`D2`), `Saved Appliance Profiles` (`D3`), `Daily History Log` (`D4`), `Monthly Peso Budget` (`D5`), `Select Auto / Manual Lock` (`E2`).
- **Outgoing Data**: `Save Manual Lock` (`D2`), `Save Usage Session` (`D7`), `Presence, NILM Active Sessions, Responsive Dashboard & PDF/CSV` (`E2`).
