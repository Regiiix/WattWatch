# Context Diagram (Process 0.0) - WattWatch Smart Electricity System

## 1. Visual Diagram
- High-Resolution PNG: [context-diagram-0-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.png)
- Source Vector SVG: [context-diagram-0-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/context-diagram-0-0.svg)

---

## 2. Gane & Sarson Architectural Overview
The Context Diagram establishes the highest-level operational boundary of **WattWatch**, defining the external entities interacting with the central system (Process 0.0).

### Central Process 0.0
**WattWatch Smart Electricity Monitoring & Appliance Recognition System**
- **Microcontroller**: ESP32 NodeMCU-32S dual-core Xtensa LX6 @ 240MHz, hardware watchdog timer.
- **Metrology Module**: Peacefair PZEM-004T v3.0 true-RMS sensor with optical isolation.
- **Mains Electrical Connections**: 18 AWG copper insulated wiring (Red for Line/Live, Black for Neutral) spliced securely using WAGO 221-413 3-conductor compact lever nuts.
- **Local Display**: I2C IIC LCD 1602 display board (16 columns × 2 rows, PCF8574 I2C backpack) showing live V, A, W, and Wi-Fi status.
- **Protective Housing**: Heavy-duty IP65 waterproof ABS enclosure replacing initial cardboard prototyping.
- **Calibration Subsystem**: Zero-load idle baseline capture (~0.8W) with two operational modes: Single Power Appliance Option and Multi-Setting (Variable) Appliance Option.

---

## 3. External Entities & Data Flows

### 1. Monitored Electrical Appliance / Load
- **Input Flow to System**: 230V 60Hz single-phase AC current waveform passing through the split-core Current Transformer (CT) and voltage sensed across 18 AWG tap lines.
- **Supported Profiles**: Single power appliances (heaters, irons, kettles) and variable/multi-step appliances (fans, inverter compressors).

### 2. Household User / Consumer
- **Input Flows to System**:
  - Wi-Fi captive portal configuration (`192.168.4.1`).
  - 1-Click cloud pairing via Web App within 25-second active telemetry presence gate.
  - Appliance calibration initiation (Single Power or Multi-Setting).
  - Monthly budget cap configuration (PHP).
- **Output Flows from System**:
  - Real-time V, A, W metrics and network status displayed on the I2C LCD 1602 display board.
  - Acoustic pulsed alarm from local piezo buzzer at 800W Caution and 1000W Critical Overload.
  - Interactive Next.js 15 Web Dashboard with real-time gauges, historical charts, and CSV/PDF report downloads.

### 3. Supabase Cloud Infrastructure
- **Output Flows to Cloud**: Authenticated JSON telemetry batches dispatched over HTTPS to PostgreSQL RPC function `public.ingest_device_telemetry`.
- **Input Flows to System**: Realtime WebSocket subscriptions, multi-tenant Row-Level Security verification, and active 24-hour lease management in `device_owners`.
