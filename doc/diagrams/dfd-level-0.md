# Data Flow Diagram (DFD) Level 0 - Core System Architecture

## 1. Visual Diagram
- High-Resolution PNG: [dfd-level-0.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.png)
- Source Vector SVG: [dfd-level-0.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/dfd-level-0.svg)

---

## 2. Overview in Plain Language
The Data Flow Diagram (DFD) Level 0 shows the entire **WattWatch** system broken down into 6 main functional steps. Each step has clear inputs (incoming data) and outputs (outgoing data), showing exactly how electricity information travels from the appliance to the user's phone or computer screen.

### External Entities
- **ELECTRICAL APPLIANCE**: The physical appliance (electric fan, kettle, iron, refrigerator) plugged into the WattWatch socket.
- **HOUSEHOLD CONSUMER**: The homeowner, student, or tenant who views the meter screen, pairs the device, and uses the web app to manage electricity costs.

---

## 3. The 6 Core Processes

### Process 1.0: Measure Power & Send to Cloud
- **What it does**: Reads live electricity from the wall outlet every second (Volts, Amps, Watts, and Kilowatt-Hours), updates the local meter screen, and sends measurements over home Wi-Fi to the online database.
- **Incoming Data**:
  - `Electricity Draw`: AC power signals from the monitored appliance.
- **Outgoing Data**:
  - `Meter Screen Numbers (W/V)`: Sent to the household consumer on the physical 16x2 character screen.
  - `Save Live Readings`: Sent to store **D1: devices** in the cloud database.

### Process 2.0: Connect Meter to Account
- **What it does**: Allows the user to pair their smart meter to their personal account with one click in the web app, after checking that the meter has sent a fresh signal in the last 25 seconds.
- **Incoming Data**:
  - `Click Pair`: User request from the web application.
  - `Recent Meter Signal (25s)`: Read from store **D1: devices** to verify the meter is online.
- **Outgoing Data**:
  - `Save User Link`: Written to store **D2: device_owners** to lock the meter to the user for 24 hours.
  - `Pair Success`: Confirmation message sent back to the user.

### Process 3.0: Learn Appliance Power Use
- **What it does**: Measures how much electricity the meter itself uses when idle (~0.8 Watts), tests the running appliance (using Single Power mode for steady loads or Variable mode for multi-speed loads), and subtracts the idle draw to find true appliance power.
- **Incoming Data**:
  - `Calibrate Appliance`: User command selecting appliance name and mode.
  - `Live Power Samples`: Active wattage readings streamed from store **D1: devices**.
- **Outgoing Data**:
  - `Save Appliance Profile`: Written to store **D3: user_devices** (saving real appliance wattage).
  - `Calibration Done`: Notice sent to the user when calibration is complete.

### Process 4.0: Calculate Electric Bill & Usage
- **What it does**: Tracks daily kilowatt-hours used and multiplies by the user's local electricity rate (e.g. PHP 11.50/kWh) to show daily cost and estimate the full 30-day electric bill.
- **Incoming Data**:
  - `Total Kilowatt-Hours`: Read from store **D1: devices**.
  - `Electricity Price (Pesos/kWh)`: Read from store **D5: user_settings**.
- **Outgoing Data**:
  - `Save Daily History`: Logged into store **D4: user_history** for charts and budgeting.

### Process 5.0: Overload Warning & Safety Alarm
- **What it does**: Continuously checks running watts against two safety thresholds: **800 Watts for Caution** and **1000 Watts for Critical Danger**.
- **Incoming Data**:
  - `Live Active Watts`: Streamed continuously from store **D1: devices**.
- **Outgoing Data**:
  - `Loud Buzzer Alarm & Screen Warning`: Immediate acoustic beeping on the physical meter and yellow/red warning message on the user's web app.

### Process 6.0: Show Web Dashboard & Reports
- **What it does**: Updates the live power dial in the web app, matches running watts to saved appliance names, and creates daily usage charts and PDF reports.
- **Incoming Data**:
  - `Live Volts & Watts`: Streamed from store **D1: devices**.
  - `Saved Appliance List`: Loaded from store **D3: user_devices**.
  - `Daily History Log`: Loaded from store **D4: user_history**.
  - `Monthly Peso Budget`: Loaded from store **D5: user_settings**.
- **Outgoing Data**:
  - `Live Web Dashboard, Daily Usage Charts & PDF Report`: Delivered interactively to the household consumer.
