# Chapter III: Design and Methodology

**Project:** WattWatch | IoT Appliance Energy-Monitoring & Awareness System  
**Document Path:** `docs/capstone/chapter-3-design-and-methodology.md`  
**Reference Model:** Saint Joseph College Approved BSIT Manuscript Template  

---

## 3.1 Methodology

This study utilizes the **Incremental Development Model** as its core system development methodology. The incremental model constructs a system through successive, iterative phases, allowing partial implementations to be built, tested, and validated progressively rather than attempting to deliver the entire complex system at once.

In this study, incremental development was implemented through the engineering of four distinct functional prototypes, each integrating the hardware, firmware, cloud services, and user interface components available at each development milestone. This approach enabled early validation of electrical safety, sensor accuracy, and network resilience while mitigating risks associated with high-voltage AC mains testing.

The use of the incremental model was necessary due to several practical constraints:
1. **Phased Hardware Procurement**: Critical components (PZEM-004T v3.0 sensors, current transformers, isolated power modules, OLED screens) were procured in stages.
2. **High-Voltage Electrical Safety**: Integrating 220V AC mains required benchtop testing of low-voltage logic before interfacing AC loads.
3. **Progressive Architecture Complexity**: Decoupling the edge sensor layer, PostgreSQL cloud layer, and Next.js frontend ensured that foundational subsystems were stabilized before adding advanced NILM analytics and executive reporting.

```mermaid
flowchart LR
    subgraph Inc1["Increment 1"]
        A1[Analysis] --> D1[Design] --> C1[Code] --> T1[Test] --> P1[Basic Sensing & OLED]
    end
    subgraph Inc2["Increment 2"]
        A2[Analysis] --> D2[Design] --> C2[Code] --> T2[Test] --> P2[Autonomous Fallback]
    end
    subgraph Inc3["Increment 3"]
        A3[Analysis] --> D3[Design] --> C3[Code] --> T3[Test] --> P3[Cloud Ingest & 24h Lease]
    end
    subgraph Inc4["Increment 4"]
        A4[Analysis] --> D4[Design] --> C4[Code] --> T4[Test] --> P4[Dashboard, NILM & PDF]
    end
    P1 --> Inc2
    P2 --> Inc3
    P3 --> Inc4
```
*Figure 3.1. The Incremental Development Model process showing phased development through successive increments (Source: Guru99, 2023).*

---

## 3.2 Results and Discussion of Increments

### Increment I: Basic AC Sensing and Local OLED Display Prototype
* **Purpose**: Verify hardware communication between the ESP32 microcontroller, the PZEM-004T v3.0 AC sensor, and the SSD1306 OLED display using a controlled resistive load (incandescent bulb).
* **Setup**: The ESP32 was wired to the PZEM-004T via hardware serial (`Serial2`, GPIO 16/17) and to the SSD1306 OLED via I2C (`Wire`, GPIO 21/22). An isolated bench power supply delivered 5V DC to the logic components.
* **Results**: The ESP32 successfully established UART Modbus communication at 9600 baud, polled voltage and current every 1000ms, and refreshed the OLED screen with live metrics (`V: 224.5V`, `I: 0.44A`, `P: 98.7W`).
* **Discussion**: Confirmed that the PZEM-004T sensor reliably captures true-RMS electrical parameters and verified that the I2C display operates without timing conflicts on the serial bus.

### Increment II: Wi-Fi Provisioning and Autonomous Local Fallback Prototype
* **Purpose**: Implement captive-portal network onboarding (WiFiManager) and engineer an autonomous local fallback mode during router boot lag or blackouts.
* **Setup**: Integrated `WiFiManager` with an 8-second fast-boot timeout (`WiFi.setConnectTimeout(8)`). A simulated power outage was introduced by cutting power to the Wi-Fi router while powering the ESP32.
* **Results**: Upon boot without Wi-Fi, the ESP32 bypassed the 3-minute captive portal freeze within 8 seconds, entered `loop()`, and continuously displayed live measurements with an `[Offline]` badge. Cumulative energy accumulated in the PZEM hardware EEPROM. Once the router restored, non-blocking background reconnection succeeded without human intervention.
* **Discussion**: Resolved the post-blackout desynchronization issue, ensuring zero data loss and uninterrupted local edge auditing.

### Increment III: Secure Cloud Ingestion, RLS and 24-Hour Leasing Prototype
* **Purpose**: Connect the edge device to the Supabase PostgreSQL cloud database, enforce SHA-256 device key authentication, and establish renewable 24-hour hardware ownership leases.
* **Setup**: Authored PostgreSQL stored procedures (`public.ingest_device_telemetry`, `public.pair_device`), configured Row-Level Security (`public.is_verified_user()`), and implemented a 15-minute client keep-alive heartbeat in the web client.
* **Results**: Edge device successfully posted JSON payloads via HTTPS every 2 seconds. The `pair_device` RPC granted a 24-hour lease upon entering the 6-digit OLED PIN. Client-side heartbeat kept the lease active throughout overnight 12-hour continuous testing.
* **Discussion**: Validated enterprise-grade cloud security, isolated multi-user data boundaries, and eliminated pairing timeout interruptions during long-duration appliance trials.

### Increment IV: Full-Stack Web Dashboard, NILM Matching and Energy Synergy Prototype
* **Purpose**: Deliver the complete Next.js 15 web application featuring persistent standby arc gauges, baseline subtraction modal, NILM load matching, monthly budget tracking, and PDF executive export.
* **Setup**: Built modern Next.js App Router components (`SvgArcGauge.tsx`, `BaselineModal.tsx`, `DashboardView.tsx`, `AnalysisView.tsx`) connected to Supabase Realtime WebSockets.
* **Results**: Persistent arc gauges displayed live Active, Apparent, and Reactive power with zero UI flickering. NILM active load matching recognized running appliances within $\pm 15\%$ tolerance. The budget tracker correctly transitioned across Emerald ($<80\%$), Amber ($80\text{--}100\%$), and Red Alert ($>100\%$) tiers. Formatted `@media print` PDF reports were generated in 1 click.
* **Discussion**: Culminated in a robust, human-centered decision support system fulfilling all thesis functional specifications.

---

## 3.3 Requirement Analysis

### 1. The Current System Function (Status Quo Analysis)
* **Who**: Residential household members, apartment tenants, and household budget managers.
* **What**: Receiving a monthly paper or electronic electric utility bill from the distribution utility.
* **Where**: Residential homes and utility billing web portals across the service area.
* **When**: Once per month, approximately 15 to 25 days after electrical consumption has already occurred.
* **How**: Consumers visually inspect the total kilowatt-hours and gross balance due. If the bill spikes, occupants must manually guess which appliance caused the increase based on subjective recollection.

### 2. Why Target Users Use the Current System
Residential consumers continue to rely on the conventional billing method due to:
1. **Absence of Accessible Alternatives**: Certified smart grid revenue sub-meters cost hundreds of dollars and require licensed electrician panel rewiring.
2. **Institutional Familiarity**: Monthly utility bills are established legal documents required for billing reconciliation.
3. **Commercial Tool Shortcomings**: Commercial smart plugs emphasize remote switching rather than multi-appliance auditing, omit baseline self-consumption subtraction, and lack contextual budget warning frameworks.

---

## 3.4 Requirements Documentation

### In-Scope and Out-of-Scope Features

| Feature Domain | In-Scope Features (WattWatch) | Out-of-Scope Features |
|---|---|---|
| **Electrical Sensing** | True-RMS AC Voltage, Current, Active Power, Energy ($kWh$), Frequency, Power Factor via PZEM-004T v3.0. | Multi-phase 3-phase industrial power monitoring; DC solar array measurement. |
| **Circuit Scope** | Single monitored 220V/60Hz AC extension-wire circuit at a time. | Whole-house multi-branch sub-panel simultaneous metering. |
| **Edge Hardware** | ESP32 microcontroller, 0.96" SSD1306 OLED screen, 6-digit dynamic PIN generation, 8s fast boot. | Motorized automatic appliance disconnect relays (breaker trip actuators). |
| **Edge Autonomy** | Local offline OLED measurement during internet/router outages; PZEM EEPROM energy storage. | Local battery backup power for high-wattage heavy appliances. |
| **Calibration** | Automated ESP32 idle baseline subtraction ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$). | Certified laboratory revenue-grade utility meter calibration. |
| **Cloud & Security** | Supabase PostgreSQL, SHA-256 API key hashing, non-anonymous RLS, Realtime WebSockets, 24h renewable lease. | Public unauthenticated telemetry broadcast; third-party cloud data broker integrations. |
| **Analytics & UI** | Next.js 15 dashboard, persistent arc gauges, NILM $\pm 15\%$ active load matching, 3-tier budget alerts, PDF export. | Machine-learning neural network harmonic waveform decomposition. |
| **Billing Claims** | Transparent projected energy and peso estimates based on user rates. | Official utility revenue billing or guaranteed monetary savings. |

### Storyboarding (Scenarios 1 to 6)
* **Scenario 1: Initial Power-On and Dynamic PIN Pairing**: User plugs in WattWatch. The OLED displays `Pairing Code: [123456]`. The user logs in on their phone, enters the PIN, and pairs the device for 24 hours.
* **Scenario 2: Post-Blackout Autonomous Local Operation**: After a power outage, the rig boots in $<2$ seconds. While the Wi-Fi router takes 2 minutes to restart, the OLED displays live wattage with an `[Offline]` badge. No data is lost.
* **Scenario 3: Preflight Zero-Load Baseline Calibration**: With nothing plugged into the socket, the user clicks "Calibrate Baseline" on the dashboard. The system records 2.1W idle rig draw and saves it to user settings.
* **Scenario 4: Appliance Testing and Net Profile Storage**: The user plugs in an electric stand fan. The wizard captures 45W raw draw, subtracts the 2.1W baseline to get 42.9W net wattage, prompts for daily runtime (6 hours), and saves the fan profile.
* **Scenario 5: NILM Active Load Recognition and Budget Alert**: During normal use, the user turns on the fan. The dashboard recognizes the 43W signature and displays the "Fan" badge. As total projected consumption approaches 85% of the user's budget, the tracker turns Amber.
* **Scenario 6: Executive Energy Reporting and PDF Export**: At month's end, the user opens the Analysis tab, compares appliances in the tray, and clicks "Print Summary" to export a clean PDF report for household budgeting.

---

## 3.5 Design of Software Systems, Products, or Process

### Entity Relationship Diagram (ERD)
The Supabase PostgreSQL relational database schema consists of seven core tables enforcing Row-Level Security:
* `devices`: Hardware records (`id`, `device_key_hash`, `device_name`, `last_seen`).
* `device_owners`: 24-hour leasing (`device_id`, `user_id`, `active_until`, `created_at`).
* `user_devices`: Calibrated appliance profiles (`id`, `user_id`, `name`, `average_watts`, `usage_hours`, `load_type`).
* `user_settings`: User configuration (`user_id`, `kwh_rate`, `monthly_budget`, `esp32_baseline`).
* `user_calibrations`: Historical calibration trial records (`id`, `user_id`, `device_name`, `samples_count`, `duration_seconds`).
* `user_history`: Hourly and daily aggregate energy records (`id`, `user_id`, `energy_kwh`, `cost_php`, `recorded_at`).
* `user_sessions`: Active web pairing sessions and heartbeat timestamps.

```mermaid
erDiagram
    devices ||--o{ device_owners : "leased to"
    users ||--o{ device_owners : "owns"
    users ||--o{ user_devices : "calibrates"
    users ||--o{ user_settings : "configures"
    users ||--o{ user_calibrations : "records"
    users ||--o{ user_history : "logs"

    devices {
        text id PK
        text device_key_hash
        text device_name
        timestamp last_seen
    }
    user_devices {
        uuid id PK
        uuid user_id FK
        text name
        numeric average_watts
        numeric usage_hours
        text load_type
    }
    user_settings {
        uuid user_id PK
        numeric kwh_rate
        numeric monthly_budget
        numeric esp32_baseline
    }
```
*Figure 3.12. Entity Relationship Diagram of WattWatch Database Schema.*

### Data Flow Diagrams (DFDs)

#### Context Diagram (Level 0 Overview)
```mermaid
flowchart TD
    Appliance["Connected Appliance"] -->|AC Current / Load| ESP32["WattWatch Edge Device\n(ESP32 + PZEM-004T)"]
    Grid["AC Mains Grid (220V)"] -->|Mains Voltage| ESP32
    ESP32 -->|OLED Local Metrics & PIN| User["Household User"]
    ESP32 -->|HTTPS Ingest RPC (SHA-256)| Cloud["Supabase Cloud Backend"]
    User -->|Web Auth & PIN Pairing| Cloud
    Cloud -->|Realtime WebSockets| Dashboard["Next.js Web Dashboard"]
    Dashboard -->|Gauges, NILM & Alerts| User
```
*Figure 3.13. System Context Diagram (Level 0 DFD Overview).*

#### Level 0 Diagram
```mermaid
flowchart TD
    Appliance["Appliance"] -->|V, I, W| P1["1.0 Sample Signals"]
    P1 -->|Raw Telemetry| P2["2.0 Ingest & Verify"]
    P2 -->|Validated Readings| D1[("devices Table")]
    User["User"] -->|6-Digit PIN| P3["3.0 Pair & Lease"]
    P3 -->|24h Lease| D2[("device_owners Table")]
    D1 -->|Live Telemetry| P4["4.0 Calibrate & Zero"]
    User -->|Zero-Load Run| P4
    P4 -->|Net Appliance Profile| D3[("user_devices Table")]
    D1 -->|Active Power| P5["5.0 Match NILM"]
    D3 -->|Profile Signatures| P5
    P5 -->|Active Load Badge| P6["6.0 Evaluate & Display"]
    D1 -->|Realtime Stream| P6
    P6 -->|Arc Gauges & Alerts| User
```
*Figure 3.14. Level 0 Data Flow Diagram.*

---

## 3.6 Description of the Prototype

### 3.6.1 Hardware Setup and Connections
* **PZEM-004T to ESP32**: `TX` to GPIO 16 (`RX2`), `RX` to GPIO 17 (`TX2`), `5V` to VCC, `GND` to GND.
* **SSD1306 OLED to ESP32**: `SDA` to GPIO 21, `SCL` to GPIO 22, `VCC` to 3.3V, `GND` to GND.
* **AC Mains**: Neutral wired directly to AC socket and PZEM voltage terminal; Live routed through the PZEM Current Transformer (CT) coil before reaching the outlet.

### 3.6.2 Software Architecture
* **ESP32 Firmware**: Implements non-blocking timers, serial error filtering, watchdog timers, and HTTP client connection pooling.
* **Supabase RPCs**: Atomic SQL procedures guaranteeing consistency and preventing race conditions during simultaneous pairing or telemetry ingestion.
* **Next.js 15 Client**: Modular React architecture utilizing custom React hooks (`useDeviceTelemetry`, `useApplianceCalibration`) with automatic WebSocket reconnection and offline caching.
