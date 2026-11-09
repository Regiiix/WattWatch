# Context Diagram (Process 0.0) - WattWatch Smart Electricity System

## 1. Visual Diagram
- High-Resolution PNG: [context-diagram-0-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.png)
- Source Vector SVG: [context-diagram-0-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.svg)

---

## 2. Gane & Sarson Architectural Overview
The Context Diagram establishes the highest-level operational boundary of **WattWatch**, defining the external entities interacting with the central system (Process 0.0).

### Central Process 0.0
**WattWatch Smart Electricity Monitoring & Disaggregation System**
- **Microcontroller**: ESP32 NodeMCU-32S dual-core Xtensa LX6 @ 240MHz, hardware watchdog timer.
- **Metrology Module**: Peacefair PZEM-004T v3.0 true-RMS sensor with optical isolation.
- **Mains Electrical Connections**: 18 AWG copper insulated wiring (Red for Line/Live, Black for Neutral) spliced securely using WAGO 221-413 3-conductor compact lever nuts.
- **Local Display**: I2C IIC LCD 1602 display board (16 columns × 2 rows, PCF8574 I2C backpack) showing live V, A, W, network status, and on-demand 6-digit pairing codes.
- **Protective Housing**: Heavy-duty IP65 waterproof ABS enclosure.
- **Hardware Lease & Pairing**: On-demand 6-digit LCD pairing handshake (`100000`–`999999`) with a 25-second live telemetry presence gate and a 24-hour sliding hardware lease (`active_until`).
- **Calibration & NILM Subsystem**: Zero-load idle baseline capture (~0.8W) with Single Power and Multi-Setting (Variable) calibration modes, multi-appliance subset-sum disaggregation, and active-session continuity.

---

## 3. External Entities & Data Flows

### 1. Electrical Load / Monitored Appliance
- **Input Flow to System (`230V AC Current Waveform via CT`)**: 230V 60Hz single-phase AC current waveform passing through the split-core Current Transformer (CT) and voltage sensed across 18 AWG tap lines.
- **Supported Profiles**: Fixed single-power loads (heaters, irons, kettles), multi-setting loads (electric fans), and variable/inverter appliances.

### 2. Household User / Residential Consumer
- **Input Flows to System (`6-Digit Pairing, Calibration & Budget Config`)**:
  - Wi-Fi captive portal configuration (`192.168.4.1`).
  - On-demand 6-digit pairing request and code submission within a 25-second active telemetry presence gate.
  - Appliance calibration initiation (Single Power or Variable/Multi-Setting) and daily usage hours configuration.
  - Monthly budget cap and tariff rate configuration (PHP/kWh).
- **Output Flows from System (`LCD 1602 Live V/A/W, Status & 6-Digit Code`)**:
  - Real-time V, A, W metrics, network status, and ephemeral 6-digit pairing codes displayed on the I2C LCD 1602 display board.
  - Digital overload and thermal safety warning banners on the web dashboard at 1,800W (High Load Caution) and 2,200W+ (Critical Overload / 10A Cord Ceiling).
  - Interactive Next.js 15 Web Dashboard with real-time gauges, disaggregated appliance sessions, historical charts, bill-reduction projections, and CSV/PDF report downloads.

### 3. Supabase Cloud Infrastructure
- **Output Flows to Cloud (`HTTPS Telemetry & Pair RPC`)**: Authenticated JSON telemetry batches dispatched over HTTPS to PostgreSQL RPC `public.ingest_device_telemetry`, and pairing handshake calls (`request_device_pairing_code`, `claim_device_with_code`).
- **Input Flows to System (`6-Digit Code & 24h Lease State`)**: Ephemeral 6-digit pairing code delivery to ESP32 firmware, multi-tenant Row-Level Security verification, per-user energy baseline snapshots (`initial_energy`, `accumulated_kwh`), and 24-hour sliding lease management in `device_owners`.
- **Output Flows to Consumer (`Realtime Web Dashboard, NILM Sessions & CSV/PDF Reports`)**: Live WebSocket telemetry stream, recognized appliance sessions, daily consumption rollups, and downloadable reports.
