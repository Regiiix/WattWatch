# Institutional Capstone Manuscript Template & Specification Guide

**Institution:** Saint Joseph College | College of Computer Studies  
**Degree Program:** Bachelor of Science in Information Technology (BSIT)  
**Reference Document:** `docs/capstone/reference-approved-senior-manuscript.pdf`  
*Approved Senior Capstone Project: "Flood Alerting System: An IoT-Based Flood Early Warning System" (Passed, February 2026)*  
**Target Project:** **WattWatch: IoT Appliance Energy-Monitoring & Awareness System**  
**Document Path:** `docs/capstone/approved-manuscript-template-spec.md`  

---

## 1. Executive Summary & Purpose of this Guide

This document establishes the official institutional formatting, structural hierarchy, methodological frameworks, evaluation metrics, and appendix standards required for the **WattWatch** capstone manuscript. By strictly adhering to the approved template of Saint Joseph College (BSIT), this guide ensures that:
1. Current documents (Chapters 1–3 draft, acceptance tests, defense preparations) maintain exact alignment with departmental expectations.
2. Future chapters (Chapter 3 expansion, Results & Discussion, Recommendations, Definition of Terms) and Appendices A through I are drafted with consistent academic rigor, formatting, and mathematical conventions.
3. Oral defense panels receive standardized presentations, traceable metrics, and verifiable experimental evidence.

---

## 2. Complete Institutional Manuscript Architecture

The approved manuscript follows an exhaustive 3-chapter structure augmented with post-chapter evaluations and comprehensive technical appendices:

```
├── Preliminary Pages
│   ├── Title Page (i)
│   ├── Approval Sheet (ii)
│   ├── Table of Contents (iii-iv)
│   ├── List of Figures (v-vii)
│   ├── List of Tables (viii-ix)
│   ├── List of Notations (x)
│   └── Executive Summary (xi-xii)
├── Chapter I: Introduction (pp. 1–16)
│   ├── Introduction
│   ├── Purpose and Description
│   │   └── Key Capabilities of the System (Numbered list)
│   ├── Objectives of the Study
│   │   ├── Main / General Objective
│   │   └── Specific Objectives (Development + ISO 9126 Standards + Implementation Plan)
│   ├── Scope and Limitations
│   │   ├── Scope (Bulleted list)
│   │   └── Limitations (Bulleted list)
│   ├── Theoretical Framework (Multi-theory grounding)
│   └── Conceptual Framework (Figure 1.1: Input-Process-Output [IPO] Model)
├── Chapter II: Review of Related Literature (pp. 17–28)
│   ├── Technical Background
│   │   ├── Technicality of the Project
│   │   ├── Drawbacks of Existing Methods / Status Quo
│   │   ├── Details of Technology to be Used (Hardware & Software Components)
│   │   ├── How the Project Will Work (Stakeholder operational flows)
│   │   └── Benefits of the System
│   ├── Related Literatures (Thematic scholarly reviews)
│   └── Presentation of Systems and their Components (Comparative synthesis of 5+ prior works)
├── Chapter III: Design and Methodology (pp. 29–94)
│   ├── 3.1 Methodology: Incremental Development Model (Guru99 SDLC, Figure 3.1)
│   ├── 3.2 Results and Discussion of Development Increments
│   │   ├── Increment I: Basic Sensing & Display Prototype (Setup, Diagram, Results, Discussion)
│   │   ├── Increment II: Hardware-to-Cloud Integration Prototype (Setup, Diagram, Results, Discussion)
│   │   ├── Increment III: Automated Ingestion & Realtime Telemetry Prototype (Setup, Diagram, Results, Discussion)
│   │   └── Increment IV: Distributed 24h Lease, NILM & Synergy Prototype (Setup, Diagram, Results, Discussion)
│   ├── Requirement Analysis
│   │   ├── 1. The Current System Function (Structured: Who, What, Where, When, How)
│   │   └── 2. Why the Target Users Use the Current System
│   ├── Requirements Documentation
│   │   ├── In-Scope and Out-of-Scope Features
│   │   └── Storyboarding (Scenarios 1 to N with illustrated figures and narratives)
│   ├── Design of Software Systems, Products, or Process
│   │   ├── Entity Relationship Diagram (ERD) (Figure 3.12)
│   │   └── Data Flow Diagrams (DFDs)
│   │       ├── Context Diagram (Level 0 Overview, Figure 3.13)
│   │       ├── Level 0 Diagram (Processes 1 to N, Figure 3.14)
│   │       └── Level 1 Diagrams (Detailed process breakdowns 3.14.1 to 3.14.N)
│   ├── Description of the Prototype
│   │   ├── 3.5.1 Hardware Components (Sensors, MCU, Display, Enclosure, Relays/Wiring)
│   │   ├── 3.5.2 Hardware Setup (Wiring narrative, safety isolation, pinout mapping)
│   │   └── 3.5.3 Software Components (Firmware state machine, Supabase DB, Web Dashboard, Charts, Alerts)
│   └── Results and Discussion (System Performance & Quality)
│       ├── 3.6.1 System Functionality and Performance Results (Accuracy, Latency, Data Logging, Visualizations)
│       └── 3.6.2 Evaluation Based on ISO 9126 Software Quality Standards (6 core characteristics)
├── Concluding Sections
│   ├── Recommendations (pp. 95–96)
│   │   ├── Hardware Recommendations
│   │   └── Software Recommendations
│   └── Definition of Terms (pp. 97–99) (Alphabetical technical glossary)
├── Appendices (pp. 100–145)
│   ├── Appendix A – Survey Questions / Needs Assessment Instrument
│   ├── Appendix B – Hardware Wiring Tables
│   ├── Appendix C – Hardware Wiring Diagrams / Schematics
│   ├── Appendix D – Module Configuration Codes & AT Commands
│   ├── Appendix E – Embedded Firmware Source Code (ESP32 smart_meter.ino)
│   ├── Appendix F – Cloud Serverless & Ingestion RPC Scripts (Supabase SQL / RPCs)
│   ├── Appendix G – Web System Source Codes (Next.js components, calculators, services)
│   ├── Appendix H – System Functionality and Performance Data Tables (Raw trial data)
│   └── Appendix I – Implementation Plan (Deployment, installation, maintenance, user training)
└── References (pp. 146–148) (APA 7th Edition)
```

---

## 3. Section-by-Section Translation & Mapping for WattWatch

Below is the direct mapping of each institutional section from the approved reference manuscript to the **WattWatch** system implementation:

### 3.1 Preliminary Pages
* **Title Page**:
  `WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System`  
  *Degree:* Bachelor of Science in Information Technology (BSIT)  
  *Institution:* Saint Joseph College, College of Computer Studies, Maasin City, Southern Leyte  
* **Approval Sheet**: Recommended by Adviser, Approved by Oral Examination Committee (Chairman + Members).
* **List of Notations**:
  * $V_{\text{RMS}}$ – True Root-Mean-Square AC Voltage (Volts)
  * $I_{\text{RMS}}$ – True Root-Mean-Square AC Current (Amperes)
  * $P$ – Active Power (Watts)
  * $E$ – Cumulative Energy Consumption (Kilowatt-hours, kWh)
  * $P_{\text{baseline}}$ – ESP32 Monitoring Rig Idle Self-Consumption (Watts, 1.8W–2.5W)
  * $P_{\text{corrected}}$ – Net Appliance Power Draw after Baseline Subtraction ($P_{\text{raw}} - P_{\text{baseline}}$)
  * NILM – Non-Intrusive Load Monitoring
  * RLS – Row-Level Security in Cloud PostgreSQL
  * RPC – Remote Procedure Call (`public.ingest_device_telemetry`, `public.pair_device`)
  * PIN – Ephemeral 6-Digit Dynamic Hardware Pairing Code
* **Executive Summary**: Synthesizes the Philippine retail electricity challenge, appliance bill opacity, the ESP32 + PZEM edge monitor, Supabase PostgreSQL backend, Next.js web dashboard, ISO 9126 testing results, and community awareness impacts.

---

### 3.2 Chapter I: Introduction
1. **Introduction**:
   - Macro-context: Retail electricity in the Philippines (₱11.00–₱15.00+ / kWh).
   - Problem: Utility bills report a single lump-sum monthly kWh without disaggregating which appliance contributed to the surge.
2. **Purpose and Description**:
   - System definition: Single-circuit research-grade IoT appliance monitor.
   - **Key Capabilities of WattWatch (Numbered)**:
     1. *True-RMS Electrical Sensing*: PZEM-004T v3.0 sampling V, I, W, kWh, Frequency, and Power Factor.
     2. *Autonomous Local Edge Operation*: 8-second fast boot, non-blocking Wi-Fi reconnection, and local SSD1306 OLED telemetry display during internet outages.
     3. *Hardware Baseline Subtraction*: Automated zeroing of the ESP32 rig's own 1.8W–2.5W idle consumption.
     4. *Secure Cloud Ingestion & 24-Hour Leasing*: SHA-256 authenticated RPC ingestion with client-side 15-minute keep-alive heartbeat.
     5. *NILM Active Load Matching*: Real-time appliance signature detection within $\pm 15\%$ tolerance band.
     6. *Interactive Budget Tracking & Alerts*: Multi-tier monthly budget progress (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$).
     7. *Executive Reporting & Export*: Transparent cost projection cards, appliance comparison trays, CSV export, and print/PDF summaries.
3. **Objectives of the Study**:
   - *General Objective*: To design, develop, and evaluate WattWatch, an IoT-based appliance energy-monitoring and awareness system.
   - *Specific Objectives*:
     1. Design and develop the hardware, firmware, cloud database, and web dashboard to perform electrical sensing, baseline zeroing, secure RPC ingestion, NILM matching, and budget evaluation.
     2. Evaluate the system's compliance against **ISO 9126 software quality standards** (Functionality, Reliability, Usability, Efficiency, Maintainability, Portability).
     3. Prepare an **Implementation Plan** detailing safe residential installation, calibration procedures, user training, and maintenance.
4. **Scope and Limitations**:
   - *Scope*: One monitored extension-wire circuit at a time; single 220V/60Hz AC branch; calibration wizard; Next.js 15 web dashboard; Supabase cloud backend; reference-meter comparative validation.
   - *Limitations*: Not a whole-house revenue meter; does not replace utility bills; user-entered tariff rates and operating hours; duty cycles of compressor loads require extended sampling; requires proper high-voltage enclosure and safety isolation.
5. **Theoretical Framework**:
   - *Internet of Things (IoT) Paradigm*
   - *Electric Power & True-RMS Measurement Theory*
   - *Information Systems Theory & Decision Support Systems (DSS)*
   - *Control Systems Theory (Closed-loop calibration and lease heartbeat)*
   - *Technology Acceptance Model (TAM)*
6. **Conceptual Framework**:
   - Figure 1.1 Input-Process-Output (IPO) Chart with downward arrows and *"Supported by: ..."* foundational theories (vector graphic: `docs/capstone/conceptual-framework.svg`).

---

### 3.3 Chapter II: Review of Related Literature
1. **Technical Background**:
   - *Technicality of the Project*: Hardware-edge-cloud pipeline (PZEM UART $\to$ ESP32 $\to$ Supabase RPC $\to$ Realtime WebSockets $\to$ Next.js).
   - *Drawbacks of Current Methods*: Black-box utility bills, expensive commercial smart plugs with proprietary locked clouds, lack of idle baseline compensation, absence of educational transparency.
   - *Details of Technology to be Used*: ESP32, PZEM-004T v3.0, SSD1306 OLED, Next.js 15 App Router, TypeScript, Tailwind CSS, Supabase PostgreSQL, Chart.js / SVG arc gauges.
   - *How the Project Will Work*: Step-by-step homeowner workflow (Pairing $\to$ Baseline Zeroing $\to$ Appliance Testing $\to$ Live Monitoring $\to$ Budget Auditing).
   - *Benefits of the System*: Proactive habit modification, prevention of bill shocks, transparent appliance comparisons.
2. **Related Literatures**:
   - Smart Energy Monitoring Systems
   - Non-Intrusive Load Monitoring (NILM) and Disaggregation
   - Edge Computing and IoT Fault Tolerance
   - Energy Awareness and Behavioral Feedback Theories
3. **Presentation of Systems and their Components**:
   - Synthesis table comparing 5+ prior studies/patents (e.g., Arduino-based power meters, commercial smart plugs, ZigBee energy monitors, ultrasonic/LoRa sensor nodes) evaluated across: Sensor Type, Processing Unit, Connectivity, Baseline Correction, User Interface, and Limitations.

---

### 3.4 Chapter III: Design and Methodology
1. **3.1 Methodology: Incremental Development Model**:
   - Justification: Evolving hardware procurement, progressive software complexity, safety validation in stages.
   - Flow: Analysis $\to$ Design $\to$ Code $\to$ Test $\to$ Functional Increment.
2. **3.2 Results and Discussion of Increments**:
   - **Increment I: Basic Electrical Sensing & Local OLED Display Prototype**:
     - *Setup:* ESP32 breadboard, PZEM-004T v3.0, SSD1306 OLED via I2C, resistive light bulb load.
     - *Results:* Verified UART Modbus polling, live V/I/W/kWh rendering on OLED.
     - *Discussion:* Established basic true-RMS sensing and physical display before networking.
   - **Increment II: Wi-Fi Provisioning & Autonomous Local Fallback Prototype**:
     - *Setup:* WiFiManager captive portal, 8-second fast boot, simulated router blackout.
     - *Results:* Successfully fell back to autonomous local mode on OLED when Wi-Fi lagged.
     - *Discussion:* Ensured uninterrupted continuous edge measurement during power grid outages.
   - **Increment III: Cloud Ingestion, RLS & 24-Hour Leasing Prototype**:
     - *Setup:* Supabase PostgreSQL integration, `public.ingest_device_telemetry`, SHA-256 API key hashing, `public.pair_device` with 6-digit PIN.
     - *Results:* Sub-second database updates, successful 24-hour lease acquisition and 15-minute keep-alive refresh.
     - *Discussion:* Solved multi-user security and long-duration testing stability.
   - **Increment IV: Full-Stack Web Dashboard, NILM Matching & Energy Analytics Prototype**:
     - *Setup:* Next.js 15 App Router, persistent standby arc gauges, baseline subtraction modal, NILM $\pm 15\%$ active load recognition, monthly budget tracker.
     - *Results:* Complete end-to-end telemetry pipeline, interactive appliance comparisons, executive print/PDF reporting.
     - *Discussion:* Delivered complete human-centered decision support system.
3. **Requirement Analysis**:
   - *The Current System Function (Status Quo)*:
     - **Who:** Residential consumers / household bill-payers.
     - **What:** Receiving aggregate monthly paper/electronic utility bills without appliance breakdowns.
     - **Where:** Residential homes across urban and rural service areas.
     - **When:** Once a month after meter reader inspection (delayed feedback loop).
     - **How:** Visually reviewing the total kWh and due amount; manual guessing of appliance consumption.
   - *Why Users Use the Current System:* Lack of affordable, accessible disaggregated metering; familiarity with conventional utility billing.
4. **Requirements Documentation**:
   - *In-Scope and Out-of-Scope Features*: Clear tabular boundary definition.
   - *Storyboarding (Scenarios 1 to 6)*:
     - Scenario 1: Initial Hardware Power-On & Ephemeral PIN Generation.
     - Scenario 2: Autonomous Local Measurement during Wi-Fi Router Outage.
     - Scenario 3: Preflight Zero-Load Baseline Calibration.
     - Scenario 4: Live Appliance Testing & Net Profile Persistence.
     - Scenario 5: NILM Active Load Detection & Multi-Tier Budget Tracking.
     - Scenario 6: Executive Energy Reporting & PDF Export.
5. **Design of Software Systems, Products, or Process**:
   - *Entity Relationship Diagram (ERD)*: 7 core tables (`devices`, `device_owners`, `user_devices`, `user_settings`, `user_calibrations`, `user_history`, `user_sessions`).
   - *Data Flow Diagrams (DFDs)*:
     - Figure 3.13: Context Diagram (External Entities: Appliance, AC Mains, ESP32 Rig, Wi-Fi, Supabase, Web Client, Reference Meter).
     - Figure 3.14: Level 0 Diagram (Processes: 1.0 Sample Signals, 2.0 Ingest Telemetry, 3.0 Manage Ownership/Lease, 4.0 Calibrate & Subtract Baseline, 5.0 Match NILM Signature, 6.0 Evaluate Budget & Render Dashboard).
     - Figures 3.14.1 to 3.14.6: Level 1 DFDs for each process.
6. **Description of the Prototype**:
   - *3.5.1 Hardware Components*: ESP32 NodeMCU, PZEM-004T v3.0 CT sensor, SSD1306 0.96" I2C OLED, 5V/2A isolated power supply, 3D-printed enclosure, terminal blocks.
   - *3.5.2 Hardware Setup*: Pin assignments (GPIO 16 RX2, GPIO 17 TX2, GPIO 21 SDA, GPIO 22 SCL), high-voltage AC mains isolation, enclosure ventilation.
   - *3.5.3 Software Components*: ESP32 C++ firmware architecture, Supabase PostgreSQL schema with RLS, Next.js React 19 web application, calculation engine (`calculations.ts`), Realtime WebSocket hook (`useDeviceTelemetry.ts`).
7. **Results and Discussion (Experimental Validation & Quality)**:
   - *3.6.1 System Functionality & Performance Results*:
     - **Sensor Accuracy & Baseline Zeroing Trials**: 10 trials per appliance category (resistive, inductive, thermostatic) comparing raw vs baseline-corrected wattage.
     - **Telemetry Latency & Response Times**: Directional/network distance trials calculating Mean ($\bar{x}$), Standard Deviation ($\sigma$), and Coefficient of Variation ($CV\%$).
     - **Data Logging Integrity**: Verification of timestamp synchronization, monotonic kWh accumulation, and zero duplicate entries.
     - **Data Visualization Correctness**: Validation of real-time arc gauge refresh, sparkline plotting, and print/PDF formatting.
   - *3.6.2 Evaluation Based on ISO 9126 Software Quality Standards*:
     - **Functionality**: Meets all 16 functional requirements.
     - **Reliability**: Fault-tolerant edge operation, 24h renewable lease, zero crashes during 24-hour soaking tests.
     - **Usability**: Mobile-first responsive UI, plain-language metrics, WCAG AA color contrast.
     - **Efficiency**: Sub-100ms calculation speeds, sub-second telemetry WebSocket propagation, lightweight memory footprint.
     - **Maintainability**: Modular Next.js feature slices, typed TypeScript models, clean C++ firmware functions.
     - **Portability**: Cloud-hosted web application accessible on any modern browser (Chrome, Edge, Safari) across iOS, Android, macOS, and Windows.

---

### 3.5 Recommendations & Definition of Terms
* **Hardware Recommendations**:
  - Incorporating a high-precision CT clamp with multi-range gain for micro-load sensing ($<5\text{W}$).
  - Adding an onboard hardware buzzer/relay for physical audible threshold alerts.
  - Upgrading to a din-rail mounted industrial enclosure for permanent breaker-panel deployment.
* **Software Recommendations**:
  - Developing push notifications via Progressive Web App (PWA) service workers.
  - Adding AI/ML-driven transient waveform analysis for complex multi-state appliance NILM.
  - Integrating utility API connectors for dynamic time-of-use (TOU) tariff updates.
* **Definition of Terms**:
  - Comprehensive alphabetical glossary defining: *Active Power*, *Apparent Power*, *Autonomous Local Mode*, *Calibration*, *Coefficient of Variation*, *Current Transformer (CT)*, *ESP32 Baseline*, *Incremental Model*, *ISO 9126*, *NILM*, *Non-Volatile EEPROM*, *Power Factor*, *PZEM-004T*, *Reactive Power*, *Row-Level Security (RLS)*, *True-RMS*.

---

### 3.6 Appendices Specification (Appendices A to I)

| Appendix | Title | Description & Artifact Content |
|---|---|---|
| **Appendix A** | Survey Questions / Needs Assessment Instrument | Household appliance energy usage & utility bill comprehension questionnaire. |
| **Appendix B** | Hardware Wiring Tables | Precise pinout connection tables (ESP32 $\to$ PZEM-004T, ESP32 $\to$ OLED, AC Mains $\to$ CT). |
| **Appendix C** | Hardware Wiring Diagrams & Schematics | High-resolution schematic and breadboard wiring diagram. |
| **Appendix D** | Module Configuration & Security Scripts | SHA-256 API key hashing script, Supabase environment setup. |
| **Appendix E** | Embedded Firmware Source Code | Complete C++ source code of `smart_meter.ino` with autonomous mode and fast boot. |
| **Appendix F** | Serverless Ingestion & RPC Scripts | Complete SQL definitions for `ingest_device_telemetry` and `pair_device`. |
| **Appendix G** | Web System Source Codes | Core Next.js code listings (`calculations.ts`, `useDeviceTelemetry.ts`, `SvgArcGauge.tsx`, `AnalysisView.tsx`). |
| **Appendix H** | System Functionality and Performance Data Tables | Complete raw experimental trial logs: Table H1 (Accuracy), Table H2 (Latency & CV%), Table H3 (Logging Integrity), Table H4 (NILM & Visualization). |
| **Appendix I** | Implementation Plan | Complete deployment guide: safety inspection, hardware assembly, pairing setup, calibration SOP, user orientation, and maintenance schedule. |

---

## 4. Mathematical & Statistical Conventions

To maintain strict parity with the approved capstone standard, all performance evaluations in Chapter 3 and Appendix H must report the following statistics:

1. **Arithmetic Mean ($\bar{x}$)**:
   $$\bar{x} = \frac{\sum_{i=1}^n x_i}{n}$$
2. **Sample Standard Deviation ($s$ or $\sigma$)**:
   $$\sigma = \sqrt{\frac{\sum_{i=1}^n (x_i - \bar{x})^2}{n - 1}}$$
3. **Coefficient of Variation ($CV\%$)**:
   $$CV = \left( \frac{\sigma}{\bar{x}} \right) \times 100\%$$

### Interpretation Thresholds (Approved Standard)
* **$CV < 10\%$**: Very low variation (Highly stable and consistent performance).
* **$10\% \le CV \le 20\%$**: Moderate variation (Acceptable field performance).
* **$CV > 20\%$**: High variation / unstable performance (Requires engineering explanation or mitigation).

---

## 5. Next Steps & Implementation Roadmap

Whenever revising documents or generating future chapters for WattWatch:
1. Reference [`docs/capstone/reference-approved-senior-manuscript.pdf`](reference-approved-senior-manuscript.pdf) for exact tone, formatting, and layout.
2. Maintain the section numbering and sub-headings specified in Section 3 of this document.
3. Keep all empirical testing data aligned with [`docs/capstone/acceptance-test-report.md`](acceptance-test-report.md) and automated test outputs (`npm run test:all`).
4. Ensure all figures (ERD, DFD Context/Level 0/Level 1, Storyboard Scenarios) are documented with accompanying vector/Mermaid models.
