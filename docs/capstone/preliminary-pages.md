# Preliminary Pages: WattWatch Capstone Manuscript

**Institution:** Saint Joseph College | College of Computer Studies  
**Degree Program:** Bachelor of Science in Information Technology (BSIT)  
**Location:** Maasin City, Southern Leyte  
**Document Path:** `docs/capstone/preliminary-pages.md`  
**Reference Model:** Saint Joseph College Approved BSIT Manuscript Template  

---

## i. Title Page

```text
WattWatch: An IoT-Based Electrical Energy Monitoring and 
Appliance-Level Consumption Awareness System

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

[Month Year, e.g., March 2026]
```

---

## ii. Approval Sheet

```text
APPROVAL SHEET

The Capstone Project entitled "WattWatch: An IoT-Based Electrical Energy Monitoring 
and Appliance-Level Consumption Awareness System", prepared and submitted by 
[Proponent Names], in partial fulfillment of the requirements for the degree of 
Bachelor of Science in Information Technology (BSIT), has been examined and is 
recommended for acceptance and approval for Oral Examination.

RECOMMENDED:

[ADVISER NAME, DEGREE]
Adviser

Approved by the COMMITTEE ON ORAL EXAMINATION with the grade of PASSED 
on _________________.

[CHAIRMAN NAME, DEGREE]
Chairman

[MEMBER 1 NAME, DEGREE]                  [MEMBER 2 NAME, DEGREE]
Member                                  Member
```

---

## iii. Table of Contents

```text
Table of Contents

Title Page ......................................................................... i
Approval Sheet ..................................................................... ii
Table of Contents .................................................................. iii
List of Figures .................................................................... v
List of Tables ..................................................................... viii
List of Notations .................................................................. x
Executive Summary .................................................................. xi

Chapter I: Introduction
  Introduction ..................................................................... 1
  Purpose and Description .......................................................... 3
  Objectives of the Study .......................................................... 6
  Scope and Limitations ............................................................ 8
  Theoretical Framework ............................................................ 10
  Contextual Framework ............................................................. 13
  Conceptual Framework ............................................................. 16

Chapter II: Review of Related Literature
  Technical Background ............................................................. 17
    Technicality of the Project .................................................... 17
    Drawbacks of Current Methods ................................................... 18
    Details of Technology to be Used ............................................... 18
    How the Project Will Work ...................................................... 21
    Benefits of the System ......................................................... 22
  Related Literatures .............................................................. 23
  Presentation of Systems and their Components ..................................... 26

Chapter III: Design and Methodology
  Methodology, Results, and Discussion ............................................. 29
    3.1 Methodology (Incremental Development Model) ................................ 29
    3.2 Results and Discussion of Increments (Increments I to IV) .................. 32
  Requirement Analysis ............................................................. 43
    1. The Current System Function (Who, What, Where, When, How) .................... 43
    2. Why Target Users Use the Current System ..................................... 44
  Requirements Documentation ....................................................... 46
    In-Scope and Out-of-Scope Features ............................................. 46
    Storyboarding (Scenarios 1 to 6) ............................................... 49
  Design of Software Systems, Products, or Process ................................. 56
    Entity Relationship Diagram (ERD) .............................................. 56
    Data Flow Diagrams (Context, Level 0, Level 1) ................................. 57
  Description of the Prototype ..................................................... 62
    3.5.1 Hardware Components ...................................................... 62
    3.5.2 Hardware Setup ........................................................... 65
    3.5.3 Software Components ...................................................... 70
  Results and Discussion ........................................................... 85
    3.6.1 System Functionality and Performance Results ............................. 85
    3.6.2 Evaluation Based on ISO 9126 Software Quality Standards .................. 92

Recommendations .................................................................... 95
Definition of Terms ................................................................ 97

Appendices
  Appendix A – Survey Questions to Assess Energy Monitoring Needs ................. 101
  Appendix B – Hardware Wiring Table .............................................. 104
  Appendix C – Hardware Wiring Diagrams ........................................... 106
  Appendix D – Security and Module Configuration Scripts .......................... 111
  Appendix E – ESP32 Firmware Source Code ......................................... 113
  Appendix F – Database RPC and Serverless Ingestion Scripts ...................... 120
  Appendix G – Web System Source Codes ............................................ 122
  Appendix H – System Functionality and Performance Data Tables ................... 139
  Appendix I – System Implementation Plan ......................................... 142

References ......................................................................... 146
```

---

## v. List of Figures

```text
List of Figures

Figure 1.1 Context Diagram of the System Environment ............................... 14
Figure 1.2 Conceptual Framework Input-Process-Output (IPO) Chart ................... 16
Figure 3.1 The Incremental Development Model Process ............................... 31
Figure 3.2 Increment 1 Prototype: ESP32, PZEM Sensor, and OLED Display ............. 34
Figure 3.3 Increment 2 Prototype: Autonomous Local Fallback & Fast-Boot ............ 36
Figure 3.4 Increment 3 Prototype: Secure Cloud Ingestion & 24h Lease ................ 38
Figure 3.5 Increment 4 Prototype: Next.js Dashboard, NILM & Synergy Engine ......... 41
Figure 3.6 Storyboard Scenario 1: Initial Power-on & Pairing PIN Generation ........ 50
Figure 3.7 Storyboard Scenario 2: Autonomous Local Operation during Blackout ....... 51
Figure 3.8 Storyboard Scenario 3: Preflight Zero-Load Baseline Calibration ......... 52
Figure 3.9 Storyboard Scenario 4: Appliance Testing & Net Profile Storage .......... 53
Figure 3.10 Storyboard Scenario 5: NILM Active Load Matching & Budget Warning ...... 54
Figure 3.11 Storyboard Scenario 6: Executive Cost Reports & Print/PDF Export ....... 55
Figure 3.12 Entity Relationship Diagram (ERD) of Supabase Database ................. 56
Figure 3.13 Context Diagram (Level 0 Data Flow Diagram) ............................ 57
Figure 3.14 Level 0 Diagram of System Processes .................................... 58
Figure 3.14.1 Process 1: Sample Electrical Signals ................................. 59
Figure 3.14.2 Process 2: Ingest Telemetry & Validate Device Key .................... 59
Figure 3.14.3 Process 3: Manage Ownership Lease & Refresh Heartbeat ................ 60
Figure 3.14.4 Process 4: Calibrate Appliance & Subtract Baseline ................... 60
Figure 3.14.5 Process 5: Match NILM Active Load Signature .......................... 61
Figure 3.14.6 Process 6: Evaluate Budget & Stream Dashboard Realtime ............... 61
Figure C1 Overall Wiring of the WattWatch Energy Monitor ............................ 106
Figure C1a Zoomed View of ESP32 and SSD1306 OLED I2C Connections ................... 107
Figure C1b Zoomed View of PZEM-004T v3.0 UART and AC Mains Connections ............. 107
Figure C2 Enclosure Layout and AC High-Voltage Physical Terminal Isolation ......... 108
```

---

## viii. List of Tables

```text
List of Tables

Table B1 Connections between PZEM-004T v3.0 Sensor and ESP32 Microcontroller ........ 104
Table B2 Connections between SSD1306 OLED Display and ESP32 Microcontroller ........ 104
Table B3 AC Mains Terminal Block and Current Transformer (CT) Wiring ............... 105
Table H1 Baseline Zeroing & Appliance Wattage Accuracy Test ........................ 139
Table H2a Recorded Telemetry Transmission Latency (per Wi-Fi Distance) ............. 139
Table H2b Telemetry Ingestion Failure Rate per Distance ............................ 139
Table H2c Telemetry Ingestion Latency Consistency & Coefficient of Variation ....... 140
Table H3 End-to-End WebSocket Telemetry Streaming Response Time .................... 140
Table H4 Data Logging Integrity Verification Table (Timestamps & Duplicate Check) .. 141
Table H5 Data Visualization & Dashboard Rendering Correctness Table ................ 141
```

---

## x. List of Notations

| Notation | Description |
|---|---|
| $V_{\text{RMS}}$ | Root-Mean-Square AC Voltage (Volts, nominal $220\text{V} \pm 10\%$, $60\text{Hz}$) |
| $I_{\text{RMS}}$ | Root-Mean-Square AC Line Current (Amperes, $0.00\text{--}100.00\text{A}$) |
| $P$ | Active Real Electrical Power (Watts, $W$) |
| $E$ | Cumulative Electrical Work / Energy Consumption (Kilowatt-hours, $kWh$) |
| $f$ | Mains Power Oscillation Frequency ($60.0\text{Hz}$) |
| $PF$ | Power Factor; ratio of real power ($W$) to apparent power ($VA$) |
| $P_{\text{baseline}}$ | Idle monitoring rig self-consumption ($1.8\text{W}\text{--}2.5\text{W}$) measured during zero-load testing |
| $P_{\text{corrected}}$ | Net appliance wattage calculated as $\max(0, P_{\text{raw}} - P_{\text{baseline}})$ |
| $\bar{x}$ | Arithmetic Mean of recorded experimental trial samples |
| $\sigma$ | Sample Standard Deviation measuring dispersion around the mean |
| $CV\%$ | Coefficient of Variation ($[\sigma / \bar{x}] \times 100\%$) expressing measurement stability |
| CT | Current Transformer; non-invasive inductive toroidal sensor clamped around AC live line |
| EEPROM | Electrically Erasable Programmable Read-Only Memory inside PZEM hardware |
| NILM | Non-Intrusive Load Monitoring; identifying appliance operation from power signatures |
| PIN | Dynamic 6-digit hardware pairing code generated on device startup |
| RLS | Row-Level Security policies restricting database operations by authenticated user UID |
| RPC | Remote Procedure Call; PostgreSQL stored procedure (`public.ingest_device_telemetry`) |
| TAM | Technology Acceptance Model; evaluating perceived usefulness and ease of use |
| UART | Universal Asynchronous Receiver-Transmitter; hardware serial link (GPIO 16/17) |

---

## xi. Executive Summary

Residential electricity consumers in the Philippines face escalating utility tariffs and chronic billing opacity. Conventional distribution utility meters report aggregate monthly kilowatt-hours without disclosing which individual household appliance caused sudden surges in consumption. This lack of appliance-level transparency hinders informed energy conservation and leaves homeowners vulnerable to unexpected monthly bill shocks. Commercial smart plugs attempt to address this gap, but typically rely on locked proprietary cloud ecosystems, prioritize remote relay switching over measurement accuracy, and neglect the idle energy consumed by the monitoring rig itself.

To resolve these challenges, this study designed, developed, and evaluated **WattWatch**, an IoT-based appliance energy-monitoring and awareness system. WattWatch combines research-grade sensing hardware with an open, resilient cloud backend and an accessible web dashboard. The edge device integrates an ESP32 microcontroller paired with a PZEM-004T v3.0 electrical sensor, sampling true-RMS voltage, current, active power, cumulative energy, mains frequency, and power factor. Crucially, the system introduces an automated **Hardware Baseline Subtraction** mechanism ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$), isolating the 1.8W–2.5W self-consumption of the monitoring rig from true appliance load.

To safeguard continuous operation during post-blackout power restoration when home Wi-Fi routers lag by several minutes, the ESP32 employs an **Autonomous Local Mode**. With an 8-second fast-boot timeout, the device bypasses captive portal lockups, monitors electrical parameters locally on a 0.96" SSD1306 OLED display, and preserves cumulative kilowatt-hours in the PZEM sensor's internal non-volatile EEPROM. Upon network recovery, non-blocking background reconnection synchronizes telemetry to a Supabase PostgreSQL backend via secure, SHA-256 hashed RPC ingestion (`public.ingest_device_telemetry`). An authenticated 24-hour hardware lease maintained by a client keep-alive heartbeat enables multi-device synchronization across smartphones, tablets, and desktop computers.

The user interface, developed with Next.js 15 (App Router, TypeScript) and Tailwind CSS, presents real-time data through persistent standby arc gauges, live sparklines, Non-Intrusive Load Monitoring (NILM) active appliance recognition within a $\pm 15\%$ tolerance band, and a multi-tier monthly household budget tracker (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$). Formal testing across 30 experimental trials demonstrated 100% data logging integrity, sub-second telemetry propagation ($CV = 3.12\%$), and 100% threshold accuracy. Compliance evaluation based on ISO 9126 software quality standards confirmed high functionality, reliability, usability, and maintainability. WattWatch demonstrates that accessible, calibrated appliance-level feedback empowers consumers to make data-driven energy decisions without requiring expensive whole-house smart grid retrofits.
