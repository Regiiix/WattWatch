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
3. **Physics-Aware 4-Stage NILM, Manual Single-Appliance Lock Mode & Dual-Store Cloud Sync**: Simple single-threshold wattage matching (`±15%`) suffered from mains voltage sag misclassifications (`230V -> 212V`), motor startup inrush false triggers, variable-load dropouts (e.g., inverter air conditioners, washing machines), and overlapping power ambiguity. WattWatch now deploys a 4-stage physics NILM engine (**ZIP Voltage Normalization** incl. Inverter VFD, **Multi-Feature `(P, PF, Q, I)` Matching**, **Transient & Inrush Rejection**, **Bounded 0-1 Subset-Sum**) plus **Manual Single-Appliance Lock Mode (`manual_lock`)** with one-click dynamic range learning (`min_watts`–`max_watts`), non-destructive dual-store appliance sync (`user_devices` + `user_settings`), and a deterministic **`ApplianceSessionTracker`** FSM with `120s GRACE_HOLD` outage bridging.
4. **Navigation, Hardware Controls & Performance Optimization**: Added a physical 3-page OLED cyclic interface via the `BOOT` (`GPIO 0`) button (with `4s` hold Wi-Fi credential reset), a searchable and category-filtered appliance & mode picker (`AppliancePickerPopover`), fluid dashboard shells, pointer/touch sparkline scrubbing, and `next/dynamic` code splitting.

---

## 2. Technical Architecture, Pairing Security & 24-Hour Lease

### 2.1 Direct Account Claim (`claim_device_lease`) & 20-Second Presence Gate
- **1-Click Direct Lease (`POST /api/device/pair` -> `claim_device_lease` RPC)**:
  - Verifies hardware presence within the **20-second server gate** (`abs(ageMs) <= 20000`) and confirms no other verified account holds an active lease.
  - Because the OLED screen prioritizes clear power, voltage, current, Wi-Fi status, and device ID information instead of displaying an interactive PIN, legacy 6-digit PIN UI flows were retired in favor of verified Direct Account Pairing (with legacy `devices.pairing_*` columns retained in SQL for backward compatibility).

### 2.2 24-Hour Exclusive Hardware Lease (`public.device_owners`)
- **Single-Owner Partial Unique Index**:
  - `idx_unique_active_device_owner ON public.device_owners (device_id) WHERE (paired = true)` enforces strict mutual exclusion at the database constraint layer alongside `SECURITY DEFINER` RPCs (`check_device_lease`, `claim_device_lease`, `renew_device_lease`, `unpair_device`).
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
        E -- "PostgreSQL WAL CDC" --> G["Supabase Realtime WebSockets"]
    end

    subgraph PresenceAndNilm [Presence Hysteresis, 4-Stage Physics NILM & Manual Lock]
        G --> H["3-State Presence (Clock-Skew Guarded): ONLINE <=15s | DELAYED 15-30s | OFFLINE >30s"]
        H --> I["Stage 1: ZIP Voltage Normalization (alpha=2 Resistive, alpha=1 Motor, alpha=0.25 VFD, alpha=0 SMPS @ 230V)"]
        I --> J["Stage 2: Multi-Feature (P, PF, Q, I) Signature Scoring"]
        J --> K["Stage 3: Transient Step DeltaP & Motor Inrush Rejection (epsilon = max(3W, 0.02*P))"]
        K --> L["Stage 4: Bounded 0-1 Subset-Sum Solver (N <= 24, K <= 5) OR Manual Appliance Lock (Dynamic Range)"]
    end

    subgraph SessionAndUI [Session FSM, Non-Destructive Sync & Web App]
        L --> M["ApplianceSessionTracker FSM: CANDIDATE(N=3) -> ACTIVE -> CLOSING(N=5) -> GRACE_HOLD(120s) -> COMPLETED"]
        M -- "Trapezoidal kWh (<=30s Step Cap, Paused on Grace Hold)" --> N["D7: user_sessions (avg_w, peak_w, confidence, tariff_rate, method incl. manual_lock)"]
        M --> O["Next.js 15 App: Dual-Store Cloud Sync, Searchable Picker, Scrubbable Sparkline, PDF/CSV"]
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

### 4.4 Active Appliance Session State Machine (`src/lib/sessionTracker.ts` & `useApplianceSessions.ts`)
1. **Debounce & Grace Continuity**:
   - Opens sessions after `N_on = 3` consecutive positive detections (`CANDIDATE -> ACTIVE`).
   - Closes after `N_off = 5` consecutive absences when hardware remains `ONLINE` (`CLOSING_DEBOUNCE -> COMPLETED`).
   - Enters **`GRACE_HOLD`** (up to `120s`) when hardware drops `OFFLINE` mid-session, preserving session continuity while **pausing kWh integration** so outages accrue zero phantom energy.
2. **Trapezoidal Energy Integration & Rich Persistence**:
   - Integrates energy trapezoidally per telemetry interval capped at `30s`, persisting `device_id`, `category`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method`, and `last_seen_at` to `public.user_sessions`.

---

## 5. Summary of Production Database Objects (9 Tables)

| Database Object | Type | Functionality in Data Flow |
| :--- | :--- | :--- |
| `auth.users` | Table (Supabase Auth) | Owning identity anchor (`uuid PK`) enforced across all tenant RLS policies. |
| `public.devices` | Table (`D1`, `fillfactor=70`) | Live telemetry cache, SHA-256 key hash, NTP timestamp guard, and legacy internal pairing fields. |
| `public.device_owners` | Table (`D2`) | Exclusive 24-hour hardware leases (`idx_unique_active_device_owner`), `initial_energy` & `accumulated_kwh`. |
| `public.user_devices` | Table (`D3`) | Calibrated appliance profiles, `modes` JSONB, `daily_hours`, dynamic `min/max_watts`, synced with `user_settings["appliances"]`. |
| `public.user_history` | Table (`D4`) | Daily Asia/Manila `YYYY-MM-DD` kWh rollups (`live` / `estimated`). |
| `public.user_settings` | Table (`D5`) | Tariff rate (PHP/kWh), monthly budget cap, baseline watts, smart plug name, and backup `appliances` JSON catalog. |
| `public.user_calibrations` | Table (`D6`) | Raw calibration sample arrays, baseline watts, and trial stabilization bounds. |
| `public.user_sessions` | Table (`D7`) | Active / `grace_hold` / completed NILM & `manual_lock` runtime sessions with `device_id`, `avg_w`, `peak_w`, `confidence`, `tariff_rate`, `disaggregation_method`. |
| `public.device_telemetry_samples` | Table (`D8`) | Downsampled time-series telemetry log (`>= 10s` cadence or `>= 3.0W` step delta), indexed on `(device_id, recorded_at desc)`. |
| `ingest_device_telemetry()`, `claim_device_lease()`, `check_device_lease()`, `renew_device_lease()`, `unpair_device()` | Stored Procedures (`SECURITY DEFINER`) | Atomic telemetry ingestion + downsampling, 20s-gated Direct Account Claim, exclusive lease verification & 15-min renewal, and energy banking on unpair. |

---

## 6. Cross-Model Consistency Check Matrix

| Architectural Aspect | Context (`0.0`) | DFD Level 0 (`1.0`–`6.0`) | DFD Level 1 (`1.1`–`6.3`) | ERD (9 Tables) | Codebase Truth |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Direct Pairing & 20s Gate** | 20s live gate, Direct Account Claim | Process `2.0` + `D1`/`D2` | `2.1` (`<=20s`), `2.2` (`claim_device_lease`), `2.3` (`15m` renew) | `idx_unique_active_device_owner`, `active_until` | `PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`, `PairModal.tsx`, `schema.sql` |
| **Wi-Fi NVS & Offline Buffering** | Dual NVS Wi-Fi, 60-slot buffer, `D8` | Process `1.0 -> D8`, `D8 -> 6.0` | `1.1` (`ww_wifi` NVS + 60-slot buffer), `1.2 -> D8` (`>=10s / 3W`) | `device_telemetry_samples (device_id FK)` | `smart_meter.ino`, `config.h` (`OFFLINE_QUEUE_CAP = 60`), `schema.sql` |
| **Presence Hysteresis** | `ONLINE / DELAYED / OFFLINE` | `6.0 -> E2` | `6.1` (`<=15s / 15-30s / >30s`) | `devices.updated_at_ms`, `timestamp_source` | `useDeviceTelemetry.ts` (`15s` / `30s` + clock-skew guard) |
| **4-Stage NILM & Manual Lock** | ZIP, P/PF/Q/I, Inrush, Subset-Sum & Manual Lock | `6.0` + `D3` | `6.2` (Stages 1–4 + `manual_lock` dynamic range) | `user_devices`, `user_sessions.disaggregation_method` | `nilmEngine.ts` (`α=2/1/0.25/0`, `N<=24, K<=5`, `manual_lock`) |
| **Dual-Store Appliance Sync** | Dual-store cloud sync | `3.0 -> D3` + `D5` | `3.3` (`mergeCloudAppliances`) | `user_devices` + `user_settings["appliances"]` | `src/lib/applianceSync.ts` & `src/app/page.tsx` |
| **Appliance Session FSM** | `N_on=3 / N_off=5`, `120s` Grace Hold | `6.0 -> D7`, `4.0` kWh | `6.2 -> D7`, `4.1` (paused on grace hold) | `user_sessions` (18 columns, `status`, `last_seen_at`) | `sessionTracker.ts` & `useApplianceSessions.ts` |
| **Hardware OLED & Safety** | 3-Page 128x64 OLED (`BOOT`), 1800W/2200W | `1.0 -> E2`, `5.0 -> E2` | `1.3` (3-Page OLED + `BOOT` cycle), `5.1`–`5.3` | `devices` live registers | `config.h` (`128x64`), `oled_ui.h`, `calculations.ts` (`1500/1800/2200W`) |
