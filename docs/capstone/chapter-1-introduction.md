# CHAPTER I: INTRODUCTION

## Institutional Affiliation
* **Institution**: Saint Joseph College
* **College**: College of Computer Studies
* **Program**: Bachelor of Science in Information Technology (BSIT)
* **Project Title**: **WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System**
* **Target Audience**: Residential Consumers, Homeowners, Energy-Conscious Tenants, and Academic Evaluators

---

## 1.1 Introduction

Electrical energy is the indispensable lifeblood of the modern residential household, driving essential services including climate control, refrigeration, food preservation, lighting, entertainment, and digital telecommunications. In the Philippines, residential consumers confront some of the most burdensome electricity tariffs in Southeast Asia, with retail utility rates frequently fluctuating between ₱11.00 and ₱15.00+ per kilowatt-hour ($kWh$). Driven by imported fossil fuel dependencies, transmission grid constraints, and fluctuating generation charges passed down by regional distribution utilities (such as the Southern Leyte Electric Cooperative [SOLECO] and the Manila Electric Company [Meralco]), household electricity expenditures represent a disproportionate fraction of average family income.

Despite the critical financial burden imposed by monthly electric bills, household electricity consumption management remains overwhelmingly **reactive**. Under standard operating procedures, residential consumers learn of their cumulative monthly energy usage only upon receiving a physical or electronic utility bill weeks after the power has already been consumed. By the time a household discovers a sudden budgetary surge, the underlying operational inefficiencies—such as an unnoticed refrigerant leak in a refrigerator, an unattended electric water heater, or continuous standby "vampire" power drawn by consumer electronics—have already inflicted irreversible economic cost.

Traditional utility revenue meters installed at the service entrance (whether legacy electromechanical induction disc meters or modern Advanced Metering Infrastructure [AMI] digital meters) are strictly designed to serve distribution utilities. They operate as closed "black boxes," recording aggregate kilowatt-hours across all household branch circuits simultaneously. These revenue meters provide zero visibility into how individual appliances contribute to the total monthly sum. Consequently, consumers are left in an informational vacuum: they cannot determine whether their bill increased due to heightened air conditioner runtime during dry season heatwaves, an inefficient washing machine motor, or high-draw kitchen appliances.

Commercial off-the-shelf "smart plugs" available in retail markets attempt to address this challenge at the single-socket level. However, commercial alternatives suffer from severe systemic limitations:
1. They are primarily designed as remote on/off relay switches rather than dedicated measurement or educational auditing instruments.
2. They operate within proprietary, closed-vendor cloud silos (e.g., Tuya, Smart Life, Sonoff), preventing automated multi-appliance synthesis or custom tariff parameterization.
3. They fail to compensate for the idle baseline electrical self-consumption of their internal microcontrollers, power supplies, and Wi-Fi radios ($P_{\text{baseline}} \approx 0.8\text{W}$ to $2.5\text{W}$), introducing substantial relative measurement error (+15% to +40%) when auditing low-power appliances such as phone chargers, LED nightlights, and standby consumer electronics.
4. They lack actionable Non-Intrusive Load Monitoring (NILM) appliance signature matching, multi-appliance synergy combination calculators, and proactive monthly household budget ceiling warnings.

To resolve this informational deficit, this capstone study presents **WattWatch**, an Internet of Things (IoT) appliance-level electrical energy monitoring and consumption awareness system engineered specifically for standard single-phase 220V/60Hz AC residential branch circuits. By coupling an ESP32 microcontroller with a high-precision PZEM-004T v3.0 true-RMS sensor module, optically isolating high-voltage circuitry, executing automated zero-load baseline subtraction, synchronizing telemetry securely to a Supabase PostgreSQL cloud backend under strict Row-Level Security (RLS), and rendering real-time analytics on a responsive Next.js 15 web application, WattWatch delivers an accessible, transparent, and educational electrical auditing platform for Filipino households.

---

## 1.2 Purpose and Description

The primary purpose of **WattWatch** is to demystify household electrical consumption by transforming abstract physical electrical measurements (Volts, Amperes, Watts, Hertz, Power Factor) into actionable, comprehensible economic and operational indicators (daily pesos, monthly kilowatt-hours, budget percentage ceilings, and multi-appliance synergy tips) directly attributable to specific household appliances. The system bridges edge embedded computing and modern web technologies to create an end-to-end appliance auditing ecosystem.

### Key Capabilities of the System

1. **Precision True-RMS AC Electrical Sensing**: Non-invasively samples AC line voltage ($80\text{--}260\text{V AC}$), load current ($0\text{--}100\text{A}$), instantaneous active power ($0\text{--}23\text{kW}$), cumulative active energy ($0\text{--}9999\text{kWh}$), mains frequency ($45\text{--}65\text{Hz}$), and power factor ($0.00\text{--}1.00$) at $1\text{ Hz}$ sampling intervals via a PZEM-004T v3.0 true-RMS processor.
2. **Automated Preflight Baseline Subtraction**: Isolates the quiescent self-consumption of the monitoring hardware ($P_{\text{baseline}} \approx 0.8\text{W}$) using a zero-load calibration routine, computing true net appliance draw through $P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$ to eliminate phantom measurement skew.
3. **Resilient Edge Computing & Autonomous Local Fallback**: Implements an 8-second fast boot Wi-Fi timeout. If the residential wireless router is offline or unreachable, the ESP32 automatically enters an autonomous fallback state, retaining cumulative energy in non-volatile PZEM EEPROM and rendering real-time Volts, Amps, Watts, and kWh on a local 16x2 I2C LCD / 0.96" OLED display.
4. **Cryptographic Telemetry Ingestion & 24-Hour Hardware Leasing**: Employs secure PostgreSQL remote procedure calls (`public.ingest_device_telemetry`) under strict Row-Level Security (RLS) policies. Devices are provisioned via dynamic 6-digit pairing PINs and enforce a renewable 24-hour hardware lease, preventing unauthorized device hijacking or stale cloud feeds.
5. **Modern Next.js 15 Multi-Tab Web Application**: Built on Next.js 15 App Router, React 19, and TypeScript, providing an accessible 4-tab user experience:
   - **Overview Tab**: Live telemetry gauges (Active, Apparent, and Reactive Power), instantaneous burn rate (₱/hr), real-time status badges, 24-hour lease countdown, and smart combo energy-saving recommendations.
   - **My Appliances Tab**: Calibrated appliance inventory featuring a locked-height 5-row zero-CLS pagination table, inline 0.5-hour daily runtime adjustment steppers, and a multi-select bulk deletion modal with red affirmative actions.
   - **Live Smart Plug Tab**: Live appliance monitoring mode with automated offline status detection, lease expiration warnings, and real-time sparkline power waveforms.
   - **Energy Analysis & Billing Tab**: Configurable retail electricity tariffs (₱/kWh), monthly household budget tracking with progressive 3-tier warnings (Emerald $<80\%$, Amber $80\text{--}100\%$, Red $>100\%$), hardware overload alerts (1500W caution, 2000W critical breaker limit), and formatted executive audit dispatches.
6. **Smart Combo Synergy & Vampire Draw Analytics**: Analyzes concurrent appliance combinations (e.g., dual charger standby loads, concurrent cooling appliances) to identify vampire standby draw and calculate monetary savings achievable by shifting operating schedules or unplugging idle devices.
7. **Comprehensive Anti-Revenue Billing Architecture**: Explicitly acts as an appliance-level awareness and sub-metering decision-support system, deliberately differentiating itself from official utility billing meters while empowering users with granular behavioral auditing tools.

---

## 1.3 Objectives of the Study

### 1.3.1 General / Main Objective
The general objective of this capstone study is to **design, develop, and evaluate WattWatch: an IoT-based appliance-level electrical energy monitoring and consumption awareness system** that provides accurate true-RMS AC sensing, automated zero-load baseline subtraction, secure cloud telemetry ingestion, and interactive economic analytics to empower residential consumers in making informed energy conservation decisions.

### 1.3.2 Specific Objectives
To fulfill the main objective, the following specific objectives were pursued:
1. **Hardware Engineering**: Design and fabricate an optically isolated edge-sensing rig comprising an ESP32 microcontroller, a PZEM-004T v3.0 sensor module with a split-core current transformer (CT), a 5V/2A isolated power supply, and a local I2C display housed within a flame-retardant electrical enclosure.
2. **Firmware & Baseline Calibration**: Implement a robust FreeRTOS/Arduino C++ firmware state machine featuring an 8-second fast Wi-Fi connection timeout, persistent non-volatile EEPROM cumulative energy retention, and an automated preflight calibration routine that subtracts the ~0.8W quiescent controller draw ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$).
3. **Cloud Backend & Security**: Architect a scalable cloud backend on Supabase PostgreSQL incorporating Row-Level Security (RLS) policies, atomic RPC telemetry ingestion (`public.ingest_device_telemetry`), dynamic 6-digit PIN hardware pairing, and a 24-hour cryptographic device lease system.
4. **Web Application & UI/UX Development**: Construct a responsive, mobile-first web dashboard using Next.js 15 (App Router, TypeScript, Tailwind CSS / clean CSS classes) featuring:
   - Persistent standby SVG arc gauges (Active, Apparent, and Reactive Power).
   - Zero-CLS locked-height 5-row paginated table with inline 0.5-hour runtime adjustment steppers.
   - Multi-select bulk appliance deletion modal with accessible Lucide iconography and red affirmative action styling.
   - Live smart plug offline detection banners and diagnostic toasts.
   - Multi-tier monthly household budget tracking and hardware capacity warnings (1500W / 2000W).
   - Printable executive energy audit summaries.
5. **Experimental Validation**: Empirically evaluate the measurement accuracy, ingestion latency, and packet reliability of the WattWatch prototype against a calibrated digital reference power meter across resistive, inductive, and low-power standby electrical loads.
6. **Software Quality Evaluation**: Assess the developed web system and edge architecture according to the **ISO 9126 Software Quality Model** across Functionality, Reliability, Usability, Efficiency, Maintainability, and Portability through structured surveys of target homeowners and IT professionals.
7. **Implementation Planning**: Formulate a comprehensive operational deployment and maintenance plan (Appendix I) ensuring long-term hardware safety, seasonal utility tariff re-calibration, and end-user onboarding.

---

## 1.4 Scope and Limitations

### 1.4.1 Scope of the Study
The study encompasses the following technical, operational, and architectural domains:
* **Electrical Environment**: Single-phase alternating current (AC) residential branch circuits operating at nominal $220\text{V AC} \pm 10\%$ and $60\text{ Hz}$ grid frequency (the standard residential electrical specification across the Philippines).
* **Appliance Under Test**: Direct plug-in household appliances connected via a standard 3-prong grounded extension cord monitored by the WattWatch rig, accommodating loads up to $20\text{A}$ RMS and continuous active power up to $4,400\text{W}$ (with software alert thresholds set at 1500W caution and 2000W critical).
* **Measured Parameters**: True-RMS Voltage ($V$), True-RMS Current ($I$), Instantaneous Active Power ($P$), Apparent Power ($S$), Reactive Power ($Q$), Cumulative Active Energy ($E$), Power Factor ($PF$), and Grid Frequency ($f$).
* **Baseline Compensation**: Algorithmic subtraction of the rig's idle self-consumption ($P_{\text{baseline}} \approx 0.8\text{W}$ to $2.5\text{W}$), verified through zero-load preflight calibration.
* **Network & Cloud Architecture**: Local 2.4GHz Wi-Fi (802.11 b/g/n) edge transmission, HTTPS REST ingestion, Supabase PostgreSQL with Row-Level Security, and Supabase Realtime WebSockets for sub-second dashboard telemetry broadcast.
* **Target Users**: Filipino residential consumers, household decision-makers, apartment tenants, and university students seeking granular insight into domestic appliance electricity costs.

### 1.4.2 Limitations of the Study
To establish clear scientific and operational boundaries, the following delimitations apply:
* **Anti-Revenue Billing Delimitation**: The WattWatch system is strictly an appliance-level monitoring, sub-metering, and behavioral awareness tool. It is **not** an official utility revenue meter, does not possess legal utility revenue metrology certification (e.g., ERC-approved revenue seal), and does **not** claim to replace or replicate the official monthly utility invoice issued by distribution utilities (SOLECO/Meralco).
* **Single Branch Extension Monitoring**: The prototype is configured to monitor individual appliances or appliance combinations plugged into its monitored extension receptacle. It does not monitor the entire residential distribution panel simultaneously across multiple branch circuits.
* **Three-Phase and DC Inapplicability**: The hardware and sensor firmware are designed exclusively for single-phase AC circuits and cannot be deployed on three-phase industrial grids or DC microgrid systems.
* **Network Dependency for Cloud Features**: While the ESP32 continues autonomous local monitoring, EEPROM energy accumulation, and local LCD display during internet dropouts, remote dashboard synchronization and real-time push alerts require an active 2.4GHz Wi-Fi connection with internet access.
* **No Automated Load Shedding**: The current system provides visual threshold alerts, audio-visual banners, and recommendations; it does not contain motorized circuit breakers or high-current mechanical contactors to automatically sever power to an overloaded appliance.

---

## 1.5 Theoretical Framework

The development and evaluation of WattWatch are grounded in four complementary theoretical pillars:

```mermaid
flowchart TD
    subgraph TF["Theoretical Foundations of WattWatch"]
        T1["Energy Consumption Awareness Theory\n(Darby, 2006)"]
        T2["Technology Acceptance Model - TAM\n(Davis, 1989)"]
        T3["Ohm's Law & AC Power Triangle Theory\n(Steinmetz / IEC 62053)"]
        T4["Real-Time Systems & Automation Theory\n(Guru99 / FreeRTOS)"]
    end
    T1 --> SYS["WattWatch System Architecture"]
    T2 --> SYS
    T3 --> SYS
    T4 --> SYS
```

1. **Energy Consumption Awareness Theory (Darby, 2006)**:
   Darby established that providing direct, real-time feedback regarding energy consumption leads to an immediate $5\text{--}15\%$ reduction in household electricity usage. Traditional monthly bills provide only delayed indirect feedback, which fails to associate costs with specific daily actions. WattWatch operationalizes Darby’s theory by providing granular, appliance-level real-time cost feedback, transforming abstract kilowatt-hours into immediate financial figures.

2. **Technology Acceptance Model (TAM) (Davis, 1989)**:
   TAM posits that user adoption of a technological innovation is governed by Perceived Usefulness (PU) and Perceived Ease of Use (PEOU). WattWatch enhances PEOU through an intuitive Next.js 15 dashboard, 5-row locked-height zero-CLS tables, and dynamic 6-digit PIN pairing, while maximizing PU by computing exact monthly savings forecasts and multi-appliance combo recommendations.

3. **Ohm's Law and AC Power Triangle Theory (Steinmetz / IEC 62053)**:
   In alternating current circuits, total power comprises active power ($P$, measured in Watts), reactive power ($Q$, measured in Volt-Amperes Reactive), and apparent power ($S$, measured in Volt-Amperes), governed by the geometric relationship:
   $$S = V_{\text{RMS}} \times I_{\text{RMS}}$$
   $$P = S \times \cos(\theta) = V_{\text{RMS}} \times I_{\text{RMS}} \times PF$$
   $$Q = \sqrt{S^2 - P^2}$$
   WattWatch utilizes the PZEM-004T dedicated analog front-end to sample instantaneous voltage and current waveforms simultaneously, integrating true active power over time to prevent errors caused by non-linear loads and low power factor appliances.

4. **Real-Time Systems and Edge Automation Theory**:
   Modern distributed IoT architectures require robust edge autonomy to ensure fault tolerance. Grounded in non-blocking event-driven programming, WattWatch utilizes an asynchronous FreeRTOS state machine on the dual-core ESP32, decoupling physical sampling from network transmission to guarantee zero measurement interruption during router disconnects.

---

## 1.6 Conceptual Framework

The conceptual architecture of WattWatch is modeled using the **Input-Process-Output (IPO)** paradigm, illustrating the transformation of physical electrical quantities and user parameters into actionable awareness outputs:

```mermaid
flowchart LR
    subgraph INPUT["INPUT"]
        direction TB
        I1["Raw Current & Voltage Signals\n(PZEM-004T v3.0 True-RMS Sensor)"]
        I2["Baseline Hardware Quiescent Draw\n(ESP32 + Rig ~0.8W Baseline)"]
        I3["User Inputs & Utility Rates\n(Tariff Rate ₱/kWh, Daily Hours)"]
        I4["Safety & Budget Ceilings\n(1500W/2000W, Monthly Budget Cap)"]
        I_Ref["Theoretical Underpinning:\nAC Power Triangle & Sensor Physics"]
    end

    subgraph PROCESS["PROCESS"]
        direction TB
        P1["Sensor Sampling & UART Ingestion (1 Hz)"]
        P2["Zero-Load Baseline Subtraction\nP_corrected = max(0, P_raw - P_base)"]
        P3["EEPROM Kilowatt-Hour Integration"]
        P4["Supabase RPC Telemetry Ingestion & 24h Lease"]
        P5["Next.js Cost Forecasting & Combo Analytics"]
        P6["Threshold & Overload Breach Evaluation"]
        P_Ref["Methodological Underpinning:\nIncremental Model & Secure Cloud Ingestion"]
    end

    subgraph OUTPUT["OUTPUT"]
        direction TB
        O1["Persistent Standby SVG Arc Gauges (W, VA, VAR)"]
        O2["5-Row Locked-Height Paginated Inventory"]
        O3["Multi-Tier Monthly Budget Warning Banners"]
        O4["Live Smart Plug Offline Status & Lease Alerts"]
        O5["Vampire Load & Combo Energy-Saving Tips"]
        O6["Print-Ready Executive Energy Audit Dispatches"]
        O_Ref["Outcome Underpinning:\nEnergy Awareness Theory & ISO 9126 Standards"]
    end

    INPUT ==> PROCESS
    PROCESS ==> OUTPUT
```

*Figure 1.1: Conceptual Framework of WattWatch utilizing the Input-Process-Output (IPO) Model.*  
*(Detailed vector diagram: [conceptual-framework.svg](../Capstone%20Diagrams/conceptual-framework.svg))*

### Detailed Narrative of Conceptual Components

1. **INPUT**:
   - **Physical AC Electrical Signals**: True-RMS Voltage ($V_{\text{RMS}}$), line current ($I_{\text{RMS}}$), active power ($P$), cumulative active energy ($E$), power factor ($PF$), and mains frequency ($f$) sampled non-invasively through the PZEM-004T v3.0 current transformer.
   - **Monitoring Rig Self-Consumption Baseline**: The measured idle draw of the ESP32, power supply, and display ($P_{\text{baseline}} \approx 0.8\text{W}$), captured during zero-load calibration.
   - **User Settings & Tariffs**: User-configured electricity retail rates in Philippine Pesos (₱/kWh), projected daily operating hours ($t_{\text{daily}}$), and appliance identification names.
   - **Threshold Parameters**: Maximum power limits (1500W caution, 2000W critical breaker limit), monthly household budget ceiling in Pesos, and dynamic 6-digit hardware pairing keys.

2. **PROCESS**:
   - **Edge Acquisition & Baseline Subtraction**: Non-blocking UART polling at 9600 baud, real-time noise filtering, and baseline subtraction to compute true net appliance power.
   - **Energy Accumulation & Storage**: Non-volatile hardware EEPROM integration, maintaining total kilowatt-hours through power interruptions.
   - **Secure Cloud Ingestion**: Authentication via device API keys, verification of renewable 24-hour hardware leases, and atomic row insertion via PostgreSQL RPC (`public.ingest_device_telemetry`).
   - **Web Analytics & Evaluation**: Real-time WebSocket distribution to Next.js clients, 30-day standardized cost forecasting ($E_{\text{mo}} = P_{\text{net}} \times t_{\text{daily}} \times 30 / 1000$), multi-appliance combo synergy analysis, and threshold comparisons against safety limits.

3. **OUTPUT**:
   - **Real-Time Visualizations**: Responsive SVG arc gauges, live power waveforms, active appliance status pills, and 24-hour lease countdown timers.
   - **Zero-CLS Appliance Inventory**: A locked-height 5-row paginated table with inline 0.5-hour runtime steppers and a multi-select bulk deletion modal.
   - **Actionable Threshold Alerts**: Color-coded monthly budget banners (Emerald, Amber, Red Alert), live smart plug offline alert banners, and hardware overload warnings.
   - **Executive Reports**: Formatted, print-ready energy audit reports breaking down appliance cost contributions for household decision-makers.
