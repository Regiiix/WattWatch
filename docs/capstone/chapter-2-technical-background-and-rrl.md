# Chapter II: Review of Related Literature and Technical Background

**Project:** WattWatch | IoT Appliance Energy-Monitoring & Awareness System  
**Document Path:** `docs/capstone/chapter-2-technical-background-and-rrl.md`  
**Reference Model:** Saint Joseph College Approved BSIT Manuscript Template  

---

## 1. Technical Background

This section presents the technical foundation of the **WattWatch** system. It examines the technicality of the project, the existing situation regarding household energy monitoring, the drawbacks of current methods, the technologies utilized in developing and deploying the system, and how the proposed system operates in practice.

### 1.1 Technicality of the Project

The present approach to residential electricity management relies almost exclusively on monthly utility bills issued by distribution utilities (e.g., Meralco or rural electric cooperatives such as SOLECO). While electromechanical or advanced metering infrastructure (AMI) revenue meters accurately tally gross consumption across the entire residence, they operate as closed "black boxes." Consumers receive only a single aggregated kilowatt-hour ($kWh$) figure and a total monetary balance, with zero breakdown of how individual appliances contributed to the surge.

When a consumer attempts to monitor individual loads, they must either rely on manual nameplate estimates (which ignore actual operating conditions, duty cycles, and mechanical degradation) or purchase commercial smart plugs. However, commercial smart plugs are primarily designed as remote on/off relay switches rather than precision measurement devices; they operate within proprietary, locked vendor ecosystems, do not account for their own idle power consumption, and lack educational or research-grade calibration workflows.

**WattWatch** bridges this technological gap by combining embedded true-RMS electrical sensing, edge-level baseline zeroing, autonomous fault tolerance, secure cloud ingestion, and accessible web visualization. The system measures an individual extension-wire circuit, isolates the monitoring hardware's idle draw ($1.8\text{--}2.5\text{W}$), continuously syncs telemetry over Supabase Realtime WebSockets, identifies active loads using Non-Intrusive Load Monitoring (NILM) matching ($\pm 15\%$), and tracks monthly household spending against user-defined budget tiers.

### 1.2 Drawbacks of Current Methods

The conventional approach to residential electrical monitoring suffers from multiple limitations:
1. **Gross Consumption Opacity**: Utility meters report only whole-house totals. Homeowners cannot pinpoint which appliance caused sudden bill spikes.
2. **Delayed Feedback Loop**: Traditional billing provides information weeks after consumption occurred, preventing timely habit modification.
3. **Proprietary Vendor Lock-in**: Commercial smart plugs require third-party mobile apps and proprietary clouds that do not expose raw data or support custom mathematical modeling.
4. **Neglect of Monitoring Rig Self-Consumption**: Existing plug meters do not subtract their own internal power supplies, causing substantial relative error ($15\%\text{--}50\%+$) when measuring small appliances under $20\text{W}$.
5. **Vulnerability to Post-Blackout Router Lag**: Many IoT devices crash or lock in captive portals when booting after a blackout before the home Wi-Fi router restores service.
6. **No Contextual Budget Alerts**: Utility meters cannot warn users when real-time consumption trends will breach monthly spending targets.

### 1.3 Details of Technology to be Used

#### 1.3.1 Hardware Components
* **ESP32 Microcontroller (NodeMCU ESP-WROOM-32)**: Serves as the primary edge controller, featuring a dual-core Xtensa 32-bit LX6 microprocessor, integrated 2.4GHz 802.11 b/g/n Wi-Fi, hardware UART serial ports (`Serial2`), and non-volatile flash storage.
* **PZEM-004T v3.0 AC Metering Sensor**: Dedicated digital energy-metering IC equipped with an external 100A current transformer (CT) coil. Samples true-RMS voltage ($80\text{--}260\text{V AC}$), current ($0\text{--}100\text{A}$), active power ($0\text{--}23\text{kW}$), energy ($0\text{--}9999\text{kWh}$), mains frequency ($45\text{--}65\text{Hz}$), and power factor ($0.00\text{--}1.00$). Contains internal non-volatile EEPROM for independent cumulative energy counting.
* **SSD1306 0.96" OLED Display**: $128 \times 64$ monochrome I2C screen providing immediate physical feedback at the device, displaying live metrics and dynamic 6-digit pairing PINs.
* **Isolated 5V / 2A AC-DC Power Supply**: High-quality isolated step-down power converter providing clean DC power to the ESP32 and OLED while ensuring galvanic isolation from AC mains.
* **Safety Enclosure & Terminal Blocks**: Flame-retardant electrical junction box housing all electronics, keeping high-voltage AC lines completely isolated behind screw terminals and strain-relieved cable glands.

#### 1.3.2 Software Components
* **Embedded Firmware (Arduino C++)**: Implements an asynchronous non-blocking state machine with an 8-second fast Wi-Fi timeout for instant local fallback, zero-heap-fragmentation buffers, and persistent EEPROM energy storage.
* **Supabase Cloud Backend (PostgreSQL)**: Manages secure device ingestion via remote procedure calls (`public.ingest_device_telemetry`), enforces Row-Level Security (RLS) policies, and broadcasts live telemetry feeds via Supabase Realtime WebSockets.
* **Next.js 15 Web Application (React, App Router, TypeScript)**: Provides a modern, responsive user interface featuring persistent standby arc gauges (Active, Apparent, Reactive Power), a telemetry freshness watchdog, interactive appliance calibration modals, and printable PDF summaries.
* **Tailwind CSS & Lucide Icons**: Implements a clean, accessible design system conforming to WCAG 2.1 AA contrast standards and mobile-first responsive viewports.

### 1.4 How the Project Will Work

The WattWatch workflow follows four integrated operational stages:
1. **Device Deployment & Fast-Boot**: The user plugs the WattWatch rig into a 220V AC wall outlet. On startup, the ESP32 attempts a fast 8-second Wi-Fi connection. If connected, it generates a single-use 6-digit pairing PIN on the OLED display; if the router is offline, it enters local mode immediately, continuously rendering Volts, Amps, Watts, and cumulative kWh on-screen.
2. **Secure Pairing & 24-Hour Leasing**: The user opens the web dashboard, inputs the 6-digit PIN, and establishes an active 24-hour renewable hardware lease. The web dashboard issues periodic keep-alive heartbeats to maintain continuous data ingestion.
3. **Preflight Baseline Zeroing**: Before measuring an appliance, the user runs a 10-second zero-load baseline test. The dashboard records the idle power drawn by the monitoring rig ($P_{\text{baseline}} \approx 1.8\text{--}2.5\text{W}$) and persists it in `public.user_settings`.
4. **Appliance Calibration & NILM Monitoring**: When an appliance is plugged into the monitored socket, the system subtracts the baseline in real time ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$). The user saves the appliance profile into their cloud inventory. Subsequent live telemetry is matched against saved profiles using NILM active power recognition ($\pm 15\%$), and cumulative monthly usage is evaluated against user-configured budget limits.

### 1.5 Benefits of the System

* **Granular Transparency**: Exposes the exact power and projected cost of individual appliances.
* **Hardware Self-Consumption Elimination**: Eliminates idle monitoring bias for accurate micro-load measurement.
* **Resilient Edge Autonomy**: Zero data loss during power outages and router lag.
* **Long-Duration Stability**: 24-hour renewable lease with keep-alive heartbeat enables overnight testing.
* **Proactive Bill Shock Prevention**: Multi-tier budget alerts warn users before spending limits are exceeded.
* **Multi-Device Accessibility**: Cloud-synced responsive interface works seamlessly across smartphones, tablets, and computers.
* **Evidence-Based Reporting**: Generates formatted print/PDF summaries for household auditing or capstone defense.

---

## 2. Review of Related Literature

### 2.1 Smart Energy Monitoring Architectures
Modern smart energy monitoring combines sensors, embedded processors, and communication networks to provide accessible telemetry. Studies emphasize that visibility into consumption trends is the primary prerequisite for voluntary energy conservation (Darby, 2006). Conventional systems, however, often rely on centralized utility smart meters, which aggregate entire homes and obscure granular end-use information. Research by Khan et al. (2020) demonstrated that microcontroller-based IoT energy monitors significantly enhance user awareness by displaying real-time power metrics directly at the point of consumption.

### 2.2 Non-Intrusive Load Monitoring (NILM)
First conceptualized by Hart (1992), NILM disaggregates composite electrical signals into distinct appliance signatures without installing individual sensors on every wire. While industrial NILM utilizes complex machine learning algorithms requiring high-frequency harmonic sampling, residential awareness tools can effectively utilize parametric active power bands ($\pm 15\%$) to identify discrete active appliances during dedicated test intervals (Kelly & Knottenbelt, 2015).

### 2.3 Edge Computing and IoT Fault Tolerance
In developing nations and rural communities, power grid instability and intermittent connectivity frequently interrupt IoT systems. Edge computing architectures emphasize delegating critical sensing and local feedback to microcontrollers (Shi et al., 2016). By decoupling local sensor acquisition from cloud delivery, edge devices can maintain autonomous operation during connectivity dropouts, ensuring that physical energy accumulation is never lost during network blackouts.

### 2.4 Technology Acceptance and Behavioral Feedback
Information feedback alone does not guarantee conservation; users must find the monitoring system understandable and intuitive. Under Davis's (1989) Technology Acceptance Model (TAM), perceived ease of use and perceived usefulness dictate adoption. Research demonstrates that presenting electricity in familiar currency units (e.g., Philippine Pesos per month) rather than raw scientific units (Watts or kilowatt-hours) dramatically improves consumer decision-making and reduces household energy waste (Armel et al., 2013).

---

## 3. Presentation of Systems and their Components (Comparative Synthesis Table)

| System / Study | Sensor & Unit | Controller | Communication | Baseline Correction | User Interface | Limitations Identified |
|---|---|---|---|---|---|---|
| **Commercial Smart Plug** *(e.g., Sonoff S31 / Tuya)* | Shunt resistor IC | ESP8266 / Tuya SoC | Wi-Fi (Proprietary Cloud) | None (Ignores rig self-draw) | Vendor smartphone application | Locked ecosystem, no raw data export, ignores 1.5W–3W self-consumption, cloud timeout. |
| **OpenEnergyMonitor (EmonTx)** *(Lea & Meggers, 2014)* | CT clamp + AC-AC adapter | ATmega328P / RFM69 | RF 433/868MHz to gateway | Manual software offset | Local web dashboard (emonCMS) | Requires dedicated local base station gateway; complex multi-module assembly; no physical OLED at socket. |
| **PZEM-004T + ESP8266 Monitor** *(Khan et al., 2020)* | PZEM-004T v2.0 CT coil | ESP8266 single-core | Wi-Fi 2.4GHz HTTP GET | None (Raw sensor reading) | ThingSpeak / Blynk cloud widgets | High cloud latency (15s minimum), no baseline subtraction, no NILM signature matching, no pairing lease. |
| **Arduino ACS712 Prototype** *(Suresh et al., 2019)* | ACS712 Hall-effect sensor | Arduino Uno | USB Serial connection | Manual zero offset in code | 16x2 LCD Character Display | Hall sensors suffer thermal drift and low AC resolution; tethered to USB; no cloud sync or budgeting. |
| **Whole-Home Panel Monitor** *(e.g., Sense / Emporia)* | Dual whole-panel CT clamps | Custom DSP/ASIC processor | Wi-Fi 2.4GHz | None (Whole-panel sum) | Proprietary smartphone app | Expensive ($150–$300); hazardous main panel installation; cannot isolate individual extension cord appliances. |
| **WattWatch (Proposed System)** | **PZEM-004T v3.0 True-RMS CT** | **ESP32 Dual-Core (NodeMCU)** | **Wi-Fi + HTTPS RPC + WebSockets** | **Automated Zero-Load Subtraction ($P_{\text{corrected}}$)** | **SSD1306 OLED + Next.js 15 Web Dashboard** | Single monitored circuit at a time; user-entered tariff assumptions; 220V AC safety isolation. |

---

## 4. Synthesis & Research Contribution

The reviewed literature establishes that while both commercial smart plugs and academic Arduino power meters exist, they exhibit critical limitations:
1. Academic prototypes frequently employ noisy Hall-effect sensors (e.g., ACS712) with limited precision and tethered displays.
2. Commercial solutions prioritize remote on/off relay switching while locking data behind proprietary cloud apps.
3. Neither category compensates for the internal power drawn by the monitoring hardware itself, leading to significant relative error when auditing low-wattage loads.

**WattWatch** resolves these deficiencies by implementing true-RMS transformer sensing, automated baseline zeroing, autonomous post-blackout local mode, and open cloud database synchronization with multi-device web visualization.
