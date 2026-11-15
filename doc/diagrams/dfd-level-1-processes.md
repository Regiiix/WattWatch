# Data Flow Diagram (DFD) Level 1 - Exploded Core Processes (`1.0` – `6.0`)

## 1. Visual Diagrams
- Process `1.0` Ingest: [dfd-level-1-process-1-ingest.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-1-ingest.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-1-ingest.svg)
- Process `2.0` Pairing & Lease: [dfd-level-1-process-2-pairing.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-2-pairing.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-2-pairing.svg)
- Process `3.0` Calibration: [dfd-level-1-process-3-calibration.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-3-calibration.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-3-calibration.svg)
- Process `4.0` Energy & Costs: [dfd-level-1-process-4-energy-costs.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-4-energy-costs.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-4-energy-costs.svg)
- Process `5.0` Safety & Alerts: [dfd-level-1-process-5-alerts-combos.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-5-alerts-combos.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-5-alerts-combos.svg)
- Process `6.0` Dashboard & NILM: [dfd-level-1-process-6-dashboard.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-6-dashboard.png) | [SVG](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-1-process-6-dashboard.svg)

---

## 2. Parent-Child Boundary Balance Summary

Every boundary flow entering or exiting Process `1.0` through `6.0` in [dfd-level-0.md](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.md) maps 1-to-1 onto the boundary of its exploded Level 1 diagram:

### Process `1.0` — Measure Power & Send to Cloud
- **1.1 Sample PZEM & Buffer Offline**: Core 1 polls PZEM-004T via UART2 every `1,000ms` (maintaining zero-load heartbeats on `NAN`), restores permanent Wi-Fi credentials from NVS (`Preferences "ww_wifi"` with cold-boot `WIFI_OFF -> WIFI_STA` reset and DHCP handshake protection), attaches NTP epoch + `timestamp_source`, and records up to `60` downsampled `OfflineSample` frames (`>= 10s` cadence) into RAM during Wi-Fi dropouts.
- **1.2 Telemetry, Buffer & 24/7 Lock**: Core 0 (`CloudSync`) sends live readings (`2,000ms` cadence) and drains up to `1` buffered sample per cycle over persistent `WiFiClientSecure` TLS (`setReuse(true)`) to `public.ingest_device_telemetry`, returning sync acknowledgment and lease status (`Sync Ack & Device State`). Applies out-of-order NTP guarding on `D1: devices` (`fillfactor = 70`), inserts downsampled history into `D8: device_telemetry_samples` (`>= 10s` elapsed or `>= 3.0W` step), and **executes 24/7 server-side Manual Lock accumulation (`D2 -> D7`)** using trapezoidal integration on live ticks, hardware **PZEM `ΔkWh` EEPROM diffing** across Wi-Fi/offline telemetry gaps, `<10V` blackout freeze, and automatic lock release after `120s` of confirmed live-AC standby (`Auto-Unlock -> D2`).
- **1.3 Show 3-Page OLED & Status**: Drives a 3-page display cycled with short presses of the physical `BOOT` button (`GPIO 0`) on the 128x64 I2C SSD1306 OLED (`0x3C`) showing live power/voltage/current/PF, frequency/Wi-Fi RSSI, and Device ID/IP/offline buffer progress (`Saved offline: N/60`), plus `8s` offline grace transition, `4s` hold Wi-Fi reset, overload footers (`>= 1800W` / `> 2200W`), and `Pair Plug in Web App` when unpaired.

### Process `2.0` — Connect Meter to Account
- **2.1 Verify 20s Live Presence Gate**: Accepts Direct Pair / Unpair requests from the authenticated user (`Direct Pair / Unpair`) and validates live hardware presence within the **20-second** server window (`PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`), blocking offline or unplugged smart plug claims.
- **2.2 Claim Plug & Bind 24h Lease**: Executes `claim_device_lease` RPC enforcing the partial unique active-owner mutual exclusion (`idx_unique_active_device_owner WHERE (paired = true)`), snapshots `devices.energy` into `initial_energy`, and activates a 24-hour exclusive lease in `D2: device_owners`.
- **2.3 Renew Lease & Unpair Safely**: Runs automatic 15-minute dashboard renewals (`renew_device_lease`), validates active ownership via `check_device_lease` (`active_until > now()`, returning active `manualLock` state), safely banks session consumption into `accumulated_kwh` on explicit unpair (`unpair_device`) or expiry, and fires `trg_device_owners_manual_lock` (`_finalize_manual_lock_session`) to finalize any active Manual Lock session before unpair or expiration resets.

### Process `3.0` — Learn Appliance Power Use
- **3.1 Measure Standby Idle Power**: Samples quiescent meter draw (~0.8W) with external loads off to anchor the tare baseline.
- **3.2 Test Running Appliance**: Records active `V, A, W, PF` telemetry across single or multi-setting modes (`modes` JSONB) assisted by Filipino tokenized guidance (`findTestingGuide`).
- **3.3 Save Profile & Sync Cloud**: Subtracts idle baseline (`max(0, P_raw - P_baseline)`), computes Load Family ZIP behavior, saves `D6: user_calibrations` trial logs, and performs non-destructive cloud merge sync across `D3: user_devices` and `user_settings["appliances"]` (`applianceSync.ts`) so offline or multi-device saves never overwrite existing appliances.

### Process `4.0` — Calculate Electric Bill & Usage
- **4.1 Compute Isolated User kWh**: Computes per-lease consumption (`max(0, energy - initial_energy) + accumulated_kwh`), integrates appliance session energy trapezoidally (`<= 30s` step cap during live streaming), bridges Wi-Fi dropouts via **PZEM `ΔkWh`** EEPROM difference on telemetry gaps, and freezes timers/integration during **`<10V` mains blackouts** (`GRACE_HOLD`) so zero phantom energy accrues.
- **4.2 Compute Electric Bill Cost**: Applies user utility tariff (`D5: user_settings`, PHP/kWh) to compute live burn rates and accumulated peso cost.
- **4.3 Predict Monthly Bill & Rollup**: Projects 30-day household electricity bills and persists daily rollups (`YYYY-MM-DD`, Asia/Manila) to `D4: user_history`.

### Process `5.0` — Overload & Safety Warning System
- **5.1 Check Active Power Limits**: Classifies live wattage into Safe (`< 1500W`), Caution (`>= 1800W`), and Critical Overload (`>= 2200W`).
- **5.2 Assess High-Load Risk & Combos**: Evaluates high-draw thermal appliance combinations on shared extension cords and generates mitigation advice.
- **5.3 Show Web Safety Alert Banners**: Surfaces amber caution banners (`1800W`) and red critical banners (`2200W+`) to the household consumer.

### Process `6.0` — Show Web Dashboard & 4-Stage NILM
- **6.1 Update Presence & Gauges**: Runs 3-state presence hysteresis (`ONLINE <= 15s`, `DELAYED 15–30s`, `OFFLINE > 30s`) with server clock-skew compensation and `visibilitychange`/`online` immediate resync; hydrates sparkline & catch-up history from `D1` + `D8` and renders interactive SVG arc gauges and pointer-scrubbable sparklines.
- **6.2 4-Stage NILM, Catch-Up & Lock**: Executes Automatic 4-Stage Physics NILM — Stage 1 ZIP Voltage Normalization (`α = 2` resistive, `α = 1` motor, `α = 0.25` inverter/VFD, `α = 0` SMPS around `230V`), Stage 2 `(P, PF, Q, I)` multi-feature scoring, Stage 3 transient `ΔP` step & motor inrush rejection (`ε = max(3W, 0.02*P)`), and Stage 4 bounded 0-1 subset-sum (`N <= 24, K <= 5` with vector PF aggregation) — plus **Background Auto Detect Catch-Up (`reconcileDeviceSampleBacklog` on `D8`)** on tab wake/reload. Also accepts `Select Auto / Manual Lock` from `E2`, syncing **Cloud Manual Single-Appliance Lock (`set_manual_tracking_lock` <-> `D2` via `supabase_realtime`)** with one-click dynamic wattage range expansion (`min_watts`–`max_watts`), `<10V` blackout immunity, `120s` live-AC auto-unlock, and `ApplianceSessionTracker` (`CANDIDATE N_on=3 -> ACTIVE -> CLOSING N_off=5 -> GRACE_HOLD 120s -> COMPLETED`) writing full session telemetry to `D7: user_sessions`.
- **6.3 Render Responsive UI & PDF**: Provides searchable, category-filtered appliance & mode selection (`AppliancePickerPopover`), code-split `next/dynamic` views with `>= 44px` touch targets, `<= 639px` mobile bottom-sheet modals, bill-reduction projections, and CSV/PDF report exports.
