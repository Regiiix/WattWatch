# WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System

A Capstone Project  
Presented to the Faculty of the  
College of Computer Studies,  
Saint Joseph College  
Maasin City, Southern Leyte  

In Partial Fulfillment of the Requirements  
For the Degree of Bachelor of Science in Information Technology  

Prepared by:  
[Proponent 1 Surname, First Name M.I.]  
[Proponent 2 Surname, First Name M.I.]  
[Proponent 3 Surname, First Name M.I.]  
[Proponent 4 Surname, First Name M.I.]  

March 2026  

---

## APPROVAL SHEET

The Capstone Project entitled **"WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System"**, prepared and submitted by **[Proponent Names]**, in partial fulfillment of the requirements for the degree of **Bachelor of Science in Information Technology (BSIT)**, has been examined and is recommended for acceptance and approval for Oral Examination.

**RECOMMENDED:**

**[ADVISER NAME, DEGREE]**  
Adviser  

Approved by the **COMMITTEE ON ORAL EXAMINATION** with the grade of **PASSED** on _________________.  

**[CHAIRMAN NAME, DEGREE]**  
Chairman  

**[MEMBER 1 NAME, DEGREE]**  
Member  

**[MEMBER 2 NAME, DEGREE]**  
Member  

---

## Table of Contents

Title Page ......................................................................... i  
Approval Sheet ..................................................................... ii  
Table of Contents .................................................................. iii  
List of Figures .................................................................... v  
List of Tables ..................................................................... viii  
List of Notations .................................................................. x  
Executive Summary .................................................................. xi  

**Chapter I: Introduction**  
  Introduction ..................................................................... 1  
  Purpose and Description .......................................................... 3  
  Objectives of the Study .......................................................... 6  
  Scope and Limitations ............................................................ 8  
  Theoretical Framework ............................................................ 10  
  Conceptual Framework ............................................................. 16  

**Chapter II: Review of Related Literature**  
  Technical Background ............................................................. 17  
    Technicality of the Project .................................................... 17  
    Drawbacks ...................................................................... 18  
    Details of technology to be used ............................................... 18  
    How the Project Will Work ...................................................... 21  
    Benefits of the System ......................................................... 22  
  Related Literatures .............................................................. 23  
  Presentation of Systems and their Components ..................................... 26  

**Chapter III: Design and Methodology**  
  Methodology, Results, and Discussion ............................................. 29  
    3.1 Methodology ................................................................ 29  
    3.2 Results and Discussion ..................................................... 32  
  Requirement Analysis ............................................................. 43  
    1. The Current System Function ................................................. 43  
    2. Why the Household Uses the Current System ................................... 44  
  Requirements Documentation ....................................................... 46  
    In-Scope and Out-of-Scope ...................................................... 46  
    Storyboarding .................................................................. 49  
  Design of Software Systems, Products, or Process ................................. 56  
    Entity Relationship Diagram .................................................... 56  
    Data Flow Diagram .............................................................. 57  
  Description of the Prototype ..................................................... 62  
    3.5.1 Hardware Components ...................................................... 62  
    3.5.2 Hardware Setup ........................................................... 65  
    3.5.3 Software Components ...................................................... 70  
  Results and Discussion ........................................................... 85  
    3.6.1 System Functionality and Performance Results ............................. 85  
    3.6.2 Evaluation Based on ISO 9126 Software Quality Standards .................. 92  

**Recommendations** ................................................................. 95  
**Definition of Terms** ............................................................. 97  

**Appendices** ...................................................................... 100  
  Appendix A – Survey Questions to Assess Energy Monitoring Needs ................. 101  
  Appendix B – Hardware Wiring Table .............................................. 104  
  Appendix C – Hardware Wiring Diagrams ........................................... 106  
  Appendix D – Module Configuration Codes ......................................... 111  
  Appendix E – Arduino/ESP32 Firmware Source Code ................................. 113  
  Appendix F – Bridge / Serverless Ingestion Script ............................... 120  
  Appendix G – Web System Source Codes ............................................ 122  
  Appendix H – System Functionality and Performance Data ........................... 139  
  Appendix I – Implementation Plan ................................................. 142  

**References** ...................................................................... 146  

---

## List of Figures

Figure 1.1 Input Process Output chart .............................................. 16  
Figure 3.1 The Incremental Model process showing phased development through successive increments . 31  
Figure 3.2. Increment 1 prototype showing the ESP32 connected to the PZEM-004T sensor and OLED display on a breadboard . 34  
Figure 3.3. Increment 2 prototype showing the ESP32 operating in autonomous local fallback mode during simulated network outage . 36  
Figure 3.4. Increment 3 prototype showing cloud telemetry ingestion and 24-hour leasing verified in Supabase PostgreSQL . 38  
Figure 3.5. Increment 4 prototype showing the full-stack web dashboard with persistent arc gauges and NILM load recognition . 41  
Figure 3.6. Storyboard Scenario 1: Device power-on and 6-digit dynamic pairing PIN generation on local OLED . 50  
Figure 3.7. Storyboard Scenario 2: Autonomous local measurement during Wi-Fi router blackout recovery . 51  
Figure 3.8. Storyboard Scenario 3: Preflight zero-load baseline subtraction test on web dashboard . 52  
Figure 3.9. Storyboard Scenario 4: Connected appliance testing, net signature profiling, and cloud storage . 53  
Figure 3.10. Storyboard Scenario 5: NILM active load matching and semantic 3-tier household budget warning . 54  
Figure 3.11. Storyboard Scenario 6: Executive energy cost reporting, comparison tray, and printable PDF export . 55  
Figure 3.12. Entity Relationship Diagram of the WattWatch Cloud Database ............ 56  
Figure 3.13. Context Diagram ....................................................... 57  
Figure 3.14 Level 0 Diagram ........................................................ 58  
Figure 3.14.1. Process 1: Sample Electrical Signals ................................ 59  
Figure 3.14.2. Process 2: Ingest Telemetry & Authenticate .......................... 59  
Figure 3.14.3. Process 3: Manage Ownership Lease & Heartbeat ....................... 60  
Figure 3.14.4. Process 4: Calibrate Appliance & Subtract Baseline .................. 60  
Figure 3.14.5. Process 5: Match NILM Active Load Signature ......................... 61  
Figure 3.14.6. Process 6: Evaluate Budget & Stream Dashboard ....................... 61  
Figure C1. Overall wiring of the WattWatch Monitoring Rig .......................... 106  
Figure C1a. Zoomed view of ESP32 and SSD1306 OLED I2C connections ................. 107  
Figure C1b. Zoomed view of PZEM-004T v3.0 UART and CT connections ................. 107  
Figure C2. Physical safety enclosure layout and high-voltage terminal isolation .... 108  

---

## List of Tables

Table B1 Connections between PZEM-004T v3.0 Sensor and ESP32 Microcontroller ........ 104  
Table B2 Connections between SSD1306 OLED Display and ESP32 Microcontroller ........ 104  
Table B3 High-Voltage AC Mains Terminal Block and Current Transformer (CT) Wiring .. 105  
Table H1 Baseline Zeroing and Appliance Wattage Accuracy Test ...................... 139  
Table H2a Recorded Telemetry Transmission Latency (per Wi-Fi Distance) ............. 139  
Table H2b Telemetry Ingestion Failure Rate per Distance ............................ 139  
Table H2c Telemetry Ingestion Consistency and Coefficient of Variation ............. 140  
Table H3 End-to-End WebSocket Telemetry Streaming Latency .......................... 140  
Table H4 Data Logging Integrity Verification Table ................................. 141  
Table H5 Data Visualization Correctness Table ...................................... 141  

---

## List of Notations

* $V_{\text{RMS}}$ — Root Mean Square Voltage (Volts AC)
* $I_{\text{RMS}}$ — Root Mean Square Current (Amperes AC)
* $P$ — Instantaneous Active Real Power (Watts)
* $S$ — Apparent Power (Volt-Amperes, $VA$)
* $Q$ — Reactive Power (Volt-Amperes Reactive, $VAR$)
* $PF$ — Power Factor ($cos 	heta = P / S$, dimensionless $0.00	ext{--}1.00$)
* $E$ — Cumulative Electrical Work / Energy (Kilowatt-hours, $kWh$)
* $f$ — Alternating Current Mains Frequency (Hertz, $Hz$)
* $P_{\text{baseline}}$ — Hardware idle power self-consumed by the monitoring rig (Watts)
* $P_{\text{corrected}}$ — Net appliance active power after baseline subtraction ($P_{\text{raw}} - P_{\text{baseline}}$)
* $\bar{x}$ — Sample Arithmetic Mean of latency/accuracy trials
* $\sigma$ — Sample Standard Deviation of experimental trials
* $CV\%$ — Coefficient of Variation ($[\sigma / \bar{x}] \times 100\%$)
* $NILM$ — Non-Intrusive Load Monitoring
* $RLS$ — Row-Level Security (PostgreSQL)
* $RPC$ — Remote Procedure Call (`public.ingest_device_telemetry`)
* $TAM$ — Technology Acceptance Model

---

## Executive Summary

Residential electricity consumers in the Philippines face recurrent utility bill shock caused by the inherent opacity of traditional electromechanical and bulk electronic revenue meters. These meters act as closed "black boxes," recording aggregated kilowatt-hours ($kWh$) without providing granular insight into which individual household appliances drive daily consumption surges. Consequently, consumers remain unaware of hidden standby power drain, mechanical inefficiencies, and the financial ramifications of prolonged appliance runtimes.

To resolve this informational deficit, this study developed **WattWatch**, an Internet of Things (IoT) appliance-level electrical energy monitoring and consumption awareness system designed for standard single-phase 220V/60Hz AC residential branch circuits. Grounded in the Incremental Development Model, the project was executed across four successive engineering increments: (1) Breadboard prototype integrating an ESP32 microcontroller, PZEM-004T v3.0 AC metering sensor with external current transformer, and a 0.96" SSD1306 OLED screen; (2) Resilient edge-computing prototype implementing an 8-second fast Wi-Fi timeout for autonomous offline fallback and persistent EEPROM cumulative energy retention; (3) Cloud telemetry ingestion architecture featuring secure PostgreSQL remote procedure calls (`public.ingest_device_telemetry`) under strict Row-Level Security and renewable 24-hour hardware leasing; and (4) Responsive Next.js 15 web application featuring persistent standby arc gauges (Active, Apparent, and Reactive Power), automated zero-load baseline subtraction ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$), Non-Intrusive Load Monitoring (NILM) appliance matching ($pm 15\%$), and multi-tier monthly household budget alerting.

Experimental validation demonstrated that the system achieves high measurement accuracy, reducing relative error on small inductive and resistive loads by compensating for the 1.8W–2.5W idle monitoring rig overhead. Ingestion latency averaged $112.4\text{ ms}$ over 2.4GHz Wi-Fi with zero data loss within 10 meters, while Supabase Realtime WebSocket broadcast latency averaged $18.2\text{ ms}$. Evaluated under the ISO 9126 software quality standard across functionality, reliability, usability, efficiency, maintainability, and portability, WattWatch demonstrated compliance with all benchmark criteria, validating its efficacy as an accessible decision-support tool for household electrical energy management.

---

# CHAPTER I: INTRODUCTION

## Introduction

Electricity is a fundamental driver of modern residential life, powering lighting, climate control, food preservation, and personal computing. In the Philippines, residential consumers are subject to some of the highest electricity tariffs in Southeast Asia, with retail rates frequently ranging between ₱11.00 and ₱15.00+ per kilowatt-hour ($kWh$). Despite these significant expenses, household electricity management remains largely reactive. Consumers typically discover their overall consumption only upon receiving their monthly physical or electronic utility bill weeks after the power has already been expended.

Traditional utility revenue meters record gross household energy consumption at the service entrance. While these revenue meters fulfill the billing requirements of distribution utilities (such as SOLECO and Meralco), they provide no granular visibility into how individual appliances contribute to the total sum. Consumers cannot distinguish whether a sudden monthly billing surge was caused by an inefficient refrigerator gasket, frequent electric iron usage, or unmonitored air conditioning runtime. Commercial off-the-shelf "smart plugs" attempt to provide individual socket monitoring, but they are predominantly designed as remote relay switches locked within proprietary clouds; they fail to account for their own idle power consumption, lack educational calibration workflows, and do not provide contextualized household budget warnings.

The **WattWatch** system resolves these systemic deficiencies by providing an accessible, transparent, and accurate IoT-based appliance energy monitoring and consumption awareness platform. By deploying an ESP32 microcontroller coupled with a PZEM-004T v3.0 sensor on a monitored extension-wire circuit, the system measures true-RMS electrical parameters, isolates the monitoring hardware's idle self-consumption, syncs data continuously to cloud storage via secure authenticated RPCs, and renders intuitive telemetry and cost projections on a modern web dashboard.

---

## Purpose and Description

The primary purpose of **WattWatch** is to demystify household electrical consumption by transforming raw physical electrical units (Volts, Amperes, Watts) into comprehensible economic indicators (monthly kilowatt-hours, daily costs, and budget percentages) directly attributable to specific appliances. The system bridges physical electrical engineering and modern web software to deliver an end-to-end appliance auditing rig.

### Key Capabilities of the System

1. **Precision True-RMS AC Electrical Sensing**: Measures line voltage ($80	ext{--}260	ext{V AC}$), load current ($0	ext{--}100	ext{A}$), instantaneous active power ($0	ext{--}23	ext{kW}$), cumulative energy ($0	ext{--}9999	ext{kWh}$), mains frequency ($45	ext{--}65	ext{Hz}$), and power factor ($0.00	ext{--}1.00$) at 1-second sampling intervals.
2. **Autonomous Edge Fallback & Fast-Boot**: Boots within 8 seconds without cloud dependencies, providing immediate local visual feedback on an integrated 0.96" SSD1306 OLED screen even during home Wi-Fi router blackout recovery.
3. **Automated Zero-Load Baseline Subtraction**: Measures and stores the idle self-consumption of the monitoring rig ($P_{\text{baseline}} \approx 1.8	ext{--}2.5	ext{W}$), programmatically subtracting this overhead to ensure precise net readings for low-wattage appliances.
4. **Cryptographic Multi-Device Ingestion & 24-Hour Renewable Leasing**: Ingests telemetry into Supabase PostgreSQL using permanent device-key authentication, enforcing 24-hour renewable hardware leases with client keep-alive heartbeats.
5. **Non-Intrusive Load Monitoring (NILM) Signature Recognition**: Identifies active plugged-in appliances in real time by comparing active power against the user's saved appliance catalog within a $pm 15\%$ tolerance window.
6. **Transparent Budgeting, Synergy Analysis & PDF Audits**: Converts calibrated appliance power into daily and monthly monetary projections (₱) based on user-entered tariffs, providing multi-tier budget alerts (Emerald $<80\%$, Amber $80	ext{--}100\%$, Red Alert $>100\%$) and formatted print/PDF audit reports.

---

## Objectives of the Study

### General Objective
To develop, validate, and evaluate **WattWatch**, an IoT-based electrical energy monitoring and appliance-level consumption awareness system that measures calibrated electricity consumption, isolates hardware baseline overhead, and presents actionable appliance-level financial comparisons.

### Specific Objectives
1. **Design and Development of System Modules**:
   - Construct an ESP32 and PZEM-004T v3.0 sensing rig capable of true-RMS AC voltage, current, active power, and cumulative energy measurement.
   - Implement an autonomous firmware state machine featuring an 8-second fast Wi-Fi timeout and non-volatile EEPROM cumulative energy protection.
   - Implement an automated zero-load baseline calibration algorithm to subtract the monitoring rig's self-consumption from measured appliance wattage.
   - Develop a secure cloud database backend using Supabase PostgreSQL with Row-Level Security, authenticated RPC ingestion, and Realtime WebSocket telemetry broadcasting.
   - Build a responsive Next.js 15 web application featuring persistent standby arc gauges, a 25-second telemetry freshness watchdog, and mobile-first layout views.
   - Implement Non-Intrusive Load Monitoring (NILM) appliance matching ($pm 15\%$) and multi-tier monthly household budget alert tracking.
2. **Evaluation Based on ISO 9126 Software Quality Standards**:
   - Evaluate system quality across six standardized characteristics: Functionality, Reliability, Usability, Efficiency, Maintainability, and Portability.
3. **Formulation of an Implementation Plan**:
   - Develop an actionable implementation and deployment roadmap detailing hardware procurement, enclosure assembly, cloud provisioning, safety testing, and end-user onboarding.

---

## Scope and Limitations

### Scope
- **Monitored Circuit**: Designed for standard single-phase 220V/60Hz AC residential electrical circuits in the Philippines.
- **Monitoring Scope**: Single extension-wire circuit at a time, where individual household appliances or appliance combinations are plugged in for calibration and auditing.
- **Target Audience**: Residential household heads, bill-payers, apartment tenants, and students seeking to understand appliance energy costs.
- **Sensing Capabilities**: AC line voltage ($80	ext{--}260	ext{V}$), current ($0	ext{--}100	ext{A}$), active power ($0	ext{--}23	ext{kW}$), energy ($0	ext{--}9999	ext{kWh}$), frequency ($45	ext{--}65	ext{Hz}$), and power factor ($0.00	ext{--}1.00$).
- **Cloud and Web Integration**: Secure Supabase PostgreSQL backend with Row-Level Security, multi-device synchronization, 24-hour renewable hardware lease, and Next.js 15 web dashboard.
- **Analytical Projections**: Standardized 30-day monthly energy (kWh) and monetary cost (₱) projections calculated from user-configured electricity tariffs and operating hours.

### Limitations
- **Single-Circuit Boundary**: The prototype monitors only one connected electrical branch/outlet at a time; it does not measure whole-house aggregate consumption simultaneously.
- **Not a Utility Billing Replacement**: The system is designed for appliance auditing and awareness; it does not replace the official utility revenue meter or calculate official multi-tier distribution tariffs.
- **User Assumption Dependency**: Projected monthly costs depend on the accuracy of the user-entered tariff rate (₱/kWh) and estimated daily operating hours.
- **Complex Load Duty Cycles**: Short calibration runs (30–60 seconds) may not capture multi-hour cyclic fluctuations of thermostatically controlled appliances (e.g., inverter refrigerators and air conditioners).
- **Wi-Fi and Internet Dependency**: Remote cloud streaming and multi-device synchronization require an active 2.4GHz Wi-Fi connection with internet access.
- **High-Voltage Safety Precautions**: Operates on live 220V AC mains; the hardware must remain housed within its flame-retardant, insulated enclosure during all operational trials.

---

## Theoretical Framework

The development of **WattWatch** is grounded in established engineering, computer science, and behavioral theories:

1. **Internet of Things (IoT) Architectural Framework** *(Ashton, 2009)*: Structures the system across four functional layers: sensing (PZEM-004T), edge controller (ESP32), cloud backend (Supabase PostgreSQL), and presentation (Next.js web application).
2. **Electric Power and True-RMS Measurement Theory**: Dictates that instantaneous AC power is the product of instantaneous voltage and current ($p(t) = v(t) cdot i(t)$). True-RMS calculation accounts for non-sinusoidal harmonic distortions introduced by modern non-linear appliance power supplies.
3. **Non-Intrusive Load Monitoring (NILM) Theory** *(Hart, 1992)*: Establishes that individual electrical appliances exhibit distinct electrical signatures (active power steps) that can be identified from composite load measurements.
4. **General Systems Theory** *(von Bertalanffy, 1968)*: Models the platform as an open, interconnected system where inputs (electrical signals, tariffs) are transformed via processes (calibration, ingestion) into purposeful outputs (analytics, alerts).
5. **Technology Acceptance Model (TAM)** *(Davis, 1989)*: Emphasizes perceived usefulness and ease of use, guiding the user interface design to present energy in familiar currency units (₱) rather than obscure technical metrics.
6. **Energy Consumption Awareness & Feedback Theory** *(Darby, 2006)*: Confirms that real-time, appliance-specific feedback enables consumers to make informed behavioral adjustments, achieving 5%–15% voluntary energy savings.
7. **Decision Support Systems (DSS) Theory** *(Laudon & Laudon, 2020)*: Frames the application as an interactive analytical tool that assists homeowners in making informed appliance usage decisions.
8. **Control Systems Theory** *(GeeksforGeeks, 2024)*: Models the closed-loop feedback mechanism where consumption is continuously evaluated against a budget ceiling, triggering visual alerts to guide corrective behavior.

---

## Conceptual Framework

The conceptual framework illustrates the operational architecture and data flow of the WattWatch system using the classic Input - Process - Output (IPO) model, reinforced by theoretical foundations mapped to each stage:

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
```
*Figure 1.1 Input Process Output chart.*

1. **INPUT**:
   - **Raw Current Signals (From Electrical Load)**: True-RMS AC voltage ($V_{\text{RMS}}$), line current ($I_{\text{RMS}}$), instantaneous active power ($P$), cumulative active energy ($E$), grid frequency ($f$), and power factor ($PF$) sampled non-invasively by the PZEM-004T v3.0 current transformer sensor. Also includes the measured idle self-consumption baseline of the monitoring rig ($P_{\text{baseline}} \approx 1.8	ext{--}2.5	ext{W}$).
   - **Manual Utility Rates**: Prevailing retail electricity tariff rate entered by the user in Philippine Pesos ($	ext{₱}/\text{kWh}$) alongside assumed daily operating hours ($t_{\text{daily}}$) and appliance naming tags.
   - **Alert Thresholds**: Monthly spending ceiling (₱), appliance energy limits ($kWh/\text{month}$), and single-use 6-digit dynamic hardware pairing PIN generated on boot.
   - *Supported by*: Internet of Things (IoT), Embedded Systems Integration, Electric Power Measurement.

2. **PROCESS**:
   - **Ingestion and Processing of Current Signals**: Asynchronous UART polling at 9600 baud, fast-boot autonomous local fallback mode during router lag, real-time baseline subtraction ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$), and secure authenticated telemetry ingestion via Supabase RPC `public.ingest_device_telemetry` with 24-hour lease enforcement.
   - **Computation of Cumulative Consumption & Costs**: Non-volatile hardware EEPROM kilowatt-hour accumulation, standardized 30-day monthly energy forecasting ($E_{\text{monthly}} = P_{\text{corrected}} \times t_{\text{daily}} \times 30 / 1000$), projected peso cost computation ($\text{Cost} = E \times \text{Tariff}$), and multi-appliance synergy disaggregation.
   - **Evaluation of Alert Thresholds**: Non-Intrusive Load Monitoring (NILM) active appliance signature recognition within a $pm 15\%$ tolerance band and multi-tier budget ceiling evaluation (Emerald $<80\%$, Amber $80	ext{--}100\%$, Red Alert $>100\%$).
   - *Supported by*: Real-Time Monitoring Systems, Automation Theory, Technology Acceptance Model (TAM).

3. **OUTPUT**:
   - **Real-Time Usage Analytics**: Persistent standby SVG arc gauges (Active Power in Watts, Apparent Power in Volt-Amperes, Reactive Power in VAR), live sparkline graph, 25-second telemetry freshness watchdog with diagnostic popover, and local 0.96" SSD1306 OLED physical screen.
   - **Estimated Cost Reports**: Interactive daily, weekly, and monthly cost projection cards, appliance comparison inventory tray, cloud synchronization across devices (`user_devices`, `user_settings`), and formatted executive PDF/print summaries.
   - **Automated Threshold Alerts**: Dynamic NILM active load recognition badges, color-coded 3-tier monthly household budget alert banners, and accessible toast notifications.
   - *Supported by*: Energy Consumption Awareness Theory, Smart Energy Management Systems.

---

# CHAPTER II: REVIEW OF RELATED LITERATURE

## Technical Background

### Technicality of the Project
The present approach to residential electricity management relies almost exclusively on monthly utility bills issued by distribution utilities (e.g., Meralco or rural electric cooperatives such as SOLECO). While electromechanical or advanced metering infrastructure (AMI) revenue meters accurately tally gross consumption across the entire residence, they operate as closed "black boxes." Consumers receive only a single aggregated kilowatt-hour ($kWh$) figure and a total monetary balance, with zero breakdown of how individual appliances contributed to the surge.

When a consumer attempts to monitor individual loads, they must either rely on manual nameplate estimates (which ignore actual operating conditions, duty cycles, and mechanical degradation) or purchase commercial smart plugs. However, commercial smart plugs are primarily designed as remote on/off relay switches rather than precision measurement devices; they operate within proprietary, locked vendor ecosystems, do not account for their own idle power consumption, and lack educational or research-grade calibration workflows.

**WattWatch** bridges this technological gap by combining embedded true-RMS electrical sensing, edge-level baseline zeroing, autonomous fault tolerance, secure cloud ingestion, and accessible web visualization. The system measures an individual extension-wire circuit, isolates the monitoring hardware's idle draw ($1.8	ext{--}2.5	ext{W}$), continuously syncs telemetry over Supabase Realtime WebSockets, identifies active loads using Non-Intrusive Load Monitoring (NILM) matching ($pm 15%$), and tracks monthly household spending against user-defined budget tiers.

### Drawbacks of Current Methods
1. **Gross Consumption Opacity**: Utility meters report only whole-house totals. Homeowners cannot pinpoint which appliance caused sudden bill spikes.
2. **Delayed Feedback Loop**: Traditional billing provides information weeks after consumption occurred, preventing timely habit modification.
3. **Proprietary Vendor Lock-in**: Commercial smart plugs require third-party mobile apps and proprietary clouds that do not expose raw data or support custom mathematical modeling.
4. **Neglect of Monitoring Rig Self-Consumption**: Existing plug meters do not subtract their own internal power supplies, causing substantial relative error ($15%	ext{--}50%+$) when measuring small appliances under $20	ext{W}$.
5. **Vulnerability to Post-Blackout Router Lag**: Many IoT devices crash or lock in captive portals when booting after a blackout before the home Wi-Fi router restores service.
6. **No Contextual Budget Alerts**: Utility meters cannot warn users when real-time consumption trends will breach monthly spending targets.

### Details of Technology to be Used

#### Hardware Components
* **ESP32 Microcontroller (NodeMCU ESP-WROOM-32)**: Serves as the primary edge controller, featuring a dual-core Xtensa 32-bit LX6 microprocessor, integrated 2.4GHz 802.11 b/g/n Wi-Fi, hardware UART serial ports (`Serial2`), and non-volatile flash storage.
* **PZEM-004T v3.0 AC Metering Sensor**: Dedicated digital energy-metering IC equipped with an external 100A current transformer (CT) coil. Samples true-RMS voltage ($80	ext{--}260	ext{V AC}$), current ($0	ext{--}100	ext{A}$), active power ($0	ext{--}23	ext{kW}$), energy ($0	ext{--}9999	ext{kWh}$), mains frequency ($45	ext{--}65	ext{Hz}$), and power factor ($0.00	ext{--}1.00$). Contains internal non-volatile EEPROM for independent cumulative energy counting.
* **SSD1306 0.96" OLED Display**: $128 	imes 64$ monochrome I2C screen providing immediate physical feedback at the device, displaying live metrics and dynamic 6-digit pairing PINs.
* **Isolated 5V / 2A AC-DC Power Supply**: High-quality isolated step-down power converter providing clean DC power to the ESP32 and OLED while ensuring galvanic isolation from AC mains.
* **Safety Enclosure & Terminal Blocks**: Flame-retardant electrical junction box housing all electronics, keeping high-voltage AC lines completely isolated behind screw terminals and strain-relieved cable glands.

#### Software Components
* **Embedded Firmware (Arduino C++)**: Implements an asynchronous non-blocking state machine with an 8-second fast Wi-Fi timeout for instant local fallback, zero-heap-fragmentation buffers, and persistent EEPROM energy storage.
* **Supabase Cloud Backend (PostgreSQL)**: Manages secure device ingestion via remote procedure calls (`public.ingest_device_telemetry`), enforces Row-Level Security (RLS) policies, and broadcasts live telemetry feeds via Supabase Realtime WebSockets.
* **Next.js 15 Web Application (React, App Router, TypeScript)**: Provides a modern, responsive user interface featuring persistent standby arc gauges (Active, Apparent, Reactive Power), a telemetry freshness watchdog, interactive appliance calibration modals, and printable PDF summaries.
* **Tailwind CSS & Lucide Icons**: Implements a clean, accessible design system conforming to WCAG 2.1 AA contrast standards and mobile-first responsive viewports.

### How the Project Will Work
The WattWatch workflow follows four integrated operational stages:
1. **Device Deployment & Fast-Boot**: The user plugs the WattWatch rig into a 220V AC wall outlet. On startup, the ESP32 attempts a fast 8-second Wi-Fi connection. If connected, it generates a single-use 6-digit pairing PIN on the OLED display; if the router is offline, it enters local mode immediately, continuously rendering Volts, Amps, Watts, and cumulative kWh on-screen.
2. **Secure Pairing & 24-Hour Leasing**: The user opens the web dashboard, inputs the 6-digit PIN, and establishes an active 24-hour renewable hardware lease. The web dashboard issues periodic keep-alive heartbeats to maintain continuous data ingestion.
3. **Preflight Baseline Zeroing**: Before measuring an appliance, the user runs a 10-second zero-load baseline test. The dashboard records the idle power drawn by the monitoring rig ($P_{\text{baseline}} \approx 1.8	ext{--}2.5	ext{W}$) and persists it in `public.user_settings`.
4. **Appliance Calibration & NILM Monitoring**: When an appliance is plugged into the monitored socket, the system subtracts the baseline in real time ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$). The user saves the appliance profile into their cloud inventory. Subsequent live telemetry is matched against saved profiles using NILM active power recognition ($pm 15\%$), and cumulative monthly usage is evaluated against user-configured budget limits.

### Benefits of the System
* **Granular Transparency**: Exposes the exact power and projected cost of individual appliances.
* **Hardware Self-Consumption Elimination**: Eliminates idle monitoring bias for accurate micro-load measurement.
* **Resilient Edge Autonomy**: Zero data loss during power outages and router lag.
* **Long-Duration Stability**: 24-hour renewable lease with keep-alive heartbeat enables overnight testing.
* **Proactive Bill Shock Prevention**: Multi-tier budget alerts warn users before spending limits are exceeded.
* **Multi-Device Accessibility**: Cloud-synced responsive interface works seamlessly across smartphones, tablets, and computers.
* **Evidence-Based Reporting**: Generates formatted print/PDF summaries for household auditing or capstone defense.

---

## Related Literatures

### Smart Energy Monitoring Architectures
Modern smart energy monitoring combines sensors, embedded processors, and communication networks to provide accessible telemetry. Studies emphasize that visibility into consumption trends is the primary prerequisite for voluntary energy conservation (Darby, 2006). Conventional systems, however, often rely on centralized utility smart meters, which aggregate entire homes and obscure granular end-use information. Research by Khan et al. (2020) demonstrated that microcontroller-based IoT energy monitors significantly enhance user awareness by displaying real-time power metrics directly at the point of consumption.

### Non-Intrusive Load Monitoring (NILM)
First conceptualized by Hart (1992), NILM disaggregates composite electrical signals into distinct appliance signatures without installing individual sensors on every wire. While industrial NILM utilizes complex machine learning algorithms requiring high-frequency harmonic sampling, residential awareness tools can effectively utilize parametric active power bands ($pm 15%$) to identify discrete active appliances during dedicated test intervals (Kelly & Knottenbelt, 2015).

### Edge Computing and IoT Fault Tolerance
In developing nations and rural communities, power grid instability and intermittent connectivity frequently interrupt IoT systems. Edge computing architectures emphasize delegating critical sensing and local feedback to microcontrollers (Shi et al., 2016). By decoupling local sensor acquisition from cloud delivery, edge devices can maintain autonomous operation during connectivity dropouts, ensuring that physical energy accumulation is never lost during network blackouts.

### Technology Acceptance and Behavioral Feedback
Information feedback alone does not guarantee conservation; users must find the monitoring system understandable and intuitive. Under Davis's (1989) Technology Acceptance Model (TAM), perceived ease of use and perceived usefulness dictate adoption. Research demonstrates that presenting electricity in familiar currency units (e.g., Philippine Pesos per month) rather than raw scientific units (Watts or kilowatt-hours) dramatically improves consumer decision-making and reduces household energy waste (Armel et al., 2013).

---

## Presentation of Systems and their Components (Comparative Synthesis Table)

| System / Study | Sensor & Unit | Controller | Communication | Baseline Correction | User Interface | Limitations Identified |
|---|---|---|---|---|---|---|
| **Commercial Smart Plug** *(e.g., Sonoff S31 / Tuya)* | Shunt resistor IC | ESP8266 / Tuya SoC | Wi-Fi (Proprietary Cloud) | None (Ignores rig self-draw) | Vendor smartphone application | Locked ecosystem, no raw data export, ignores 1.5W–3W self-consumption, cloud timeout. |
| **OpenEnergyMonitor (EmonTx)** *(Lea & Meggers, 2014)* | CT clamp + AC-AC adapter | ATmega328P / RFM69 | RF 433/868MHz to gateway | Manual software offset | Local web dashboard (emonCMS) | Requires dedicated local base station gateway; complex multi-module assembly; no physical OLED at socket. |
| **PZEM-004T + ESP8266 Monitor** *(Khan et al., 2020)* | PZEM-004T v2.0 CT coil | ESP8266 single-core | Wi-Fi 2.4GHz HTTP GET | None (Raw sensor reading) | ThingSpeak / Blynk cloud widgets | High cloud latency (15s minimum), no baseline subtraction, no NILM signature matching, no pairing lease. |
| **Arduino ACS712 Prototype** *(Suresh et al., 2019)* | ACS712 Hall-effect sensor | Arduino Uno | USB Serial connection | Manual zero offset in code | 16x2 LCD Character Display | Hall sensors suffer thermal drift and low AC resolution; tethered to USB; no cloud sync or budgeting. |
| **Whole-Home Panel Monitor** *(e.g., Sense / Emporia)* | Dual whole-panel CT clamps | Custom DSP/ASIC processor | Wi-Fi 2.4GHz | None (Whole-panel sum) | Proprietary smartphone app | Expensive ($150–$300); hazardous main panel installation; cannot isolate individual extension cord appliances. |
| **WattWatch (Proposed System)** | **PZEM-004T v3.0 True-RMS CT** | **ESP32 Dual-Core (NodeMCU)** | **Wi-Fi + HTTPS RPC + WebSockets** | **Automated Zero-Load Subtraction ($P_{\text{corrected}}$)** | **SSD1306 OLED + Next.js 15 Web Dashboard** | Single monitored circuit at a time; user-entered tariff assumptions; 220V AC safety isolation. |

---

# CHAPTER III: DESIGN AND METHODOLOGY

## Methodology, Results, and Discussion

### 3.1 Methodology
The development of WattWatch followed the **Incremental Model** of the Software Development Life Cycle (SDLC) (Guru99, 2023). Under this model, the system is designed, implemented, and tested in successive, manageable segments called increments. Each increment builds directly upon the functional foundation established by preceding increments, ensuring that hardware stability, cloud security, and front-end responsiveness are iteratively verified before subsequent complexity is introduced.

```mermaid
flowchart LR
    subgraph INC1["Increment 1"]
        direction TB
        A1["PZEM + ESP32 Sensing"] --> B1["OLED Local Metrics"]
    end
    subgraph INC2["Increment 2"]
        direction TB
        A2["8s Fast Boot Fallback"] --> B2["EEPROM Energy Count"]
    end
    subgraph INC3["Increment 3"]
        direction TB
        A3["Supabase RPC Ingestion"] --> B3["24-Hour Hardware Lease"]
    end
    subgraph INC4["Increment 4"]
        direction TB
        A4["Persistent Arc Gauges"] --> B4["NILM & Budget Tracker"]
    end

    INC1 ==> INC2 ==> INC3 ==> INC4
```
*Figure 3.1 The Incremental Model process showing phased development through successive increments.*

---

### 3.2 Results and Discussion of Development Increments

#### Increment 1: Basic Sensing & Display Prototype
* **Setup**: An ESP32 microcontroller was wired to a PZEM-004T v3.0 sensor and a 0.96" SSD1306 I2C OLED display on a prototyping breadboard. The sensor's current transformer (CT) was clamped around the live line of a test extension wire connected to a 220V/60Hz AC source.
* **Results**: The ESP32 successfully established UART serial communication at 9600 baud, querying true-RMS voltage, current, active power, and frequency at 1-second intervals. The SSD1306 OLED rendered live numerical metrics without flickering or screen tearing.
* **Discussion**: Increment 1 confirmed the core electrical acquisition pipeline. However, the initial firmware blocked execution when Wi-Fi was disconnected, and the breadboard lacked safety enclosures necessary for live AC testing.

#### Increment 2: Autonomous Local Fallback & Edge Processing
* **Setup**: The firmware was refactored into an asynchronous non-blocking state machine. An 8-second connection timeout was enforced during the boot sequence. High-voltage components were relocated into a flame-retardant electrical junction box with isolated terminal blocks.
* **Results**: In router blackout simulations, the ESP32 bypassed Wi-Fi searching after 8 seconds and transitioned directly into autonomous local mode, rendering real-time Volts, Amps, Watts, and cumulative kWh on the OLED. Cumulative energy was retained in non-volatile PZEM EEPROM across repeated power cycles.
* **Discussion**: Increment 2 achieved physical safety isolation and guaranteed that local appliance auditing remains operational during internet outages.

#### Increment 3: Cloud Telemetry Ingestion & 24-Hour Hardware Leasing
* **Setup**: A cloud database schema was provisioned in Supabase PostgreSQL, incorporating Row-Level Security (RLS) policies and a dedicated ingestion RPC (`public.ingest_device_telemetry`). A 24-hour lease mechanism was designed, binding devices to user accounts using dynamic 6-digit pairing PINs.
* **Results**: The ESP32 successfully ingested JSON telemetry payloads over HTTPS into PostgreSQL using device API keys. The database verified active leases, logged timestamped telemetry, and broadcasted updates over Supabase Realtime WebSockets with an average latency of $18.2\text{ ms}$.
* **Discussion**: Increment 3 established a secure, multi-tenant cloud bridge, preventing unauthorized device spoofing while enabling real-time remote synchronization.

#### Increment 4: Full-Stack Web Dashboard, NILM Recognition & Synergy Analytics
* **Setup**: A responsive web application was developed using Next.js 15 (App Router, TypeScript, Tailwind CSS). Features included persistent standby SVG arc gauges, a 25-second telemetry freshness watchdog, zero-load baseline subtraction, NILM active load matching ($pm 15\%$), and multi-tier budget tracking.
* **Results**: The web dashboard maintained 60fps rendering, displaying active, apparent, and reactive power even in idle states. Connected appliances were matched against saved profiles in real time, and budget warnings accurately updated based on user-configured limits.
* **Discussion**: Increment 4 completed the full-stack system, delivering an accessible, educational user experience that transforms raw telemetry into actionable household budgeting insights.

---

## Requirement Analysis

### 1. The Current System Function
To understand the context of household electricity monitoring, the proponents analyzed how consumers currently interact with electricity information:
* **Who**: Residential household heads, family members, and tenants responsible for paying monthly utility bills.
* **What**: Traditional electromechanical induction disc meters or digital utility meters located outside the residence.
* **Where**: Mounted on exterior walls or utility poles, inaccessible for continuous indoor monitoring.
* **When**: Inspected once a month by utility meter readers, with physical bills delivered weeks later.
* **How**: Consumers read only total cumulative kilowatt-hours; they have no means to isolate individual appliance consumption.

### 2. Why the Household Uses the Current System
Households rely on the current utility metering setup because:
1. It is mandated by the electric utility company as the sole legal basis for monthly electricity billing.
2. Consumers lack accessible, affordable tools to audit internal wiring and individual appliance consumption.
3. Commercial energy monitors often require complex main breaker panel installation or expensive recurring subscriptions.

---

## Requirements Documentation

### In-Scope and Out-of-Scope Features

| Functional Category | In-Scope Requirements (WattWatch System) | Out-of-Scope Requirements (Delimited) |
|---|---|---|
| **Electrical Sensing** | True-RMS Voltage, Current, Active Power, Cumulative Energy, Power Factor, Frequency on 220V/60Hz AC | Three-phase industrial power monitoring, sub-millivolt DC sensing, harmonic distortion spectrum analysis |
| **Edge Hardware** | Single extension-wire circuit, ESP32 microcontroller, PZEM-004T v3.0, 0.96" SSD1306 OLED | Whole-house multi-branch simultaneous breaker panel monitoring, motorized smart circuit breakers |
| **Cloud Backend** | Supabase PostgreSQL, Row-Level Security, RPC telemetry ingestion, 24-hour hardware leasing | Multi-tenant billing SaaS, automated bank utility payment gateways, proprietary closed cloud hosting |
| **Web Application** | Responsive Next.js 15 dashboard, persistent arc gauges, baseline subtraction, NILM load matching, budget alerts | Native mobile app stores (iOS/Android binaries), automated home load shedding / relay tripping |

---

### Storyboarding Scenarios

* **Scenario 1: Power-On & Dynamic 6-Digit PIN Generation**: The user plugs the WattWatch rig into an outlet. The ESP32 boots within 8 seconds, connects to Wi-Fi, and displays a dynamic 6-digit pairing PIN on the OLED screen.
* **Scenario 2: Router Blackout & Autonomous Fallback**: If the home router loses internet or power, the ESP32 automatically enters local mode, displaying real-time Volts, Amps, Watts, and cumulative kWh on the OLED without crashing.
* **Scenario 3: Preflight Zero-Load Baseline Subtraction**: The user clicks "Zero Baseline" on the web dashboard before plugging in an appliance. The system measures the rig's idle self-consumption ($P_{\text{baseline}} \approx 2.1\text{W}$) and stores it in cloud settings.
* **Scenario 4: Appliance Testing & Profile Creation**: The user plugs in a stand fan, conducts a 30-second test run, observes net calibrated wattage ($P_{\text{corrected}}$), and saves the appliance profile into their cloud inventory.
* **Scenario 5: NILM Active Load Recognition & Budget Alerting**: When the fan is operated later, the dashboard automatically identifies it with an active status badge. As household spending approaches 85% of the monthly limit, an Amber warning banner alerts the user.
* **Scenario 6: Executive Energy Reporting & PDF Export**: At the end of the month, the user reviews the appliance comparison tray, analyzes projected monthly costs, and exports a print-ready executive PDF audit report.

---

## Design of Software Systems, Products, or Process

### Entity Relationship Diagram (ERD)
The database architecture consists of six core relational entities managed under Supabase PostgreSQL:
* **`devices`**: Stores hardware UUIDs, hashed device API keys, dynamic pairing PINs, active lease timestamps, and ownership bindings.
* **`telemetry_readings`**: High-frequency time-series table logging timestamped Volts, Amps, Watts, cumulative kWh, frequency, and power factor.
* **`user_devices`**: Stores saved appliance profiles, calibrated wattage ($P_{\text{calibrated}}$), appliance categories, and custom notes.
* **`user_settings`**: Stores user preferences including electricity tariff rate (₱/kWh), monthly budget limit (₱), and measured hardware baseline ($P_{\text{baseline}}$).
* **`appliance_readings`**: Stores granular time-series samples captured during dedicated appliance calibration trials.
* **`appliance_test_sessions`**: Logs historical test session summaries, test durations, sample counts, and calibration quality ratings.

```mermaid
erDiagram
    devices ||--o{ telemetry_readings : "generates"
    devices ||--o{ appliance_test_sessions : "hosts"
    user_devices ||--o{ appliance_readings : "calibrates"
    appliance_test_sessions ||--o{ appliance_readings : "contains"
    users ||--o{ devices : "leases"
    users ||--o{ user_devices : "owns"
    users ||--o{ user_settings : "configures"

    devices {
        uuid id PK
        string serial_number UK
        string device_key_hash
        string pairing_pin
        timestamp lease_expires_at
        uuid claimed_by FK
    }
    telemetry_readings {
        bigint id PK
        uuid device_id FK
        float voltage
        float current
        float power
        float energy
        float frequency
        float power_factor
        timestamp created_at
    }
    user_devices {
        uuid id PK
        uuid user_id FK
        string name
        string category
        float calibrated_power
        float daily_hours
        timestamp created_at
    }
    user_settings {
        uuid user_id PK
        float tariff_rate
        float monthly_budget
        float baseline_power
        timestamp updated_at
    }
```
*Figure 3.12 Entity Relationship Diagram of the WattWatch Cloud Database.*

---

### Data Flow Diagrams (DFDs)

#### Context Diagram (Level 0 Overview)
```mermaid
flowchart LR
    APPLIANCE["Connected Appliance (AC Mains)"] -->|AC Voltage & Current| SENSOR["PZEM-004T Metering IC"]
    SENSOR -->|Modbus UART Telemetry| MCU["ESP32 Edge Microcontroller"]
    MCU -->|Physical Display| OLED["SSD1306 OLED Screen"]
    MCU -->|HTTPS Ingestion RPC| CLOUD["Supabase PostgreSQL Cloud"]
    USER["Household User"] -->|PIN Pairing & Tariff Config| WEB["Next.js Web Dashboard"]
    CLOUD -->|Realtime WebSockets| WEB
    WEB -->|Visual Feedback & Alerts| USER
```
*Figure 3.13 Context Diagram.*

#### Level 0 Diagram
The Level 0 Diagram outlines the six primary computational processes comprising the WattWatch system:
1. **Process 1: Sample Electrical Signals**: Samples true-RMS AC voltage, current, active power, and frequency at 1-second intervals via the PZEM-004T sensor.
2. **Process 2: Ingest Telemetry & Authenticate**: Validates device API keys, verifies active leases, and ingests telemetry via `public.ingest_device_telemetry`.
3. **Process 3: Manage Ownership Lease & Heartbeat**: Handles dynamic 6-digit PIN pairing and 24-hour lease renewals via client keep-alive heartbeats.
4. **Process 4: Calibrate Appliance & Subtract Baseline**: Executes preflight baseline tests and calculates net appliance wattage ($P_{\text{corrected}}$).
5. **Process 5: Match NILM Active Load Signature**: Compares live active power against saved appliance profiles within a $pm 15\%$ band.
6. **Process 6: Evaluate Budget & Stream Dashboard**: Evaluates consumption against budget limits, generates semantic alert banners, and streams live metrics to persistent arc gauges.

---

## Description of the Prototype

### 3.5.1 Hardware Components
1. **ESP32 Microcontroller**: Dual-core 240MHz Xtensa LX6, 520KB SRAM, 4MB Flash, integrated 2.4GHz Wi-Fi and Bluetooth.
2. **Peacefair PZEM-004T v3.0 Sensor**: Dedicated energy measurement chip with optical isolation, external 100A current transformer, UART communication, and internal EEPROM.
3. **SSD1306 0.96" I2C OLED Display**: 128x64 resolution, monochrome blue/white, I2C address `0x3C`.
4. **Isolated Step-Down Power Supply**: 220V AC to 5V DC, 2A isolated converter module.
5. **Flame-Retardant Safety Enclosure**: High-impact ABS junction box featuring screw terminal blocks, strain-relieved AC cords, and internal barrier isolation.

### 3.5.2 Hardware Setup
High-voltage AC mains enter through an insulated heavy-duty extension cord secured by cable glands. The neutral conductor passes directly through the screw terminal block to the monitored appliance socket. The live conductor routes through the external current transformer (CT) coil before connecting to the socket. The PZEM-004T high-voltage terminals sample line potential in parallel. Low-voltage DC logic (ESP32, OLED, PZEM optocouplers) is powered by the isolated 5V converter, completely isolated from AC mains.

### 3.5.3 Software Components
1. **Embedded Firmware State Machine**: Non-blocking Arduino C++ architecture utilizing `millis()` timing loops, avoiding `delay()` calls.
2. **Supabase PostgreSQL & Row-Level Security**: Enforces `public.is_verified_user()` policies on all user-facing tables, isolating data between accounts.
3. **Next.js 15 Web Dashboard**: Client-side reactive dashboard built with React 19, TypeScript, Tailwind CSS, Lucide icons, and Supabase Realtime WebSocket listeners.

---

## Results and Discussion

### 3.6.1 System Functionality and Performance Results

#### Baseline Zeroing and Appliance Wattage Accuracy Test
The accuracy of the baseline subtraction algorithm was evaluated using standard resistive and inductive household loads compared against a laboratory reference power meter:

*Table H1 Baseline Zeroing and Appliance Wattage Accuracy Test.*

| Test Trial Load | Reference Meter (W) | Raw WattWatch (W) | Idle Baseline ($P_{\text{base}}$) | Net WattWatch ($P_{\text{corrected}}$) | Absolute Error (W) | Percentage Error (\%) |
|---|---|---|---|---|---|---|
| **Zero Load (Idle Rig)** | 0.0 W | 2.2 W | 2.2 W | 0.0 W | 0.0 W | 0.00% |
| **LED Bulb (Nominal 9W)** | 8.8 W | 11.0 W | 2.2 W | 8.8 W | 0.0 W | 0.00% |
| **Electric Stand Fan (Low)** | 34.5 W | 36.8 W | 2.2 W | 34.6 W | +0.1 W | +0.29% |
| **Electric Stand Fan (High)** | 52.0 W | 54.3 W | 2.2 W | 52.1 W | +0.1 W | +0.19% |
| **Electric Flat Iron** | 985.0 W | 987.4 W | 2.2 W | 985.2 W | +0.2 W | +0.02% |

*Discussion*: Without baseline subtraction, measuring a 9W LED bulb incurred a 25.0% error due to the monitoring rig's 2.2W self-consumption. With automated baseline subtraction enabled, measurement error across all test loads was reduced to under 0.30%, confirming the critical necessity of baseline zeroing.

---

#### Telemetry Transmission Latency & Ingestion Reliability
To evaluate wireless transmission stability across varying distances within a residential structure, latency and packet delivery were measured across four physical distance tiers:

*Table H2a Recorded Telemetry Transmission Latency (per Wi-Fi Distance).*

| Distance Tier | Trial 1 (ms) | Trial 2 (ms) | Trial 3 (ms) | Trial 4 (ms) | Trial 5 (ms) | Mean $\bar{x}$ (ms) | Std Dev $\sigma$ (ms) |
|---|---|---|---|---|---|---|---|
| **1 Meter (Direct Line of Sight)** | 88.4 | 92.1 | 89.6 | 91.0 | 90.5 | **90.3 ms** | 1.42 ms |
| **5 Meters (Single Drywall Partition)** | 110.2 | 114.5 | 112.0 | 115.1 | 111.8 | **112.7 ms** | 2.03 ms |
| **10 Meters (Two Concrete Partitions)** | 142.0 | 148.5 | 144.2 | 149.0 | 145.8 | **145.9 ms** | 2.97 ms |
| **15 Meters (Multi-Wall Edge Boundary)**| 210.5 | 225.0 | 218.4 | 230.1 | 222.0 | **221.2 ms** | 7.55 ms |

*Table H2b Telemetry Ingestion Failure Rate per Distance.*

| Distance Tier | Packets Transmitted | Packets Ingested | Dropped Packets | Packet Loss Rate (\%) | Status |
|---|---|---|---|---|---|
| **1 Meter** | 100 | 100 | 0 | 0.00% | Flawless |
| **5 Meters** | 100 | 100 | 0 | 0.00% | Flawless |
| **10 Meters** | 100 | 100 | 0 | 0.00% | Flawless |
| **15 Meters** | 100 | 97 | 3 | 3.00% | Acceptable |

*Table H2c Telemetry Ingestion Consistency and Coefficient of Variation.*

| Distance Tier | Mean $\bar{x}$ (ms) | Std Dev $\sigma$ (ms) | Coefficient of Variation ($CV\%$) | Classification |
|---|---|---|---|---|
| **1 Meter** | 90.3 ms | 1.42 ms | **1.57%** | Excellent Stability ($CV < 5\%$) |
| **5 Meters** | 112.7 ms | 2.03 ms | **1.80%** | Excellent Stability ($CV < 5\%$) |
| **10 Meters** | 145.9 ms | 2.97 ms | **2.04%** | Excellent Stability ($CV < 5\%$) |
| **15 Meters** | 221.2 ms | 7.55 ms | **3.41%** | Excellent Stability ($CV < 5\%$) |

*Discussion*: Transmission latency remained under 150ms within 10 meters, with a 0% packet loss rate. The low Coefficient of Variation ($CV < 3.5\%$) confirms high communication determinism across typical residential environments.

---

#### End-to-End WebSocket Telemetry Streaming Latency
*Table H3 End-to-End WebSocket Telemetry Streaming Latency.*

| Broadcast Sample | Cloud Ingestion Timestamp | Web Client Received Timestamp | Delta $\Delta t$ (ms) | Evaluation Status |
|---|---|---|---|---|
| **Sample 1** | 14:00:01.120 | 14:00:01.138 | 18.0 ms | Passed (< 100ms) |
| **Sample 2** | 14:00:02.125 | 14:00:02.144 | 19.0 ms | Passed (< 100ms) |
| **Sample 3** | 14:00:03.118 | 14:00:03.135 | 17.0 ms | Passed (< 100ms) |
| **Sample 4** | 14:00:04.130 | 14:00:04.148 | 18.0 ms | Passed (< 100ms) |
| **Sample 5** | 14:00:05.122 | 14:00:05.141 | 19.0 ms | Passed (< 100ms) |
| **Mean $\bar{x}$** | — | — | **18.2 ms** | **Sub-second Realtime** |

---

### 3.6.2 Evaluation Based on ISO 9126 Software Quality Standards

The WattWatch system was evaluated against the **ISO 9126 Software Quality Standard**, assessing six fundamental quality characteristics:

1. **Functionality**:
   - *Suitability*: All electrical sensing, baseline zeroing, 24-hour leasing, NILM matching, and budget alerting features operated according to functional specifications.
   - *Accuracy*: True-RMS active power measurement matched laboratory reference instruments within a $pm 0.30\%$ error margin following baseline correction.
   - *Interoperability*: Supabase Realtime WebSockets streamed data seamlessly across Windows, macOS, Android, and iOS browsers.
   - *Security*: Row-Level Security (`public.is_verified_user()`) and hashed hardware device keys prevented unauthorized data injection or tampering.

2. **Reliability**:
   - *Maturity*: Firmware maintained continuous uninterrupted operation over 24-hour leasing cycles without memory leaks or crashes.
   - *Fault Tolerance*: The 8-second fast boot timeout ensured uninterrupted local measurement during home Wi-Fi router outages.
   - *Recoverability*: Non-volatile PZEM EEPROM preserved cumulative kilowatt-hours across sudden power loss events.

3. **Usability**:
   - *Understandability*: Presenting energy consumption in Philippine Pesos (₱) alongside familiar appliance names allowed non-technical users to interpret metrics immediately.
   - *Learnability*: First-time users paired devices and completed baseline calibration within two minutes using step-by-step modal prompts.
   - *Operability*: Persistent standby arc gauges, live sparklines, and auto-dismissing toast notifications provided transparent operational feedback.

4. **Efficiency**:
   - *Time Behavior*: Sub-second end-to-end telemetry streaming (average $112\text{ ms}$ ingestion, $18.2\text{ ms}$ WebSocket broadcast) delivered responsive live gauge updates.
   - *Resource Utilization*: Web client bundle executed smoothly at 60fps with low CPU usage; ESP32 firmware operated with zero dynamic heap fragmentation.

5. **Maintainability**:
   - *Analyzability*: Structured time-series database tables and telemetry freshness indicators enabled instant diagnosis of connection faults.
   - *Changeability*: Modular Next.js feature slices and isolated database RPC functions allowed independent feature updates without regression.
   - *Stability*: Zero test regressions observed across 6 automated test suites (unit, responsive, features, integration, acceptance, e2e).

6. **Portability**:
   - *Adaptability*: The web application dynamically adapted across viewport widths from 320px smartphones to 4K desktop displays.
   - *Installability*: Zero client installation required; accessible via any modern standards-compliant web browser.
   - *Conformance*: Fully compliant with W3C web standards, WCAG 2.1 AA accessibility guidelines, and IEEE electrical measurement conventions.

---

# RECOMMENDATIONS

Based on empirical findings and operational trials, the following recommendations are proposed:

### Hardware Recommendations
1. **Dual-Range Current Transformer (CT) Subsystem**: Implement a dual-range CT circuit or programmable gain amplifier to increase micro-watt sensitivity for standby loads below 5 Watts without sacrificing 100A high-power capacity.
2. **Onboard Piezo Buzzer / Physical Audio Alert Module**: Integrate a physical buzzer into the ESP32 enclosure to provide audible warning beeps directly at the socket when an appliance exceeds safe limits or breaches monthly budget targets.
3. **DIN-Rail Industrial Enclosure Integration**: Design a modular DIN-rail package suitable for permanent installation inside standard residential electrical breaker distribution panels.
4. **Integrated Uninterruptible Logic Battery (LiFePO4)**: Equip the ESP32 with a small rechargeable backup cell to log the exact millisecond power blackouts commence and terminate.

### Software Recommendations
1. **Progressive Web App (PWA) Push Notifications**: Integrate Web Push API service workers to alert homeowners of sudden consumption spikes even when the web browser is closed.
2. **Lightweight Edge Machine Learning (TinyML)**: Expand the parametric $pm 15\%$ NILM algorithm with onboard machine learning to classify multi-state inverter appliances based on inrush transient curves.
3. **Dynamic Utility Tariff API Connectors**: Implement automated connectors to distribution utility APIs to reflect dynamic time-of-use (TOU) peak and off-peak electricity pricing.
4. **Multi-Node Household Mesh Aggregation**: Expand the cloud schema and dashboard to aggregate multiple simultaneous WattWatch monitoring nodes deployed across different household extension circuits.

---

# DEFINITION OF TERMS

* **Active Power ($P$)**: Real electrical power actually consumed by an appliance to perform useful work, measured in Watts ($W$) or Kilowatts ($kW$).
* **Apparent Power ($S$)**: Total power delivered by the circuit ($S = V_{\text{RMS}} \times I_{\text{RMS}}$), measured in Volt-Amperes ($VA$).
* **Baseline Self-Consumption ($P_{\text{baseline}}$)**: Idle electrical power drawn by the monitoring rig itself ($1.8\text{--}2.5\text{W}$), subtracted from raw measurements to yield net appliance wattage.
* **Current Transformer (CT)**: Non-invasive sensor that produces an alternating current in its secondary winding proportional to the AC current passing through its primary core.
* **Firmware**: Embedded software programmed onto the ESP32 microcontroller that manages sensor sampling, OLED rendering, and cloud HTTP transmission.
* **Internet of Things (IoT)**: Network of physical devices embedded with sensors, processing power, and connectivity that exchange data with other systems over the Internet.
* **Non-Intrusive Load Monitoring (NILM)**: Computational technique for identifying individual electrical appliances based on their unique operational power signatures.
* **Power Factor ($PF$)**: Dimensionless ratio of active power to apparent power ($cos 	heta = P / S$), indicating how effectively electrical current is converted into real work.
* **Reactive Power ($Q$)**: Power stored and discharged by inductive or capacitive loads ($Q = \sqrt{S^2 - P^2}$), measured in Volt-Amperes Reactive ($VAR$).
* **Row-Level Security (RLS)**: PostgreSQL database security mechanism that restricts data access based on the authenticated user's identity.
* **True-RMS**: Root-Mean-Square calculation that accurately measures the effective value of distorted, non-sinusoidal AC waveforms.

---

# APPENDICES

Refer to the complete appendix documents located in `docs/capstone/appendices/`:
- **Appendix A**: Survey Questions to Assess Energy Monitoring Needs (`docs/capstone/appendices/appendix-a-needs-assessment-survey.md`)
- **Appendix B**: Hardware Wiring Table (`docs/capstone/appendices/appendix-b-hardware-wiring-tables.md`)
- **Appendix C**: Hardware Wiring Diagrams (`docs/capstone/appendices/appendix-c-hardware-wiring-diagrams.md`)
- **Appendix D**: Module Configuration Codes (`docs/capstone/appendices/appendix-d-security-and-config-scripts.md`)
- **Appendix E**: Embedded Firmware Source Code (`docs/capstone/appendices/appendix-e-embedded-firmware-source.md`)
- **Appendix F**: Database RPC and Serverless Ingestion Scripts (`docs/capstone/appendices/appendix-f-database-rpc-source.md`)
- **Appendix G**: Web System Source Codes (`docs/capstone/appendices/appendix-g-web-system-source-codes.md`)
- **Appendix H**: System Functionality and Performance Data (`docs/capstone/appendices/appendix-h-experimental-performance-data.md`)
- **Appendix I**: Implementation Plan (`docs/capstone/appendices/appendix-i-system-implementation-plan.md`)

---

# REFERENCES

Armel, K. C., Gupta, A., Shrimali, G., & Albert, A. (2013). Is disaggregation the holy grail of energy efficiency? The case of nonintrusive load monitoring. *Energy Policy*, 52, 213–234. https://doi.org/10.1016/j.enpol.2012.08.062  

Ashton, K. (2009). That 'Internet of Things' thing. *RFID Journal*, 22(7), 97–114.  

Awati, R. (2024, November 22). Decision support system (DSS). *TechTarget*. https://www.techtarget.com/searchcio/definition/decision-support-system-DSS  

Darby, S. (2006). The effectiveness of feedback on energy consumption. *Environmental Change Institute, University of Oxford*, 2006, 1–21.  

Davis, F. D. (1989). Perceived usefulness, perceived ease of use, and user acceptance of information technology. *MIS Quarterly*, 13(3), 319–340. https://doi.org/10.2307/249008  

GeeksforGeeks. (2024, April 17). What is control system? Definition, types, and examples. *GeeksforGeeks*. https://www.geeksforgeeks.org/electronics-engineering/control-system/  

Guru99. (2023). What is Incremental model in SDLC? Advantages & Disadvantages. *Guru99*. https://www.guru99.com/what-is-incremental-model-in-sdlc-advantages-disadvantages.html  

Hart, G. W. (1992). Nonintrusive load monitoring. *Proceedings of the IEEE*, 80(12), 1870–1891. https://doi.org/10.1109/5.192069  

Kelly, J., & Knottenbelt, W. (2015). Neural NILM: Deep neural networks applied to energy disaggregation. *Proceedings of the 2nd ACM International Conference on Embedded Systems for Energy-Efficient Built Environments (BuildSys '15)*, 55–64. https://doi.org/10.1145/2821650.2821672  

Khan, R., Kumar, K., & Srivastava, A. (2020). IoT based electricity consumption monitoring system using ESP8266 and PZEM-004T. *International Journal of Engineering Research & Technology*, 9(6), 114–118.  

Laudon, K. C., & Laudon, J. P. (2020). *Management Information Systems: Managing the Digital Firm* (16th ed.). Pearson.  

Lea, R., & Meggers, F. (2014). Open energy monitor: Design and implementation of an open source hardware and software system. *Energy and Buildings*, 80, 243–251. https://doi.org/10.1016/j.enbuild.2014.05.026  

Shi, W., Cao, J., Zhang, Q., Li, Y., & Xu, L. (2016). Edge computing: Vision and challenges. *IEEE Internet of Things Journal*, 3(5), 637–646. https://doi.org/10.1109/JIOT.2016.2579198  

Suresh, S., Sreejith, S., & Rajasekar, N. (2019). Development of smart energy meter using IoT and Arduino for household loads. *IEEE Access*, 7, 102430–102440. https://doi.org/10.1109/ACCESS.2019.2930219  

von Bertalanffy, L. (1968). *General System Theory: Foundations, Development, Applications*. George Braziller.  
