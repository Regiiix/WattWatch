# Context Diagram (Process 0.0) - WattWatch Smart Electricity System

## 1. Visual Diagram
- High-Resolution PNG: [context-diagram-0-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.png)
- Source Vector SVG: [context-diagram-0-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.svg)

---

## 2. Gane & Sarson Architectural Overview
The Context Diagram establishes the highest-level operational boundary of **WattWatch**, defining the external entities interacting with the central system (**Process 0.0**).

### Central Process 0.0
**WattWatch Smart Electricity Monitoring & Disaggregation System**
- **Microcontroller, Wi-Fi Persistence & Resilient Telemetry**: ESP32 NodeMCU-32S dual-core Xtensa LX6 @ 240MHz (Core 1 metrology & OLED UI, Core 0 `CloudSync`), hardware watchdog timer (`20s`), permanent NVS Wi-Fi storage (`Preferences "ww_wifi"` with cold-boot radio reset and non-interrupting DHCP guard), persistent `WiFiClientSecure` TLS connection reuse (`https.setReuse(true)`, `3,500ms` timeout), NTP epoch synchronization (`timestamp_source`), and a 60-slot offline RAM ring buffer (`OfflineSample` downsampled every 10s during Wi-Fi dropouts).
- **Metrology Module**: Peacefair PZEM-004T v3.0 true-RMS sensor with optical isolation sampling 230V AC every 1,000ms (with clean zero-load heartbeat when PZEM reports `NAN` / unplugged load) and transmitting every 2,000ms.
- **Mains Electrical Connections**: 18 AWG copper insulated wiring (Red for Line/Live, Black for Neutral) spliced securely using WAGO 221-413 3-conductor compact lever nuts.
- **Local Display, Physical BOOT Navigation & Housing**: SSD1306 128x64 I2C OLED display (`0x3C`, `GPIO 21` SDA / `GPIO 22` SCL) inside an IP65 waterproof ABS enclosure with `BOOT` (`GPIO 0`) short-press 3-page navigation (Page 1: Live Power/Voltage/Current/PF, Page 2: Voltage/Frequency/Current/PF/Wi-Fi RSSI, Page 3: Device ID/IP/Offline Buffer), `4s` hold Wi-Fi reset, `8s` offline grace transition, offline buffer progress (`N/60`), and overload warnings (`>= 1800W` / `> 2200W`).
- **Hardware Lease & Direct Account Pairing**: Direct Account Pairing (`POST /api/device/pair` -> `claim_device_lease`) enforcing a **20-second server presence gate** (`PAIRING_PRESENCE_GATE_WINDOW_MS = 20000`), strict single-owner partial unique index (`WHERE paired = true`), `check_device_lease` / `renew_device_lease` / `unpair_device` RPCs, and a 24-hour sliding hardware lease (`active_until > now()`).
- **Frontend Presence Hysteresis**: 3-state telemetry freshness state machine with server clock-skew offset estimation: **ONLINE** (`<= 15s`), **DELAYED** (`15s–30s`, retains live sparkline history without false dropout resets), and **OFFLINE** (`> 30s`), plus `visibilitychange`/`online` immediate resync.
- **Calibration, 4-Stage NILM, Manual Lock Mode & Active Session Tracker**: Zero-load idle baseline capture (~0.8W), 4-stage physics-aware NILM disaggregation (**ZIP Voltage Normalization**, **(P, PF, Q, I) Scoring**, **Transient Step & Motor Inrush Rejection**, **Bounded 0-1 Subset-Sum Solver** `N <= 24, K <= 5`), **Manual Single-Appliance Lock Mode (`manual_lock`)** with dynamic wattage range learning (`min_watts`–`max_watts`), non-destructive dual-store cloud appliance sync (`user_devices` + `user_settings`), and deterministic **`ApplianceSessionTracker`** FSM (`CANDIDATE N_on=3 -> ACTIVE -> CLOSING N_off=5 -> GRACE_HOLD 120s -> COMPLETED`).

---

## 3. External Entities & Data Flows

### 1. Electrical Load / Monitored Appliance
- **Input Flow (`230V AC Current Waveform via CT`)**: 230V 60Hz single-phase AC current waveform passing through the split-core Current Transformer (CT) and voltage sensed across 18 AWG tap lines.
- **Supported Profiles**: Resistive heating loads (kettles, rice cookers, flat irons; `α = 2`), inductive motor loads (fans, compressors; `α = 1`), inverter/VFD variable loads (`α = 0.25`), and Switched-Mode Power Supply (SMPS) electronics (`α = 0`).

### 2. Household User / Residential Consumer
- **Input Flow (`Direct Pair, Calibrate & Budget`)**:
  - Wi-Fi captive portal configuration (`192.168.4.1`, `WattWatch-Setup`, resettable via 4s hold of `GPIO 0` `BOOT`), persisted across power cycles in ESP32 NVS (`Preferences "ww_wifi"`).
  - Direct Account Pairing (`claim_device_lease`) within a **20-second** active hardware telemetry presence gate and safe unpairing (`unpair_device`).
  - Appliance calibration initiation (Single Power or Variable/Multi-Setting, ±20% default tolerance), daily usage hours configuration, searchable/category-filtered appliance selection, and optional **Manual Single-Appliance Lock Mode (`manual_lock`)**.
  - Utility tariff rate (PHP/kWh) and monthly budget cap configuration.
- **Output Flow from Hardware (`3-Page OLED V/A/W, Wi-Fi & Sync Status`)**:
  - Real-time W, V, A, PF, frequency, Wi-Fi signal strength (`RSSI`), device IP/ID, `LOCAL [Offline]` fallback (`8s` grace + `Saved offline: N/60`), overload footer (`>= 1800W` / `> 2200W`), and pairing/sync prompts across 3 `BOOT`-navigable pages on the 128x64 I2C OLED display.

### 3. Supabase Cloud Infrastructure
- **Output Flow to Cloud (`HTTPS Telemetry, Flush & Pair RPC`)**: Authenticated telemetry packets and queued offline ring-buffer samples dispatched over persistent HTTPS to PostgreSQL RPC `public.ingest_device_telemetry`, plus pairing/lease and appliance sync calls (`claim_device_lease`, `check_device_lease`, `renew_device_lease`, `unpair_device`, `user_devices`, `user_settings`).
- **Input Flow from Cloud (`Lease Status, Sync Ack & Sample State`)**: Pair/lease status synchronization (`hasPairedUser`), 9-table multi-tenant Row-Level Security isolation (`auth.uid() = user_id`), per-user energy baseline snapshots (`initial_energy`, `accumulated_kwh`), 24-hour sliding lease management, dual-store appliance sync acknowledgments, and `>= 10s / >= 3W` downsampled telemetry history (`device_telemetry_samples`).
- **Output Flow to Consumer (`Realtime Dashboard, Presence, NILM Sessions & PDF/CSV Reports`)**: Real-time WebSocket telemetry stream, 3-state presence indicator, 1Hz live & 120s grace-hold appliance session tracking cards (Automatic NILM and Manual Lock), pointer-scrubbable sparklines, overload alerts (1800W Caution / 2200W Critical), and downloadable CSV/PDF energy reports.
