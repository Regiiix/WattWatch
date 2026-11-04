# Recommendations and Definition of Terms

**Project:** WattWatch | IoT Appliance Energy-Monitoring & Awareness System  
**Document Path:** `docs/capstone/recommendations-and-definition-of-terms.md`  
**Reference Model:** Saint Joseph College Approved BSIT Manuscript Template  

---

## 1. Recommendations

Based on the empirical findings, operational trials, and architectural delimitations observed during the development and testing of the **WattWatch** system, the following recommendations are proposed to enhance future iterations of the platform:

### 1.1 Hardware Recommendations

1. **Dual-Range Current Transformer (CT) Subsystem**:
   The current 100A current transformer provides high safety margins for heavy appliances (up to 23kW) but exhibits lower resolution when sensing micro-loads below 5 Watts (e.g., smartphone chargers in standby). Future iterations should implement a dual-range CT circuit or a multi-stage programmable gain amplifier to increase micro-watt sensitivity without sacrificing high-current range.

2. **Onboard Piezo Buzzer / Physical Audio Alert Module**:
   While the SSD1306 OLED and web dashboard provide visual notifications, integrating a physical buzzer into the ESP32 enclosure would enable audible alerts directly at the outlet when an appliance exceeds critical load thresholds or breaches the monthly household budget limit.

3. **DIN-Rail Industrial Enclosure Integration**:
   For permanent residential deployments, the hardware should be packaged inside a modular, flame-retardant DIN-rail enclosure that can be safely mounted directly inside standard home electrical breaker distribution panels.

4. **Integrated Uninterruptible Logic Battery (LiFePO4)**:
   While the PZEM hardware EEPROM successfully preserves cumulative kilowatt-hours during blackouts, adding a small 3.7V LiFePO4 backup cell for the ESP32 logic would allow the device to log the exact millisecond a power outage begins and ends, providing valuable power quality analytics.

---

### 1.2 Software Recommendations

1. **Progressive Web App (PWA) Mobile Push Notifications**:
   Integrating web push notification services (Web Push API / Service Workers) will allow the system to dispatch real-time alerts to smartphones even when the browser dashboard is closed, ensuring that homeowners are immediately notified of abnormal power surges.

2. **Machine Learning Waveform Transient Classification**:
   Expanding the current parametric $\pm 15\%$ NILM matching algorithm with lightweight edge machine learning (e.g., TinyML running on the ESP32) will allow the system to recognize complex, multi-state inverter appliances (such as inverter air conditioners and refrigerators) based on their inrush current and harmonic signatures.

3. **Dynamic Utility Tariff API Integration**:
   Implementing automated connectors to distribution utility APIs or web scrapers will enable dynamic time-of-use (TOU) tariff pricing, allowing the dashboard to reflect peak and off-peak electricity rates automatically.

4. **Multi-Node Household Mesh Aggregation**:
   Extending the cloud schema and web dashboard to support multiple simultaneous WattWatch monitoring nodes deployed across different household extension lines will enable a comprehensive room-by-room energy disaggregation overview.

---

## 2. Definition of Terms

The following operational and technical terms are defined in the context of this study to ensure conceptual clarity:

* **Active Power ($P$)**: The real electrical power actually consumed by an appliance to perform useful work (e.g., producing heat, light, or mechanical motion), measured in Watts ($W$) or Kilowatts ($kW$).
* **Apparent Power ($S$)**: The mathematical product of true-RMS voltage and true-RMS current ($S = V_{\text{RMS}} \times I_{\text{RMS}}$), representing the total power delivered by the utility circuit, measured in Volt-Amperes ($VA$).
* **Autonomous Local Mode**: An embedded operating state wherein the ESP32 edge device operates independently without active Wi-Fi or cloud connection, displaying live metrics on the OLED display while preserving cumulative energy in non-volatile sensor memory.
* **Baseline Self-Consumption ($P_{\text{baseline}}$)**: The idle electrical power drawn by the monitoring rig itself (5V power adapter, ESP32 microcontroller, OLED screen, and PZEM power supply), empirically measured at 1.8W to 2.5W.
* **Calibration**: The experimental procedure of measuring an appliance's electrical draw under known conditions, subtracting the baseline self-consumption, and storing the resulting net wattage profile for subsequent comparison and recognition.
* **Coefficient of Variation ($CV\%$)**: A statistical measure of relative dispersion calculated as $(\sigma / \bar{x}) \times 100\%$, used to evaluate the stability and consistency of experimental trials.
* **Current Transformer (CT)**: An inductive sensor coil clamped around an insulated AC conductor that produces a secondary current proportional to the primary AC current flowing through the wire.
* **Fast-Boot Timeout**: A non-blocking firmware initialization routine that limits Wi-Fi connection attempts to 8 seconds during startup, preventing device lockups during post-blackout router boot lag.
* **Incremental Development Model**: A software development lifecycle (SDLC) methodology that builds a system through successive, iterative phases, producing functional prototypes at each stage.
* **ISO 9126 Standards**: An international standard for evaluating software quality characteristics: Functionality, Reliability, Usability, Efficiency, Maintainability, and Portability.
* **Non-Intrusive Load Monitoring (NILM)**: An algorithmic technique that identifies the operating state of specific electrical appliances by analyzing electrical load signatures without installing sub-circuit wiring.
* **Non-Volatile EEPROM**: An embedded read-only memory chip integrated into the PZEM sensor that retains cumulative kilowatt-hour records across power failures without requiring backup batteries.
* **Power Factor ($PF$)**: The ratio of real active power to apparent power ($PF = P / S$), ranging from 0.00 to 1.00, indicating how efficiently an appliance converts electrical power into work.
* **PZEM-004T v3.0**: A dedicated electronic digital AC power-monitoring module capable of measuring voltage, current, active power, cumulative energy, frequency, and power factor via UART serial communication.
* **Reactive Power ($Q$)**: The power oscillating between the source and reactive electrical loads (inductors and capacitors) required to establish magnetic and electric fields, measured in Volt-Amperes Reactive ($VAR$).
* **Row-Level Security (RLS)**: A database security mechanism in PostgreSQL that restricts row insertion, selection, update, and deletion based on the authenticated user's unique identity (`auth.uid() = user_id`).
* **Technology Acceptance Model (TAM)**: An information systems framework modeling how users accept and adopt technology based on Perceived Usefulness (PU) and Perceived Ease of Use (PEOU).
* **True-RMS (Root Mean Square)**: A mathematical measurement technique that accurately calculates the effective value of non-sinusoidal, distorted AC voltage and current waveforms.
