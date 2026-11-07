# Data Flow Diagram (DFD) Level 0 - WattWatch Core Processes

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Architecture & Notation Standard
This diagram uses strict **Gane & Sarson notation**:
- **Processes (1.0 to 6.0)**: Rounded rectangles with partitioned top header band displaying process number.
- **External Entities**: Sharp-cornered rectangular boxes.
- **Data Stores (D1 to D5)**: Open-ended rectangles with a vertical partition separating store ID from name.
- **Data Flows**: Solid directed lines with descriptive noun labels.

---

## 3. Core Functional Subsystems

### Process 1.0: Edge Metrology Sensing & Telemetry Ingestion
- Reads true-RMS measurements from PZEM-004T v3.0 via ESP32 UART2 (9600 baud).
- Updates the local 16x2 character I2C LCD 1602 display board in real time.
- Dispatches signed telemetry JSON packets over HTTPS to Supabase RPC `public.ingest_device_telemetry`, updating data store `D1: devices`.

### Process 2.0: Hardware Pairing & 24-Hour Lease Control
- Verifies physical device presence within a 25-second telemetry freshness window.
- Performs 1-Click pairing handshake from the Web App, binding a renewable 24-hour lease in `D2: device_owners`.
- Maintains lease via 15-minute background heartbeat or revokes lease upon unpair.

### Process 3.0: Appliance Calibration & Baseline Subtraction
- Captures 10-second quiescent zero-load baseline ($P_{\text{baseline}} \approx 0.8\text{W}$).
- Samples active appliance load under two distinct options:
  - **Single Power Appliance Option**: For constant-wattage loads (kettles, irons, heaters), calculating single signature wattage.
  - **Multi-Setting (Variable) Appliance Option**: For variable/multi-step loads (electric fans speeds 1–3, inverter units), capturing the operational min/max wattage envelope.
- Subtracts baseline ($P_{\text{net}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$) and saves to `D3: user_devices` and `user_calibrations`.

### Process 4.0: Energy Consumption & Utility Cost Computation
- Integrates net cumulative kilowatt-hours ($\Delta E = \max(0, E_{\text{pzem}} - E_{\text{init}})$).
- Calculates hourly burn rate and projected 30-day billing cost based on local Philippine utility tariffs (PHP/kWh).
- Logs daily aggregated records to `D4: user_history` and `user_sessions`.

### Process 5.0: Autonomous Threshold Alerting & Safety Monitoring
- Compares live active power against two safety thresholds: **800W Caution** and **1000W Critical Overload**.
- Drives local acoustic alarm via ESP32 GPIO connected to passive buzzer.
- Dispatches visual emergency alert banner and audio chime to the user's Web Dashboard.

### Process 6.0: Real-Time Web Dashboard & Analytics Reporting
- Subscribes to Supabase Realtime WebSocket feed for sub-second UI updates.
- Matches active load against calibrated appliance profiles in `D3: user_devices`.
- Provides interactive daily/weekly consumption bar charts, appliance breakdowns, and CSV/PDF report export.
