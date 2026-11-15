# WattWatch Capstone Documentation Update: Hardened Pairing, 24-Hour Lease, 4-Stage Physics NILM & Session Persistence

**Document Reference**: Capstone Master Manuscript Update  
**Project Title**: *WattWatch: An IoT-Based Appliance Electricity Monitoring and Awareness System with Calibrated Consumption and Appliance Comparisons*  
**Institutional Affiliation**: College of Computer Studies, Saint Joseph College, Maasin City  
**Degree Program**: Bachelor of Science in Information Technology (BSIT), 2026  
**Proponents**:
- Ronald Jr. C. Adan
- Reginald A. Cano
- Harold S. Cawaling
- Sean Karl A. Hinunangan
- Chen Mae Padulla
- Kristel Sheen B. Reyes

---

## 1. Executive Summary: Phase 2 Production Engineering Enhancements

During validation and architectural hardening of **WattWatch**, four production bottlenecks were resolved end-to-end across firmware, PostgreSQL/RLS, Next.js API routes, and client disaggregation:

1. **Telemetry Dropout Resilience & Persistent NVS Wi-Fi Recovery**: Short Wi-Fi dropouts previously lost intermediate readings, triggered false "Offline" resets, and ESP32 units failed to reconnect to home Wi-Fi after power-off cycles. Firmware (`smart_meter.ino` + `config.h`) now stores Wi-Fi credentials permanently in ESP32 NVS (`Preferences "ww_wifi"`), executes a cold-boot radio reset (`WIFI_OFF -> WIFI_STA` with full channel scan and strongest-signal AP selection), protects active DHCP handshakes, splits work across two ESP32 cores (`loop()` on Core 1 and `CloudSync` on Core 0) with persistent TLS reuse, a 60-slot offline RAM ring buffer (`OfflineSample`), and NTP ordering protection, while PostgreSQL downsamples `>= 10s` / `>= 3W` intervals into `device_telemetry_samples`.
2. **Hardened Multi-Tenant Direct Account Pairing & Lease Exclusivity**: Earlier presence gates (`6,000ms`), legacy 6-digit OLED PIN entry drawers, client-side cross-user `device_owners` table reads, and destructive 3-minute auto-unpair effects were replaced with **Direct Account Pairing** (`POST /api/device/pair` -> `claim_device_lease`), a **20-second server presence gate**, a partial unique active-owner index (`idx_unique_active_device_owner`), `check_device_lease` / `renew_device_lease` / `unpair_device` RPCs, and a 24-hour renewable lease.
3. **Physics-Aware 4-Stage NILM, 24/7 Server Manual Lock, Outage Recovery & Background Auto Catch-Up**: Simple single-threshold wattage matching (`±15%`) suffered from mains voltage sag misclassifications (`230V -> 212V`), motor startup inrush false triggers, variable-load dropouts (e.g., inverter air conditioners, washing machines), overlapping power ambiguity, and tab-backgrounding gaps when users switch apps or minimize the browser. WattWatch now deploys a 4-stage physics NILM engine (**ZIP Voltage Normalization**, **Multi-Feature `(P, PF, Q, I)` Matching**, **Transient & Inrush Rejection**, **Bounded 0-1 Subset-Sum**), **24/7 Server-Side Manual Single-Appliance Lock (`set_manual_tracking_lock` + `ingest_device_telemetry`)** synced across tabs/devices via `supabase_realtime` (`device_owners`), **PZEM EEPROM `ΔkWh` Wi-Fi outage bridging**, **`<10V` blackout `GRACE_HOLD` protection**, `120s` live-AC auto-unlock, non-destructive dual-store appliance sync (`user_devices` + `user_settings`), and **`sessionReconciler` background Auto Detect catch-up** from `device_telemetry_samples`.
4. **Navigation, Hardware Controls & Performance Optimization**: Added a physical 3-page OLED cyclic interface via the `BOOT` (`GPIO 0`) button (with `4s` hold Wi-Fi credential reset), a searchable and category-filtered appliance & mode picker (`AppliancePickerPopover`), fluid dashboard shells, pointer/touch sparkline scrubbing, and `next/dynamic` code splitting.

---

## 2. Technical Architecture, Pairing Security & 24-Hour Lease

### 2.1 Direct Account Claim (`claim_device_lease`) & 20-Second Presence Gate
- **1-Click Direct Lease (`POST /api/device/pair` -> `claim_device_lease` RPC)**:
  - Verifies hardware presence within the **20-second server gate** (`abs(ageMs) <= 20000`) and confirms no other verified account holds an active lease.
  - Because the OLED screen prioritizes clear power, voltage, current, Wi-Fi status, and device ID information instead of displaying an interactive PIN, legacy 6-digit PIN UI flows were retired in favor of verified Direct Account Pairing (with legacy `devices.pairing_*` columns retained in SQL for backward compatibility).

### 2.2 24-Hour Exclusive Hardware Lease (`public.device_owners`)
- **Single-Owner Partial Unique Index & Lock Lifecycle Trigger**:
  - `idx_unique_active_device_owner ON public.device_owners (device_id) WHERE (paired = true)` enforces strict mutual exclusion at the database constraint layer alongside `SECURITY DEFINER` RPCs (`check_device_lease`, `claim_device_lease`, `renew_device_lease`, `unpair_device`, `set_manual_tracking_lock`).
  - `trg_device_owners_manual_lock` (`_finalize_manual_lock_session`) runs `BEFORE UPDATE ON public.device_owners` whenever `paired` transitions (`true -> false` or `false -> true` during lease takeover/renewal), safely closing any active server-side Manual Lock session in `user_sessions` and clearing `manual_lock_*` columns.
- **24-Hour Sliding Window & Energy Isolation**:
  - Binding creates or refreshes `active_until = now() + interval '24 hours'` and captures `initial_energy = devices.energy`.
  - Per-user energy isolation computes:
    $$E_{\text{user}} = \text{accumulated\_kwh} + \max(0,\; E_{\text{raw}} - E_{\text{initial}})$$
  - The legacy 3-minute destructive client auto-unpair timer has been removed; explicit unpair (`DELETE /api/device/pair`) or expiry banks session energy into `accumulated_kwh`, while active dashboards automatically extend the lease every 15 minutes via `renew_device_lease`.
- **Ingest Presence Check (`ingest_device_telemetry`)**:
  - Checks `paired = true AND active_until > now()` and returns `{ ok, deviceId, hasPairedUser, updatedAt }` to synchronize the local SSD1306 OLED status (`LIVE | Cloud Synced` vs `Pair Plug in Web App`).

---

## 3. End-to-End Hardware, Presence, 4-Stage NILM & Session Pipeline

```mermaid
flowchart TD
    subgraph EdgeLayer [ESP32 Hardware & PZEM-004T v3.0]
        A["PZEM-004T AC Front-End (1s Poll, NAN Zero-Load Heartbeat)"] --> B["NVS Wi-Fi Persistence + NTP Clock + 60-Slot Offline Buffer (10s)"]
        B -- "I2C (0x3C) + BOOT Button" --> C["3-Page 128x64 OLED: Live W/V/A/PF, Wi-Fi RSSI, Device ID/IP, 8s Grace"]
        B -- "Core 0 2s Persistent TLS (setReuse) + 1 Buffered Flush/Cycle" --> D["RPC: ingest_device_telemetry()"]
    end

    subgraph CloudLayer [Supabase PostgreSQL 15+ (9 Tables)]
        D -- "Verify SHA-256 Key & NTP Order Guard" --> E["D1: devices (fillfactor=70)"]
        D -- "elapsed >= 10s OR |delta W| >= 3.0W" --> F["D8: device_telemetry_samples"]
        D -- "24/7 Server Lock + PZEM delta-kWh" --> L2["D2: device_owners (manual_lock_*, Realtime)"]
        L2 -- "Writes Active/Completed Lock" --> N["D7: user_sessions"]
        E -- "PostgreSQL WAL CDC" --> G["Supabase Realtime WebSockets"]
        L2 -- "Realtime Lock Sync" --> G
    end

    subgraph PresenceAndNilm [Presence Hysteresis, 4-Stage NILM, Catch-Up & Manual Lock]
        G --> H["3-State Presence (Clock-Skew Guarded): ONLINE <=15s | DELAYED 15-30s | OFFLINE >30s"]
        H --> I["Stage 1: ZIP Voltage Normalization (alpha=2 Resistive, alpha=1 Motor, alpha=0.25 VFD, alpha=0 SMPS @ 230V)"]
        I --> J["Stage 2: Multi-Feature (P, PF, Q, I) Signature Scoring"]
        J --> K["Stage 3: Transient Step DeltaP & Motor Inrush Rejection (epsilon = max(3W, 0.02*P))"]
        K --> L["Stage 4: Bounded 0-1 Subset-Sum Solver (N <= 24, K <= 5) OR Synced Manual Lock"]
    end

    subgraph SessionAndUI [Session FSM, Background Catch-Up & Web App]
        L --> M["ApplianceSessionTracker FSM + sessionReconciler Catch-Up (<10V Blackout Hold, 120s Grace)"]
        M -- "Trapezoidal kWh + Backfill" --> N
        M --> O["Next.js 15 App: Dual-Store Sync, Synced Lock Picker, Scrubbable Sparkline, PDF/CSV"]
    end
```

---

## 4. Key Data Flow Specifications

### 4.1 Edge Telemetry Buffering & Downsampled History (`firmware/smart_meter/` -> `D1` & `D8`)
1. **Persistent TLS & Offline Ring Buffer**: Core 0 (`CloudSync` task) reuses a single `WiFiClientSecure` session (`https.setReuse(true)`, `3,500ms` timeout). On Wi-Fi loss, valid samples enqueue every `10s` into a circular 60-slot `OfflineSample` buffer (~10 minutes coverage) and drain at most `1` queued frame per `2s` transmit cycle upon reconnect.
2. **NTP Guard & Downsampled Logging**: `ingest_device_telemetry()` prevents stale pre-NTP `'uptime'` or older buffered timestamps from overwriting newer `devices` rows (`v_prev.updated_at` guard), and conditionally appends rows into `public.device_telemetry_samples` only when `>= 10 seconds` have elapsed or `|ΔP| >= 3.0 W`.

### 4.2 Frontend 3-State Presence Hysteresis (`useDeviceTelemetry.ts`)
1. Compensates client clock drift (`clockOffsetMsRef`) against server `updated_at` and runs immediate resync on `visibilitychange` / `online` events:
   - **`ONLINE` (`<= 15s`)**: Live badge, continuous sparkline updates.
   - **`DELAYED` (`15s – 30s`)**: Amber warning badge; retains active chart series and prevents flicker/session teardown during Wi-Fi jitter.
   - **`OFFLINE` (`> 30s`)**: Transitions telemetry state offline after prolonged silence.

### 4.3 4-Stage Physics-Aware NILM Engine (`src/lib/nilmEngine.ts`)
1. **Stage 1 — ZIP Voltage Normalization**: Adjusts calibrated signature wattage around `V_nom = 230V` by electrical load physics family:
   $$P_{\text{expected}}(V) = P_{\text{sig}} \left(\frac{V}{230}\right)^{\alpha}, \quad \alpha \in \{2\ (\text{Resistive}),\; 1\ (\text{Motor}),\; 0.25\ (\text{Inverter VFD}),\; 0\ (\text{SMPS})\}$$
2. **Stage 2 — Multi-Feature `(P, PF, Q, I)` Matching**: Evaluates active power normalized against `230V`, reactive power $Q = \sqrt{\max(0, S^2 - P^2)}$, power factor (`PF`), and current (`I`) compatibility.
3. **Stage 3 — Transient Step & Motor Inrush Guard**: Detects steady-state edges using tolerance $\epsilon = \max(3\text{W},\; 0.02 \times P)$ and suppresses transient startup inrush spikes (`recoveredFromInrush`) until motors settle.
4. **Stage 4 — Bounded 0-1 Subset-Sum Disaggregation**: Resolves simultaneous multi-appliance operation (`N <= 24` candidate mode states, `K <= 5` simultaneous unique appliances) with vector reactive power aggregation ($PF_{\text{agg}} = P_{\text{tot}} / \sqrt{P_{\text{tot}}^2 + Q_{\text{tot}}^2}$) in `solveBoundedSubsetSum`.

### 4.4 Active Appliance Session State Machine, 24/7 Server Lock & Outage Recovery
1. **Debounce & Grace Continuity (`src/lib/sessionTracker.ts` & `useApplianceSessions.ts`)**:
   - Opens sessions after `N_on = 3` consecutive positive detections (`CANDIDATE -> ACTIVE`).
   - Closes after `N_off = 5` consecutive absences when hardware remains `ONLINE` (`CLOSING_DEBOUNCE -> COMPLETED`).
   - Enters **`GRACE_HOLD`** (up to `120s`) when hardware drops `OFFLINE` mid-session or enters a `<10V` mains blackout, preserving session continuity while **pausing kWh integration and freezing idle countdowns** so outages accrue zero phantom energy.
2. **Trapezoidal Energy Integration & 24/7 Cloud Manual Lock (`ingest_device_telemetry` & `set_manual_tracking_lock`)**:
   - Client Auto Detect integrates live energy trapezoidally (`<= 30s` cap) and runs **`reconcileDeviceSampleBacklog` (`src/lib/sessionReconciler.ts`)** on mount/`visibilitychange`/`online` to backfill missed background intervals from `device_telemetry_samples` (`D8`).
   - Manual Single-Appliance Lock saves lock config (`manual_lock_*`) to `public.device_owners` (`D2`, `supabase_realtime` enabled). PostgreSQL continues updating `public.user_sessions` (`D7`) 24/7 on every telemetry tick even with zero open tabs, bridging Wi-Fi dropouts via **PZEM EEPROM `ΔkWh`** difference and auto-unlocking after `120s` of confirmed live-AC standby (`voltage >= 10V`, draw `< 2W`).

---

## 5. Summary of Production Database Objects (9 Tables)

| Database Object | Type | Functionality in Data Flow |
| :--- | :--- | :--- |
| `auth.users` | Table (Supabase Auth) | Owning identity anchor (`uuid PK`) enforced across all tenant RLS policies. |
| `public.devices` | Table (`D1`, `fillfactor=70`) | Live telemetry cache, SHA-256 key hash, NTP timestamp guard, and legacy internal pairing fields. |
| `public.device_owners` | Table (`D2`, `Realtime`) | Exclusive 24-hour hardware leases (`idx_unique_active_device_owner`), `initial_energy` & `accumulated_kwh`, plus 12 `manual_lock_*` state columns for 24/7 cloud lock persistence. |
| `public.user_devices` | Table (`D3`) | Calibrated appliance profiles, `modes` JSONB, `daily_hours`, dynamic `min/max_watts`, synced with `user_settings["appliances"]`. |
| `public.user_history` | Table (`D4`) | Daily Asia/Manila `YYYY-MM-DD` kWh rollups (`live` / `estimated`). |
| `public.user_settings` | Table (`D5`) | Tariff rate (PHP/kWh), monthly budget cap, baseline watts, smart plug name, and backup `appliances` JSON catalog. |
| `public.user_calibrations` | Table (`D6`) | Raw calibration sample arrays, baseline watts, and trial stabilization bounds. |
| `public.user_sessions` | Table (`D7`) | Active / `grace_hold` / completed NILM & `manual_lock` runtime sessions with `device_id`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method`. |
| `public.device_telemetry_samples` | Table (`D8`) | Downsampled time-series telemetry log (`>= 10s` cadence or `>= 3.0W` step delta), indexed on `(device_id, recorded_at desc)`. |
| `ingest_device_telemetry()`, `set_manual_tracking_lock()`, `claim_device_lease()`, `check_device_lease()`, `renew_device_lease()`, `unpair_device()`, `_finalize_manual_lock_session()` | Stored Procedures & Trigger (`SECURITY DEFINER`) | Atomic telemetry ingestion + downsampling + 24/7 Manual Lock accumulation (`PZEM ΔkWh` outage bridge), multi-device Lock RPC, 20s-gated claim, exclusive lease checks/renewals, and `trg_device_owners_manual_lock` lock finalization on unpair/expiry. |

---

## 6. Cross-Model Consistency Check Matrix

| Architectural Aspect | Context (`0.0`) | DFD Level 0 (`1.0`–`6.0`) | DFD Level 1 (`1.1`–`6.3`) | ERD (9 Tables) | Codebase Truth |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Direct Pairing & 20s Gate** | 20s live gate, Direct Account Claim | Process `2.0` + `D1`/`D2` | `2.1` (`<=20s`), `2.2` (`claim_device_lease`), `2.3` (`15m` renew + lock trigger) | `idx_unique_active_device_owner`, `active_until` | `PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`, `PairModal.tsx`, `schema.sql` |
| **Wi-Fi NVS & Offline Buffering** | Dual NVS Wi-Fi, 60-slot buffer, `D8` | Process `1.0 -> D8`, `D8 -> 6.0` | `1.1` (`ww_wifi` NVS + 60-slot buffer), `1.2 -> D8` (`>=10s / 3W`) | `device_telemetry_samples (device_id FK)` | `smart_meter.ino`, `config.h` (`OFFLINE_QUEUE_CAP = 60`), `schema.sql` |
| **Presence Hysteresis** | `ONLINE / DELAYED / OFFLINE` | `6.0 -> E2` | `6.1` (`<=15s / 15-30s / >30s`) | `devices.updated_at_ms`, `timestamp_source` | `useDeviceTelemetry.ts` (`15s` / `30s` + clock-skew guard) |
| **4-Stage NILM, 24/7 Lock & Catch-Up** | Server 24/7 Lock (`PZEM ΔkWh`), Auto Catch-Up, Blackout Hold | `1.0 <-> D2/D7`, `6.0 <-> D2`, `E2 -> 6.0` | `1.2` (`D2->D7`), `6.2` (`D2`, `D8` catch-up, `<10V` hold, `120s` auto-unlock) | `device_owners.manual_lock_*` (12 cols, `Realtime`), `user_sessions` | `nilmEngine.ts`, `sessionReconciler.ts`, `useApplianceSessions.ts`, `20261115_background_session_tracking.sql` |
| **Dual-Store Appliance Sync** | Dual-store cloud sync | `3.0 -> D3` + `D5` | `3.3` (`mergeCloudAppliances`) | `user_devices` + `user_settings["appliances"]` | `src/lib/applianceSync.ts` & `src/app/page.tsx` |
| **Appliance Session FSM** | `N_on=3 / N_off=5`, `120s` Grace Hold (`<10V` immunity) | `6.0 -> D7`, `1.0 -> D7`, `4.0` kWh | `6.2 -> D7`, `1.2 -> D7`, `4.1` (`PZEM ΔkWh` + blackout hold) | `user_sessions` (18 columns, `status`, `last_seen_at`) | `sessionTracker.ts`, `sessionReconciler.ts`, `useApplianceSessions.ts` |
| **Hardware OLED & Safety** | 3-Page 128x64 OLED (`BOOT`), 1800W/2200W | `1.0 -> E2`, `5.0 -> E2` | `1.3` (3-Page OLED + `BOOT` cycle), `5.1`–`5.3` | `devices` live registers | `config.h` (`128x64`), `oled_ui.h`, `calculations.ts` (`1500/1800/2200W`) |
