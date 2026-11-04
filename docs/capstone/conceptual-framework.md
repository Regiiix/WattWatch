# Conceptual Framework: WattWatch IoT Appliance Energy Monitor

**Document version:** 2.1 (Institutional IPO Model)  
**Project:** WattWatch | IoT Appliance Energy-Monitoring & Awareness System  
**Document path:** `docs/capstone/conceptual-framework.md`  
**Associated vector diagram:** [`docs/capstone/conceptual-framework.svg`](conceptual-framework.svg)  

---

## 1. Overview and Academic Structure

The **Conceptual Framework** articulates the operational structure of **WattWatch**, establishing the direct flow of energy signals, data transformations, and analytical deliverables. The study employs the classic **Input - Process - Output (IPO)** model, augmented with explicit scientific and engineering foundations (*"Supported by: ..."*) mapped to each phase of the system lifecycle, strictly conforming to the Saint Joseph College BSIT capstone standard.

```mermaid
flowchart TD
    subgraph INPUT["INPUT"]
        I1["Raw Current Signals (From Electrical Load)"]
        I2["Manual Utility Rates"]
        I3["Alert Thresholds"]
        I_Sup["Supported by: Internet of Things (IoT), Embedded Systems\nIntegration, Electric Power Measurement"]
    end

    subgraph PROCESS["PROCESS"]
        P1["Ingestion and Processing of Current Signals"]
        P2["Computation of Cumulative Consumption & Costs"]
        P3["Evaluation of Alert Thresholds"]
        P_Sup["Supported by: Real-Time Monitoring Systems, Automation\nTheory, Technology Acceptance Model (TAM)"]
    end

    subgraph OUTPUT["OUTPUT"]
        O1["Real-Time Usage Analytics"]
        O2["Estimated Cost Reports"]
        O3["Automated Threshold Alerts"]
        O_Sup["Supported by: Energy Consumption Awareness Theory,\nSmart Energy Management Systems"]
    end

    INPUT ==> PROCESS
    PROCESS ==> OUTPUT

    classDef stage fill:#ffffff,stroke:#000000,stroke-width:2px,color:#000000;
    classDef card fill:#ffffff,stroke:#333333,stroke-width:1px,color:#000000;
    classDef support fill:#f8fafc,stroke:#64748b,stroke-width:1px,font-style:italic,color:#334155;

    class INPUT,PROCESS,OUTPUT stage;
    class I1,I2,I3,P1,P2,P3,O1,O2,O3 card;
    class I_Sup,P_Sup,O_Sup support;
```

---

## 2. Stage 1: INPUT

The Input stage represents the physical electrical parameters, user-defined configurations, and threshold parameters introduced into the system:

### 2.1 Raw Current Signals (From Electrical Load)
The primary physical inputs originate from the electrical appliance connected to the monitored extension-wire circuit. The Peacefair PZEM-004T v3.0 dedicated metering chip measures:
- **True-RMS Voltage ($V_{\text{RMS}}$)**: AC line voltage ($80.0\text{ to }260.0\text{ V AC}$, nominal $220\text{V} \pm 10\%$).
- **True-RMS Current ($I_{\text{RMS}}$)**: AC load current ($0.00\text{ to }100.00\text{ A}$) captured non-invasively through an external current transformer (CT) coil.
- **Active Power ($P$)**: Real instantaneous power dissipated by the appliance ($0.0\text{ to }23,000.0\text{ W}$).
- **Cumulative Active Energy ($E$)**: Integrated electrical energy recorded in kilowatt-hours ($0.000\text{ to }9,999.000\text{ kWh}$).
- **Grid Frequency ($f$)**: AC mains oscillation frequency ($45.0\text{ to }65.0\text{ Hz}$, nominal $60.0\text{ Hz}$).
- **Power Factor ($PF$)**: Ratio of real power to apparent power ($0.00\text{ to }1.00$).
- **Hardware Idle Baseline**: Non-zero self-consumption of the monitoring circuit ($P_{\text{baseline}} \approx 1.8\text{--}2.5\text{W}$), measured during zero-load calibration.

### 2.2 Manual Utility Rates
- **Electricity Tariff Rate**: Retail rate per kilowatt-hour in Philippine Pesos entered manually by the user ($\text{₱}/\text{kWh}$, e.g., local SOLECO cooperative tariff $\approx \text{₱}11.00\text{--}\text{₱}15.00/\text{kWh}$).
- **Assumed Daily Operating Hours ($t_{\text{daily}}$)**: User-entered operating duration per day (default 4.0 hours) representing customary usage habits.

### 2.3 Alert Thresholds
- **Monthly Budget Ceiling**: Target monthly spending ceiling in Philippine Pesos (e.g., ₱500.00, ₱1,500.00, ₱3,000.00).
- **Appliance Warning Limits**: Configurable power and energy thresholds per appliance ($kWh/\text{month}$).
- **Dynamic 6-Digit Pairing PIN**: Single-use code generated on hardware startup (`Code: %06u`) to claim and authorize the 24-hour renewable hardware lease.

### 2.4 Theoretical Grounding (Supported by)
- **Internet of Things (IoT)**: Dictates edge-to-cloud connectivity and machine-to-machine data ingestion.
- **Embedded Systems Integration**: Governs the hardware bus coupling between the ESP32 microcontroller, PZEM-004T sensor, and local OLED display.
- **Electric Power Measurement**: Establishes mathematical discrete numerical integration across alternating waveforms ($p(t) = v(t) \cdot i(t)$).

---

## 3. Stage 2: PROCESS

The Process stage encompasses the computational, calibration, mathematical, and cryptographic operations performed across the ESP32 edge microcontroller and Supabase PostgreSQL backend:

### 3.1 Ingestion and Processing of Current Signals
- **UART Modbus-RTU Telemetry Sampling**: The ESP32 polls the PZEM-004T every 1,000ms over hardware UART2 (GPIO16/GPIO17) at 9600 baud.
- **Autonomous Fast-Boot & Fallback**: Fast 8-second Wi-Fi timeout; if the network is disconnected, the ESP32 operates autonomously, displaying live Volts, Amps, Watts, and kWh on the 0.96" SSD1306 OLED without crashing or blocking.
- **Baseline Zeroing Subtraction**: When testing an appliance, the idle self-consumption of the monitoring rig is mathematically subtracted to yield true net appliance wattage:
  $$P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$$
- **Cryptographic Ingestion & 24-Hour Leasing**: Verified HTTP POST payloads are sent to Supabase PostgreSQL RPC `public.ingest_device_telemetry`, authenticated via hardware device API keys (`x-device-key`), and bound to an active 24-hour renewable pairing lease.

### 3.2 Computation of Cumulative Consumption & Costs
- **Cumulative Active Energy Accumulation**: Energy is tracked continuously in non-volatile PZEM EEPROM and mirrored into cloud database tables (`telemetry_readings`).
- **Standardized Energy Projection**: Monthly kilowatt-hour consumption is calculated assuming a 30-day standardized calendar month:
  $$E_{\text{monthly}} = \frac{P_{\text{corrected}} \times t_{\text{daily}} \times 30}{1000} \quad [\text{kWh}]$$
- **Estimated Financial Cost Computation**: Projected billing costs are derived from calibrated wattage and user-configured tariff rates:
  $$\text{Cost}_{\text{monthly}} = E_{\text{monthly}} \times \text{Tariff Rate} \quad [\text{₱}]$$
- **Combination Synergy Analysis**: Disaggregates concurrent multi-appliance loads by analyzing combined active signatures against individual saved profiles.

### 3.3 Evaluation of Alert Thresholds
- **NILM Active Load Matching**: Evaluates real-time active power against the user's saved appliance catalog within a tight $\pm 15\%$ tolerance band:
  $$|P_{\text{current}} - P_{\text{calibrated}}| \le 0.15 \times P_{\text{calibrated}}$$
- **Multi-Tier Budget Monitoring**: Continuously compares projected or logged monthly household spending against the configured ceiling:
  - **Normal / Healthy**: Consumption $<80\%$ of budget ceiling.
  - **Warning**: Consumption between $80\%$ and $100\%$ of budget ceiling.
  - **Critical Alert**: Consumption exceeds $100\%$ of budget ceiling.

### 3.4 Theoretical Grounding (Supported by)
- **Real-Time Monitoring Systems**: Governs sub-second data streaming pipelines and live state synchronization.
- **Automation Theory**: Informs deterministic boundary triggers and proactive alerting without manual human polling.
- **Technology Acceptance Model (TAM)**: Maximizes perceived usefulness and ease of use by transforming raw electrical metrics into intuitive financial feedback.

---

## 4. Stage 3: OUTPUT

The Output stage articulates the user-facing visualizations, physical displays, synchronized cloud records, and actionable reports produced by the system:

### 4.1 Real-Time Usage Analytics
- **Persistent Standby Arc Gauges**: Three distinct SVG arc gauges (Active Power in Watts, Apparent Power in Volt-Amperes, and Reactive Power in VAR) that remain continuously rendered in standby/idle states.
- **Telemetry Freshness Watchdog**: Pulsing green heartbeat indicator confirming incoming readings within 25 seconds, accompanied by an interactive diagnostic popover.
- **Live Sparkline Trendlines**: Real-time canvas sparkline graph displaying immediate variations in electrical demand.
- **Local Physical Display**: 0.96" SSD1306 I2C OLED display rendering live metrics on-device even during internet outages.

### 4.2 Estimated Cost Reports
- **Interactive Projection Cards**: Clear visual breakdowns of daily, weekly, and monthly estimated costs in Philippine Pesos (₱).
- **Appliance Comparison Inventory**: Side-by-side inventory sorting appliances by measured wattage, projected energy, estimated cost, and calibration quality.
- **Executive Energy Summary (Print / PDF)**: Formatted, print-ready energy audit reports styled with CSS `@media print` for household budgeting and academic documentation.

### 4.3 Automated Threshold Alerts
- **Dynamic NILM Active Load Badges**: Visual status badges and icons identifying currently running appliances in real time.
- **Semantic 3-Tier Budget Alerts**: Color-coded progress banners (Emerald, Amber, Red Alert) highlighting monthly budget consumption.
- **Tactile Toast Notifications**: Accessible, auto-dismissing notifications confirming calibration saves, tariff updates, and pairing lease renewals.

### 4.4 Theoretical Grounding (Supported by)
- **Energy Consumption Awareness Theory**: Confirms that accessible, transparent appliance-level feedback empowers consumers to voluntarily modify wasteful usage habits.
- **Smart Energy Management Systems**: Governs modern architectures for decentralized energy monitoring and micro-level auditing.

---

## 5. Methodological Alignment Matrix

| IPO Stage | System Feature | Codebase Component | Verification Test |
|---|---|---|---|
| **INPUT** | Raw Current Signals | `smart_meter.ino` (`pzem.voltage()`, `pzem.current()`) | Serial Monitor True-RMS Output |
| **INPUT** | Idle Baseline | `BaselineModal.tsx` & `user_settings` | `tests/unit.test.js` (Baseline subtraction) |
| **INPUT** | Manual Utility Rates | `AnalysisView.tsx` & `user_settings` | `tests/e2e.test.mjs` Section 2.2 |
| **INPUT** | Alert Thresholds & Budget | `AnalysisView.tsx` & `user_settings` | `tests/e2e.test.mjs` Section 3.2 |
| **INPUT** | Dynamic 6-Digit Pairing PIN | `PairModal.tsx` & `devices` table | `tests/e2e.test.mjs` Section 1.4 & 1.5 |
| **PROCESS** | Signal Ingestion & Fast Boot | `smart_meter.ino` (8s timeout) & Supabase RPC | `tests/e2e.test.mjs` Section 5.1 |
| **PROCESS** | Baseline Correction ($P_{\text{corrected}}$) | `calculations.ts` | `tests/unit.test.js` & `tests/e2e.test.mjs` |
| **PROCESS** | 24-Hour Leasing & Keep-Alive | `useDeviceTelemetry.ts` & RPC | `tests/e2e.test.mjs` Section 5.3 & 5.5 |
| **PROCESS** | Cumulative kWh Accumulation | PZEM EEPROM + `calculations.ts` | `tests/e2e.test.mjs` Section 2.1 |
| **PROCESS** | NILM Load Matching ($\pm 15\%$) | `DashboardView.tsx` | `tests/e2e.test.mjs` Section 3.1 |
| **OUTPUT** | Persistent Standby Arc Gauges | `SvgArcGauge.tsx` & `DashboardView` | `tests/responsive.test.js` & E2E 5.5 |
| **OUTPUT** | Dual OLED & Web Display | SSD1306 Display + `page.tsx` | Firmware Validation Checklist & UI Test |
| **OUTPUT** | Multi-Device Cloud Sync | `public.user_devices` via Realtime | `tests/e2e.test.mjs` Section 5.4 |
| **OUTPUT** | Estimated Cost Cards & PDF | `AnalysisView.tsx` & `@media print` | `tests/features.test.js` Test 6 |
| **OUTPUT** | Semantic Budget Alerts & Badges | `DashboardView.tsx` & `Toast.tsx` | `tests/e2e.test.mjs` Section 3.2 |
