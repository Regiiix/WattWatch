# Data Flow Diagram (DFD) Level 0 - Core System Architecture

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Overview in Plain Language
The Data Flow Diagram (DFD) Level 0 decomposes the **WattWatch** system (`Process 0.0`) into **6 core processes** (`1.0` to `6.0`) and **7 data stores** (`D1` to `D7`). Every process has balanced inputs and outputs that trace how electrical telemetry, 6-digit LCD pairing codes, 24-hour multi-tenant leases, NILM appliance profiles, calibration trials, and disaggregated usage sessions flow through the system.

### External Entities
- **ELECTRICAL APPLIANCE**: The physical household load (electric fan, kettle, flat iron, rice cooker, refrigerator) plugged into the WattWatch smart socket.
- **HOUSEHOLD CONSUMER**: The homeowner, student, or tenant who reads the physical 16x2 LCD screen, pairs the meter using the 6-digit code, calibrates appliances, and monitors electricity usage and costs on the web dashboard.

### Data Stores (`D1` – `D7`)
- **D1: `devices` (Meter & Pair State)**: Stores real-time electrical readings (`voltage`, `current`, `power`, `energy`, `frequency`, `pf`) alongside on-demand 6-digit LCD pairing state (`pairing_code`, `pairing_code_expires_at`, `pairing_requested`, `pairing_requested_at`).
- **D2: `device_owners` (24h Lease)**: Stores the active 24-hour user lease (`active_until`) and per-user energy isolation baselines (`initial_energy`, `accumulated_kwh`).
- **D3: `user_devices` (Appliances)**: Stores calibrated appliance signatures (`watts`, `min_watts`, `max_watts`, `modes`, `daily_hours`, `category`).
- **D4: `user_history` (Daily Rollup)**: Stores daily energy consumption rollups (`date`, `kwh`) per user.
- **D5: `user_settings` (Rate & Budget)**: Stores the user's electricity tariff (`rate`, Pesos/kWh) and monthly target budget (`budget`).
- **D6: `user_calibrations` (Trials)**: Stores raw and baseline-subtracted calibration trial logs (`baseline_w`, `net_w`, `raw_samples`) for accuracy auditing.
- **D7: `user_sessions` (NILM Log)**: Stores disaggregated appliance runtime sessions (`started_at`, `ended_at`, `duration_seconds`, `avg_watts`, `estimated_kwh`).

---

## 3. The 6 Core Processes

### Process 1.0: Measure Power & Send to Cloud
- **What it does**: Samples 230V AC electricity every second via the PZEM-004T sensor, sends readings over Wi-Fi to the cloud (`ingest_device_telemetry`), receives any active 6-digit pairing code from the cloud response, and updates the 16x2 I2C LCD screen.
- **Incoming Data**:
  - `Electricity Draw`: 230V AC load current and voltage from **ELECTRICAL APPLIANCE**.
  - `6-Digit Pair Code`: Active pairing code and request flag returned from **D1: `devices`** during telemetry ingestion when pairing is requested.
- **Outgoing Data**:
  - `Save Live Readings`: Real-time V, A, W, kWh, Hz, and PF written to **D1: `devices`**.
  - `LCD V/W & 6-Digit Code`: Real-time voltage/wattage readings or the temporary 6-digit pairing code displayed on the physical LCD for **HOUSEHOLD CONSUMER**.

### Process 2.0: Connect Meter to Account
- **What it does**: Generates an on-demand 6-digit pairing code after verifying the meter sent telemetry within the last 25 seconds, validates the user-entered 6-digit code, binds a 24-hour sliding lease with per-user energy baselines, and banks session kWh upon unpair or lease expiration.
- **Incoming Data**:
  - `6-Digit Pair Code`: Pairing code request and 6-digit code submission from **HOUSEHOLD CONSUMER**.
  - `25s Signal & Code Match`: Fresh telemetry heartbeat check (`<= 25s`) and stored pairing code verification from **D1: `devices`**.
- **Outgoing Data**:
  - `Save 24h Lease & kWh`: Writes `active_until` (+24h), `initial_energy` snapshot, and banked `accumulated_kwh` to **D2: `device_owners`**.
  - `24h Lease Active`: Pairing confirmation and lease status returned to **HOUSEHOLD CONSUMER**.

### Process 3.0: Learn Appliance Power Use
- **What it does**: Captures the 10-second idle baseline (`~0.8W`), samples active appliance power across single or multi-setting modes (`modes`), subtracts the baseline, saves the appliance profile with typical daily usage hours, and records the calibration trial log.
- **Incoming Data**:
  - `Calibrate / Edit Load`: Appliance name, category, daily usage hours, and calibration commands from **HOUSEHOLD CONSUMER**.
  - `Live Power Samples (W)`: Active wattage stream from **D1: `devices`**.
- **Outgoing Data**:
  - `Save Appliance Profile`: Writes net wattage, min/max bounds, `modes` JSONB, `daily_hours`, and `category` to **D3: `user_devices`**.
  - `Save Calibration Trial`: Writes raw samples, baseline watts, and net watts to **D6: `user_calibrations`**.
  - `Calibration Saved`: Confirmation returned to **HOUSEHOLD CONSUMER**.

### Process 4.0: Calculate Electric Bill & Usage
- **What it does**: Computes isolated per-user energy consumption (`accumulated_kwh + max(0, energy - initial_energy)`), multiplies by the user's local electricity tariff (Pesos/kWh), forecasts 30-day costs, and records daily energy rollups.
- **Incoming Data**:
  - `Total Meter kWh`: Cumulative hardware kWh register from **D1: `devices`**.
  - `User Lease Baseline`: `initial_energy` and `accumulated_kwh` from **D2: `device_owners`**.
  - `Price (Pesos/kWh)`: Local utility tariff from **D5: `user_settings`**.
- **Outgoing Data**:
  - `Save Daily History`: Daily kWh rollup written to **D4: `user_history`**.

### Process 5.0: Overload & Safety Warning System
- **What it does**: Continuously evaluates active wattage against the **1800W High Load Caution** (80% continuous rating of 10A extension cord) and **2200W+ Critical Overload** thresholds, displaying high-contrast visual safety banners and load combination warnings on the web application.
- **Incoming Data**:
  - `Live Active Watts`: Real-time power readings from **D1: `devices`**.
- **Outgoing Data**:
  - `Overload Caution (1800W) & Critical Safety Alert (2200W)`: Digital safety warning banners and high-load guidance delivered to **HOUSEHOLD CONSUMER**.

### Process 6.0: Show Web Dashboard & Reports
- **What it does**: Renders real-time gauges, disaggregates running appliances via subset-sum and active-session continuity (`useNilmDisaggregation`), logs appliance runtime sessions, computes bill-reduction savings projections, and exports CSV/PDF reports.
- **Incoming Data**:
  - `Live Volts & Watts`: Real-time telemetry from **D1: `devices`**.
  - `Saved Appliance Profiles`: Calibrated appliance signatures and `daily_hours` from **D3: `user_devices`**.
  - `Daily History Log`: Historical daily kWh records from **D4: `user_history`**.
  - `Monthly Peso Budget`: Target budget and tariff settings from **D5: `user_settings`**.
- **Outgoing Data**:
  - `Save Usage Session`: Disaggregated appliance runtime sessions written to **D7: `user_sessions`**.
  - `Live Web Dashboard, NILM Sessions, Savings & PDF/CSV Reports`: Interactive analytics, appliance breakdown, and downloadable reports delivered to **HOUSEHOLD CONSUMER**.
