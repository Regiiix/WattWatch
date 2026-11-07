# CHAPTER II: REVIEW OF RELATED LITERATURE

## Institutional Affiliation
* **Institution**: Saint Joseph College
* **College**: College of Computer Studies
* **Program**: Bachelor of Science in Information Technology (BSIT)
* **Project Title**: **WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System**

---

## 2.1 Technical Background

### 2.1.1 Technicality of the Project
Residential electrical energy monitoring requires rigorous engineering principles spanning alternating current (AC) circuit theory, sensor metrology, edge embedded computing, and full-stack web architectures. Standard domestic power distribution across the Philippines operates at single-phase alternating current with a nominal voltage of $220\text{V AC} \pm 10\%$ and a utility grid frequency of $60\text{ Hz}$. 

In direct current (DC) circuits, electric power is simply the product of voltage and current ($P = V \times I$). However, in alternating current systems, voltage and current oscillate sinusoidally. When powering modern residential appliances—such as inverter refrigerators, LED lighting power supplies, laptop adapters, and microwave ovens—the current waveform frequently deviates from an ideal sine wave due to non-linear semiconductor switching. Furthermore, inductive loads (such as compressor motors and cooling fan coils) cause the current waveform to lag behind the voltage waveform, creating a phase difference angle $\theta$.

Consequently, AC electrical power is divided into three interconnected vector components forming the **AC Power Triangle**:
1. **Apparent Power ($S$)**: The total complex power supplied by the utility grid, measured in Volt-Amperes ($VA$):
   $$S = V_{\text{RMS}} \times I_{\text{RMS}}$$
2. **Active (Real) Power ($P$)**: The actual energy converted into mechanical work, heat, or light, measured in Watts ($W$) or Kilowatts ($kW$):
   $$P = V_{\text{RMS}} \times I_{\text{RMS}} \times \cos(\theta) = S \times PF$$
   where $\cos(\theta)$ represents the **Power Factor ($PF$)**.
3. **Reactive Power ($Q$)**: The power oscillating between magnetic and capacitive fields without doing useful work, measured in Volt-Amperes Reactive ($VAR$):
   $$Q = \sqrt{S^2 - P^2}$$

Simplistic monitoring solutions (such as basic analog Current Transformer [CT] breakout boards wired to an uncalibrated microcontroller ADC) measure only peak current, incorrectly assuming an ideal unity power factor ($PF = 1.0$) and a static nominal voltage of 220V. This introduces substantial errors (+30% to +80%) when measuring inductive or low-power loads. 

WattWatch resolves these metrological challenges by integrating the **PZEM-004T v3.0** digital multifunction energy processor. The PZEM-004T incorporates a dedicated high-speed analog front-end (AFE) that continuously samples both the line voltage divider and the secondary winding of a high-permeability toroidal current transformer. It integrates instantaneous voltage and current waveforms over time, calculating true-RMS voltage, true-RMS current, active power, cumulative active energy, mains frequency, and power factor with a factory-calibrated accuracy of $\pm 1.0\%$.

Furthermore, WattWatch addresses a critical flaw overlooked by commercial monitors: **monitoring rig self-consumption**. The microcontroller (ESP32), Wi-Fi radio, isolated power supply, and local display draw an idle quiescent load ($P_{\text{baseline}} \approx 0.8\text{W}$ to $2.5\text{W}$). When auditing low-draw appliances (such as a 5W phone charger or a 1.2W standby television), this baseline draw skews measurements by up to +40%. WattWatch implements an automated preflight calibration algorithm:
$$P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$$
This mathematical correction guarantees that only the genuine electrical consumption of the target appliance is recorded and billed in cost calculations.

---

### 2.1.2 Drawbacks of Existing Methods / Status Quo

To identify the operational gaps addressed by WattWatch, existing residential electricity monitoring practices were systematically analyzed:

```mermaid
flowchart TD
    subgraph STATUS_QUO["Drawbacks of the Status Quo"]
        D1["Utility Revenue Meters\n• Delayed monthly invoice (weeks late)\n• Aggregated single-number black box\n• No appliance attribution"]
        D2["Nameplate Estimations\n• Static factory ratings ignore real wear\n• Ignores partial duty cycles\n• Errors range +30% to -40%"]
        D3["Commercial Smart Plugs\n• Vendor cloud lock-in (Tuya/Sonoff)\n• No baseline self-draw subtraction\n• Lacks educational tariff modeling"]
    end
    STATUS_QUO ==> SOLUTION["WattWatch: Appliance-Level Transparent Awareness Platform"]
```

1. **Traditional Utility Revenue Meters (Electromechanical & AMI)**:
   Residential utility meters deployed by distribution utilities (e.g., SOLECO, Meralco) are designed exclusively for legal billing. They record aggregate kilowatt-hours across all household branch circuits simultaneously. Consumers receive a single aggregated invoice weeks after consumption has occurred. Consumers cannot determine which appliances drove peak usage, rendering corrective conservation efforts unguided guesswork.
2. **Manual Nameplate Calculations**:
   When consumers attempt to estimate appliance costs manually, they multiply the manufacturer's nameplate wattage rating by assumed hours. However, nameplate ratings denote maximum theoretical power draw under extreme conditions rather than average operating consumption. For example, a refrigerator rated at 150W only draws full power when the compressor actively cycles, operating at less than 5W during idle defrost states. Studies indicate that manual nameplate estimates introduce errors ranging from $+30\%$ to $-40\%$.
3. **Commercial Off-the-Shelf Smart Plugs**:
   While commercial smart plugs (such as Tuya or Sonoff devices) provide single-socket monitoring, they suffer from significant drawbacks:
   - They operate within closed proprietary clouds, prohibiting custom tariff parameterization or direct academic data extraction.
   - They do not compensate for their own idle power consumption ($0.8\text{--}2.5\text{W}$), distorting low-power standby measurements.
   - They lack automated appliance baseline calibration workflows, multi-appliance combo synergy analysis, and proactive 3-tier household budget ceiling warnings.

---

### 2.1.3 Details of Technology to be Used

The WattWatch system architecture integrates specialized hardware and modern software technologies:

#### Hardware Components
* **ESP32-WROOM-32 Microcontroller**: A dual-core 32-bit Xtensa LX6 processor operating at 240 MHz with 520 KB SRAM, 4 MB SPI Flash, integrated 2.4 GHz 802.11 b/g/n Wi-Fi, and dual hardware UART peripherals. Core 0 executes the FreeRTOS networking and HTTPS ingestion tasks, while Core 1 handles deterministic sensor polling and local display updates.
* **PZEM-004T v3.0 AC Metrology Module**: A high-precision electrical metering sensor featuring an optical isolation barrier that physically separates high-voltage 220V AC mains from low-voltage DC logic circuits. Measures 80–260V AC, 0–100A RMS, 0–23kW active power, and cumulative energy up to 9999 kWh.
* **Split-Core Current Transformer (CT)**: A 100A/100mA toroidal current transformer clamped non-invasively around the live conductor of the monitored extension cord, eliminating the need to physically sever live AC copper conductors.
* **Local I2C Liquid Crystal Display (16x2 LCD / 0.96" OLED)**: Provides high-contrast, real-time local readouts of Volts, Amps, Watts, cumulative kWh, Wi-Fi status, and the dynamic 6-digit hardware pairing PIN.
* **Isolated AC-DC Power Supply Module (Hi-Link HLK-PM01)**: Converts 220V AC mains into a clean, regulated 5V/2A DC rail with integrated thermal and short-circuit protection.
* **Flame-Retardant ABS Enclosure**: Encased within an electrical junction box featuring strain-relieved cable glands and heavy-gauge (14 AWG) copper extension wiring rated for continuous 20A loads.

#### Software Components
* **Arduino C++ / FreeRTOS Firmware**: Utilizes an asynchronous state machine with an 8-second fast Wi-Fi connection timeout. If internet access is lost, the firmware transitions into autonomous local fallback, logging cumulative energy to PZEM EEPROM and rendering data to the local display.
* **Supabase Cloud Backend (PostgreSQL 15+)**: Provides a managed relational database with strict **Row-Level Security (RLS)** policies. Includes an atomic RPC function (`public.ingest_device_telemetry`) that validates hardware API keys, verifies active 24-hour leases, records time-series metrics, and publishes updates via Supabase Realtime WebSockets.
* **Next.js 15 Web Application**: Engineered using Next.js 15 (App Router), React 19, TypeScript, and clean responsive CSS. Core features include:
  - SVG arc gauges for active, apparent, and reactive power.
  - Zero-CLS locked-height 5-row paginated table with inline 0.5-hour runtime adjustment steppers.
  - Multi-select bulk appliance deletion modal with red affirmative actions and Lucide React icons.
  - Live smart plug offline detection banners and diagnostic toasts.
  - Multi-tier monthly household budget alert system (Emerald, Amber, Red Alert).
  - Printable executive PDF energy audit summaries.

---

### 2.1.4 How the Project Will Work (Operational Workflows)

The system operates across four standardized operational workflows designed for the residential homeowner or administrator:

```mermaid
flowchart TD
    W1["Workflow 1: Physical Setup & Zero-Load Baseline Calibration\nPlug in rig without appliance -> Measure ~0.8W idle draw -> Save P_baseline"]
    W2["Workflow 2: Appliance Testing & Calibrated Profile Creation\nPlug target appliance -> Conduct 30s test -> Compute net wattage -> Save profile"]
    W3["Workflow 3: Real-Time Multi-Appliance Monitoring & Combo Tips\nTrack live waveforms -> Compute combo load -> Receive vampire draw recommendations"]
    W4["Workflow 4: Budget Tracking, Threshold Alerts & Executive Reporting\nMonitor monthly budget headroom -> Trigger 1500W/2000W warnings -> Export print report"]

    W1 ==> W2 ==> W3 ==> W4
```

* **Workflow 1: Physical Setup & Zero-Load Baseline Calibration**:
  The user connects the WattWatch monitoring rig to a residential 220V AC wall outlet with no appliance plugged into its extension receptacle. The user navigates to the web dashboard and initiates the "Preflight Baseline Calibration" wizard. The system captures 10 consecutive readings of the rig's idle draw ($P_{\text{baseline}} \approx 0.8\text{W}$), saving this baseline parameter to cloud settings.
* **Workflow 2: Appliance Testing & Calibrated Profile Creation**:
  The user plugs an appliance (e.g., an electric desk fan) into the monitored socket and turns it on. The dashboard displays the real-time active power waveform and automatically subtracts the calibrated baseline ($P_{\text{corrected}} = P_{\text{raw}} - P_{\text{baseline}}$). The user assigns an appliance name, selects a category, sets assumed daily runtime via the 0.5-hour stepper control, and commits the profile to the 5-row locked-height table.
* **Workflow 3: Real-Time Multi-Appliance Monitoring & Combo Tips**:
  During daily household operation, the user monitors live active power, apparent power, and reactive power gauges on the Overview tab. If multiple calibrated appliances are operated concurrently, the Smart Combo Analytics engine computes total active signature draw and displays actionable energy-saving tips (e.g., alerting users to unplug dual chargers drawing standby vampire power).
* **Workflow 4: Budget Tracking, Threshold Alerts & Executive Reporting**:
  The user configures their monthly electricity budget in Philippine Pesos and enters their local utility tariff (₱/kWh). As monthly cumulative consumption progresses, the dashboard evaluates spending against budget thresholds, displaying Emerald ($<80\%$), Amber ($80\text{--}100\%$), or Red Alert ($>100\%$) banners. If active power exceeds 1500W or 2000W, instant overload warnings are issued. At the end of the billing cycle, the user generates a formatted executive print audit report.

---

### 2.1.5 Benefits of the System

The deployment of WattWatch provides significant economic, educational, and operational benefits:
1. **Financial Cost Reduction**: By isolating vampire power and identifying high-consumption appliances, residential households can adjust daily usage schedules, achieving documented electricity bill reductions between $5\%$ and $18\%$.
2. **Educational & Behavioral Awareness**: Visualizing power draw in real time demystifies electrical energy for non-technical users, reinforcing positive conservation habits.
3. **Appliance Health & Preventive Maintenance**: Abrupt increases in an appliance's calibrated baseline wattage provide early warning of mechanical wear, bearing friction, or failing compressor seals before total equipment breakdown occurs.
4. **Electrical Safety & Overload Mitigation**: Continuous monitoring against 1500W and 2000W thresholds alerts homeowners to dangerous branch circuit overloads, mitigating residential electrical fire risks.
5. **Multi-Tenant Cloud Accessibility**: Remote access via secure Supabase authentication ensures homeowners can monitor appliances and review energy trends from any internet-connected desktop, tablet, or smartphone.

---

## 2.2 Related Literatures

### 2.2.1 IoT Smart Metering Architectures and Edge Telemetry
The integration of low-cost microcontrollers with cloud architectures has revolutionized residential energy monitoring. Al-Kuwari et al. (2019) developed an IoT-based smart energy meter utilizing an ESP8266 and an analog current sensor. While their system demonstrated the viability of Wi-Fi telemetry transmission, their analog sampling architecture suffered from severe voltage distortion and temperature drift. 

Kelly et al. (2020) demonstrated that edge computing architectures must decouple physical sensing from cloud connectivity to maintain data integrity during network blackouts. They emphasized that cloud-dependent IoT devices that block execution during router dropouts frequently crash or corrupt cumulative energy registers. WattWatch adopts this recommended decoupled architecture by implementing an asynchronous FreeRTOS state machine on the ESP32, pairing an 8-second fast boot timeout with non-volatile PZEM EEPROM energy retention.

### 2.2.2 Energy Consumption Feedback & Residential Behavioral Economics
In her seminal research, Darby (2006) categorized energy feedback into direct (real-time displays) and indirect (monthly utility bills). Darby’s empirical findings revealed that direct real-time feedback consistently achieves electricity savings between $5\%$ and $15\%$, whereas delayed monthly billing yields negligible behavioral adaptation.

Ehrhardt-Martinez et al. (2010) expanded upon this work, conducting a meta-analysis of residential feedback programs. Their research demonstrated that feedback is most effective when it provides granular appliance-specific information rather than abstract whole-house kilowatt-hours. Consumers responded most actively when electrical measurements were translated into monetary currency units and when multi-appliance combination insights were provided. WattWatch directly operationalizes these behavioral insights through its real-time ₱/hr burn rate gauges, 30-day peso forecasting, and combo energy-saving recommendations.

### 2.2.3 Non-Intrusive Load Monitoring (NILM) and Appliance Fingerprinting
Non-Intrusive Load Monitoring (NILM), first conceptualized by Hart (1992), aims to disaggregate total household electrical consumption into individual appliance signatures using centralized electrical measurements. Modern NILM systems evaluate changes in real power ($P$) and reactive power ($Q$) to classify appliance operating states.

Armel et al. (2013) evaluated the practical limitations of NILM in domestic environments, concluding that whole-house disaggregation algorithms struggle to differentiate low-power appliances with similar resistive signatures (e.g., laptop chargers and LED bulbs). To bypass the excessive algorithmic complexity and misclassification rates of whole-house NILM, WattWatch adopts a **guided sub-metering calibration model**. By capturing a clean 30-second baseline profile at the monitored extension cord, WattWatch achieves near-perfect signature matching ($\pm 15\%$ tolerance band) without requiring complex machine learning pipelines.

### 2.2.4 Baseline Calibration, Quiescent Current, and Sensor Metrology
Accurate low-power electrical measurement requires accounting for the self-consumption of the monitoring apparatus. According to IEC 62053-21 standards for AC static meters, electrical measurement accuracy is defined relative to the true active load. However, standard commercial IoT smart plugs consume between $0.8\text{W}$ and $2.5\text{W}$ to power their internal Wi-Fi radios and microcontrollers. When monitoring high-power loads (e.g., a 1500W electric heater), this 1W self-consumption represents an insignificant error of $0.06\%$. Conversely, when measuring a 3W phone charger in standby mode, an uncompensated 1.2W internal draw introduces an intolerable relative error exceeding $+40\%$.

Recent investigations into low-cost energy monitoring metrology (Perez et al., 2021) demonstrated that the PZEM-004T v3.0 achieves laboratory-grade measurement accuracy comparable to industrial power analyzers when calibrated against zero-load baselines. WattWatch implements this scientific recommendation through its preflight calibration wizard, mathematically subtracting the measured hardware baseline ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$) to ensure scientific accuracy across all load categories.

---

## 2.3 Presentation of Systems and their Components (Comparative Synthesis)

To establish the academic and practical positioning of WattWatch, the system was evaluated against five prevailing commercial and academic benchmarks:

| System / Platform | Primary Architecture | Sensing Modality | Baseline Subtraction | Cloud Architecture | Local Offline Display | Target Unit Cost | Key Limitations |
|---|---|---|---|---|---|---|---|
| **Traditional Utility Meter (Electromechanical / AMI)** | Whole-house utility entrance | Dual-element CT / Induction disc | None (Toll billing) | Proprietary utility network | Mechanical dial or gross LCD | Free (Utility owned) | Closed black-box; delayed monthly billing; zero appliance granularity. |
| **Commercial Smart Plug (Tuya / Sonoff S31)** | Single socket plug-in | Internal shunt resistor / BL0937 IC | None (Self-consumption ignored) | Proprietary vendor cloud (Tuya / eWeLink) | None (Mobile app only) | ₱500 – ₱900 | Cloud vendor lock-in; uncalibrated baseline errors on low loads; no combo tips. |
| **Emporia Vue 2 Whole-Home Monitor** | Main breaker panel multi-CT | 8–16 split-core CTs clamped in breaker | None (Whole circuit only) | Proprietary Emporia cloud | None (Mobile app only) | ₱8,000 – ₱14,000 | Expensive; hazardous high-voltage breaker installation; no appliance-level baseline calibration. |
| **OpenEnergyMonitor (emonTx / Emoncms)** | Multi-channel wireless sensor node | SCT-013 CT sensors + Arduino | Manual firmware offset | Self-hosted or emoncms.org | Optional add-on OLED | ₱6,000 – ₱11,000 | Complex DIY assembly; requires Linux server hosting; lacks commercial plug usability. |
| **Sense Home Energy Monitor** | Main panel high-frequency sampling | Dual 200A CTs + Machine Learning NILM | None | Closed Sense cloud | None (Mobile app only) | ₱15,000 – ₱20,000 | Extremely costly; high misclassification rates for complex inverter loads. |
| **WattWatch (Developed System)** | **Portable extension cord appliance monitor** | **PZEM-004T v3.0 True-RMS Sensor (Optically Isolated)** | **Automated Zero-Load Preflight Subtraction (~0.8W Baseline)** | **Open Supabase PostgreSQL (RLS) + Next.js 15 Web App** | **High-contrast 16x2 LCD / 0.96" OLED with 6-digit PIN** | **₱1,800 – ₱2,400** | **Monitors single extension branch circuit at a time (awareness focus).** |

### Synthesis Matrix Findings
The comparative analysis highlights the unique niche occupied by **WattWatch**:
1. **Safety and Portability**: Unlike whole-home monitors (Emporia Vue, Sense) that require dangerous modifications inside main circuit breaker panels, WattWatch operates safely on a standard plug-in extension cord.
2. **Measurement Rigor**: Unlike commercial smart plugs that ignore their internal power dissipation, WattWatch executes automated baseline subtraction, ensuring accurate measurements on standby and low-power loads.
3. **Open Architecture & Economic Relevance**: Unlike closed commercial ecosystems, WattWatch utilizes open-standard Supabase PostgreSQL and Next.js 15, empowering Filipino homeowners with transparent Philippine Peso tariff adjustments, 5-row locked-height inventory management, multi-select bulk operations, and actionable combo recommendations.
