# Context Diagram (Process 0.0) - WattWatch Smart Electricity System

## 1. Visual Diagram
- High-Resolution PNG: [context-diagram-0-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.png)
- Source Vector SVG: [context-diagram-0-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.svg)

---

## 2. Gane & Sarson Architectural Overview
The Context Diagram establishes the highest-level operational boundary of **WattWatch**, defining the external entities interacting with the central system (**Process 0.0**).

### Central Process 0.0
**WattWatch Smart Electricity Monitoring & Disaggregation System**
- **Microcontroller & Resilient Telemetry**: ESP32 NodeMCU-32S dual-core Xtensa LX6 @ 240MHz, hardware watchdog timer, persistent `WiFiClientSecure` TLS connection reuse (`https.setReuse(true)`, 3,500ms timeout), NTP epoch synchronization (`timestamp_source`), and a 16-slot offline RAM ring buffer (`OfflineSample` downsampled every 10s during Wi-Fi dropouts).
- **Metrology Module**: Peacefair PZEM-004T v3.0 true-RMS sensor with optical isolation sampling 230V AC every 1,000ms (with clean zero-load heartbeat when PZEM reports `NAN` / unplugged load) and transmitting every 2,000ms.
- **Mains Electrical Connections**: 18 AWG copper insulated wiring (Red for Line/Live, Black for Neutral) spliced securely using WAGO 221-413 3-conductor compact lever nuts.
- **Local Display & Housing**: I2C IIC LCD 1602 display board (16 columns × 2 rows, PCF8574 I2C backpack) inside an IP65 waterproof ABS enclosure displaying live V, A, W, 60s offline grace countdown, and on-demand 6-digit pairing codes.
- **Hardware Lease & Hardened Pairing**: On-demand 6-digit LCD pairing handshake (`100000`–`999999`) enforcing a **20-second server presence gate** (`PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`), 5-minute code expiration, 5-attempt brute-force lockout (`pairing_failed_attempts`), strict single-owner partial unique index (`WHERE paired = true`), `check_device_lease` RPC, and a 24-hour sliding hardware lease (`active_until`).
- **Frontend Presence Hysteresis**: 3-state telemetry freshness state machine with server clock-skew offset estimation: **ONLINE** (`<= 15s`), **DELAYED** (`15s–30s`, retains live sparkline history without false dropout resets), and **OFFLINE** (`> 30s`), plus `visibilitychange`/`online` immediate resync.
- **Calibration, 4-Stage NILM & Active Session Tracker**: Zero-load idle baseline capture (~0.8W), 4-stage physics-aware NILM disaggregation (**ZIP Voltage Normalization**, **(P, PF, Q, I) Scoring**, **Transient Step & Motor Inrush Rejection**, **Bounded 0-1 Subset-Sum Solver**), and deterministic **`ApplianceSessionTracker`** FSM (`CANDIDATE N_on=3 -> ACTIVE -> CLOSING N_off=3 -> GRACE_HOLD 90s -> COMPLETED`).

---

## 3. External Entities & Data Flows

### 1. Electrical Load / Monitored Appliance
- **Input Flow (`230V AC Current Waveform via CT`)**: 230V 60Hz single-phase AC current waveform passing through the split-core Current Transformer (CT) and voltage sensed across 18 AWG tap lines.
- **Supported Profiles**: Resistive heating loads (kettles, rice cookers, flat irons; `α = 2`), inductive motor loads (fans, compressors; `α = 1`), and Switched-Mode Power Supply (SMPS) electronics (`α = 0`).

### 2. Household User / Residential Consumer
- **Input Flow (`6-Digit Pair, Calibrate & Budget`)**:
  - Wi-Fi captive portal configuration (`192.168.4.1`).
  - On-demand 6-digit pairing request and PIN submission within a **20-second** active telemetry presence gate (paired with `min-h-[44px]` accessible controls and responsive mobile bottom-sheet UI).
  - Appliance calibration initiation (Single Power or Variable/Multi-Setting) and daily usage hours configuration.
  - Utility tariff rate (PHP/kWh) and monthly budget cap configuration.
- **Output Flow from Hardware (`LCD 1602 Live V/A/W, Offline & Pair Code`)**:
  - Real-time V, A, W metrics, `[Offline]` local fallback countdown (`60s` grace), and ephemeral 6-digit pairing codes displayed on the I2C LCD 1602 board.

### 3. Supabase Cloud Infrastructure
- **Output Flow to Cloud (`HTTPS Telemetry, Flush & Pair RPC`)**: Authenticated telemetry packets and queued offline ring-buffer samples dispatched over persistent HTTPS to PostgreSQL RPC `public.ingest_device_telemetry`, plus pairing/lease calls (`request_pairing_code`, `pair_device`, `claim_device_lease`, `check_device_lease`, `unpair_device`).
- **Input Flow from Cloud (`6-Digit Code, Lease & Sample State`)**: Ephemeral 6-digit pairing code delivery, 9-table multi-tenant Row-Level Security isolation (`auth.uid() = user_id`), per-user energy baseline snapshots (`initial_energy`, `accumulated_kwh`), 24-hour sliding lease management, and `>= 10s / >= 3W` downsampled telemetry history (`device_telemetry_samples`).
- **Output Flow to Consumer (`Realtime Dashboard, Presence, NILM Sessions & PDF/CSV Reports`)**: Real-time WebSocket telemetry stream, 3-state presence indicator, 1Hz live & 90s grace-hold appliance session tracking cards, pointer-scrubbable sparklines, overload alerts (1800W Caution / 2200W Critical), and downloadable CSV/PDF energy reports.
