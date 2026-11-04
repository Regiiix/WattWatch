# Possible Defense Questions

This document prepares answers for the proposed migration of WattWatch from a bill-estimation-centered system to an IoT-based appliance energy-monitoring and awareness system.

## System Purpose and Scope

### 1. What problem does the system solve?

WattWatch helps users understand how much electricity individual appliances consume. It measures an appliance through an ESP32 and PZEM sensor, records the results, and presents the data through a web dashboard.

The system addresses the limitation of ordinary electricity bills: they show total household consumption but do not identify which appliance consumed the energy.

### 2. What is the main purpose of the proposed system?

The main purpose is to provide appliance-level energy awareness through actual testing and calibration. Users can test an appliance, view its measured power and energy consumption, save its profile, and compare it with other appliances.

### 3. Is the system an electricity-bill calculator?

No. The system is primarily an appliance energy-monitoring system. It may provide a monthly cost projection based on measured appliance consumption, expected usage hours, and a user-provided electricity rate.

The projection is supplementary and must not be presented as the official household electricity bill.

### 4. What is included in the system scope?

The system includes:

- One ESP32-based monitoring device
- One monitored extension-wire circuit
- PZEM-based voltage, current, power, and energy measurement
- Appliance calibration and testing
- Supabase PostgreSQL database and Realtime WebSocket telemetry
- 24-hour renewable hardware lease with 15-minute client keep-alive heartbeat
- Multi-device appliance (`user_devices`) and preferences (`user_settings`) cloud synchronization
- Persistent standby arc gauges, NILM load matching, and monthly budget tracker
- A web dashboard
- Appliance profiles and comparison
- Energy history and CSV export
- Transparent monthly energy and cost projections

It is not a certified utility meter, whole-house energy-management system, or commercial smart plug product.

## Measurement and Calibration

### 5. How does the system measure appliance consumption?

The appliance is connected to the monitored extension wire. The PZEM-004T sensor measures electrical values, and the ESP32 securely transmits them to Supabase PostgreSQL via the `public.ingest_device_telemetry` RPC function every 2 seconds. The web dashboard subscribes to Supabase Realtime updates, processes the readings, subtracts the ESP32 idle baseline, and calculates the appliance's observed power and energy use.

### 6. Why is appliance calibration necessary?

Calibration creates a representative profile for a particular appliance. It allows the system to use measured data instead of relying only on manufacturer labels or generic assumptions.

### 7. Why is an ESP32 baseline test needed?

The ESP32, sensor, adapter, or related electronics may consume some power even when the appliance is disconnected. The system measures this baseline and subtracts it from the appliance test:

```text
Corrected appliance power = appliance test power - ESP32 baseline power
```

### 8. How do you know the calibration result is reliable?

Reliability should be assessed using the test duration, sample count, reading variation, and comparison with a trusted reference power meter. The system should report whether the test used a constant-load or variable-load procedure.

### 9. Can a short test represent an appliance's normal consumption?

Not always. A short test may be suitable for a stable load such as a lamp or fan, but it may not represent appliances that cycle or change operating modes, such as refrigerators, washing machines, rice cookers, and air conditioners.

For variable appliances, the recommended approach is to measure a complete operating cycle or a sufficiently long test period.

### 10. What information should be saved for each calibration?

A calibration profile should include:

- Appliance name and category
- Average, minimum, and maximum watts
- Corrected wattage after baseline subtraction
- Test duration
- Number of samples
- Test type
- Calibration date
- Usage hours or cycles
- Measurement confidence or quality status

### 11. Why is energy per cycle useful?

Wattage alone is not enough for appliances whose power changes over time. Energy per cycle is more meaningful for a rice cooker, washing machine, electric kettle, or refrigerator.

The system should distinguish among:

- Current power in watts
- Energy used during a test in kWh
- Energy per operating cycle
- Projected daily or monthly energy

## Monthly Projection

### 12. How is the monthly projection calculated?

The basic calculation is:

```text
Monthly energy = measured average watts x expected hours per day x days per month / 1000
Monthly cost = monthly energy x electricity rate
```

The result depends on the calibrated appliance data, the user's expected usage, and the selected electricity rate.

### 13. How are you sure that the monthly projection is accurate?

We cannot claim that it is perfectly accurate. It is a projection based on measured appliance behavior and user-provided assumptions.

Accuracy can be improved by using longer tests, measuring complete appliance cycles, validating against a reference meter, recording real usage history, and keeping the electricity rate current.

### 14. Why should the system keep monthly estimation?

Monthly estimation helps users understand the practical financial effect of appliance consumption. It is useful as long as it is clearly labeled as a projected cost and its assumptions are visible.

### 15. What factors can cause the projection to differ from the actual bill?

Differences may result from:

- Incorrect usage hours entered by the user
- Appliance power changing during operation
- Different appliance settings or load sizes
- Electricity-rate changes
- Utility taxes, fees, or minimum charges
- Other household appliances not monitored by WattWatch
- Sensor and calibration error

### 16. What is the difference between observed and projected data?

Observed data comes directly from the ESP32 and sensor during a live or recorded test. Projected data is calculated from measured results and assumptions about future usage.

The dashboard should label these separately so users do not confuse a test result with a guaranteed future value.

## Comparison With Similar Systems

### 17. How is WattWatch different from an ordinary electricity meter?

An ordinary meter measures total electricity consumption for a property. WattWatch focuses on the appliance or circuit connected to its sensor and provides appliance-level information.

WattWatch supplements the official meter; it does not replace it.

### 18. How is WattWatch different from a commercial smart plug?

Commercial smart plugs often emphasize remote switching, compact hardware, product reliability, and consumer convenience. WattWatch emphasizes appliance testing, calibration, baseline correction, appliance profiles, data export, and research-oriented energy analysis.

The proposed system may have fewer commercial features and less certification than a commercial product.

### 19. How is WattWatch different from whole-house energy-monitoring systems?

Whole-house systems monitor an electrical panel or multiple circuits. WattWatch monitors one connected circuit or appliance at a time.

This makes WattWatch more focused and suitable for appliance experiments, but it cannot provide a complete household energy profile without additional monitoring devices.

### 20. What is the unique contribution of the system?

Its main contribution is combining IoT measurement with appliance calibration and user-facing energy awareness. The system does not only display live watts; it helps users test, save, compare, and interpret appliance consumption.

## Limitations

### 21. What are the main limitations of the system?

The main limitations are:

1. It monitors only one connected circuit or appliance at a time.
2. Monthly values depend on user-entered usage assumptions.
3. Short tests may not represent long-term appliance behavior.
4. It does not measure the entire household's official bill.
5. Electricity rates and utility charges may change.
6. Sensor readings have measurement error.
7. Live monitoring depends on Wi-Fi and Supabase cloud reachability.
8. The system does not automatically control appliances.
9. Mains-voltage hardware introduces safety risks.
10. The prototype is not automatically certified for commercial or residential deployment.

### 22. Does the system guarantee energy savings?

No. It identifies consumption and can show possible reductions, but actual savings depend on the user's behavior, appliance usage, and other household conditions.

The system should use terms such as "potential savings" and "projected reduction," not "guaranteed savings."

### 23. Does the system replace the official utility meter?

No. The official utility meter remains the authoritative source for billing. WattWatch is intended for appliance monitoring, education, experimentation, and projected energy or cost analysis.

### 24. What happens if the internet connection is lost?

The ESP32 continues measuring locally and displaying live values on its OLED screen, but live Supabase Realtime updates and web dashboard readings will pause until connectivity returns. This is why the system features an animated telemetry heartbeat signal and a 25-second watchdog with an interactive diagnostic popover indicating whether the device is live, stale, or offline.

### 25. Is the system safe to connect to household mains?

Only when the installation is properly enclosed, isolated, correctly rated, and inspected by a qualified person. Exposed mains wiring must not be used during demonstrations or testing.

## Validation and Defense

### 26. How will you validate the system?

The readings should be compared with a trusted reference power meter using several appliance types and operating conditions. Each test should record the reference reading, WattWatch reading, difference, percentage error, duration, and appliance mode.

The error percentage is calculated as:

$$
\text{Error percentage} =
\frac{|\text{WattWatch reading} - \text{Reference reading}|}
{\text{Reference reading}}
\times 100
$$

### 27. What accuracy should the system claim?

The system should not claim a specific accuracy percentage until validation tests are complete. The defensible answer is that accuracy will be determined through comparison with a calibrated reference meter and will vary by sensor, wiring, appliance type, power factor, and operating condition.

### 28. What future improvements are possible?

Future improvements may include:

- Multiple monitoring channels
- Automatic complete-cycle detection
- Offline data storage
- Mobile notifications
- Certified enclosure and electrical protection
- Automatic anomaly detection
- Appliance classification
- Whole-house monitoring
- Solar-generation monitoring
- Measurement uncertainty reporting
- Optional remote switching with appropriate safety certification

### 29. What is the strongest justification for the project?

Electricity bills show how much energy a household used but usually do not show which appliance caused that consumption. WattWatch provides measurable appliance-level evidence so users can understand, compare, and reduce energy use.

### 30. What is the final description of the system?

WattWatch is an IoT-based appliance energy-monitoring and awareness system that uses calibrated consumption measurements to help users understand appliance behavior, compare energy use, and view transparent monthly energy and cost projections.

## Recent Architecture & Feature Defense Questions

### 31. Why did you extend the hardware pairing lease from 10 minutes to 24 hours?

The initial 10-minute lease was intended to prevent orphaned sessions, but during testing, long-duration appliance cycle measurements (e.g., measuring a complete refrigerator cooling cycle or laundry washing cycle) were interrupted when the lease lapsed without active user mouse clicks. 

We updated `public.pair_device` to grant a 24-hour continuous lease window (`active_until = now() + interval '24 hours'`) backed by an automatic 15-minute client keep-alive heartbeat in `useDeviceTelemetry.ts`. This ensures:
1. Long-running appliance trials and continuous background monitoring run uninterrupted without requiring manual re-pairing every 10 minutes.
2. Device isolation is still preserved: if another authorized user needs the device, entering the active 6-digit OLED pairing code atomically transfers the active lease in `public.device_owners`, and explicit user sign-out immediately unpairs the device.

### 32. How does the system ensure data persistence when a user switches between mobile and desktop?

Previously, appliance profiles and preferences were stored in browser `localStorage`, causing data fragmentation across phones and computers. 

We refactored data persistence to Supabase PostgreSQL:
1. Appliance profiles are stored in `public.user_devices`, protected by Row-Level Security (`auth.uid() = user_id`).
2. Tariff rates, monthly budgets, and baseline values are persisted in `public.user_settings`.
3. The dashboard subscribes to Supabase Realtime WebSocket changes. When an appliance is calibrated or edited on mobile, desktop instances automatically reflect the new record without page refreshes. When network connectivity is intermittent, `localStorage` serves as an offline fallback cache.

### 33. How does Non-Intrusive Load Monitoring (NILM) work, and what happens if two appliances run at the same time?

WattWatch implements an active appliance load recognition algorithm using signature wattage matching:
1. When live active power exceeds the standby threshold (3W), the system compares the measured wattage against all saved appliance profiles belonging to the authenticated user.
2. If the live power falls within a $\pm 15\%$ tolerance band of an appliance's calibrated profile:
   $$0.85 \times P_{\text{calibrated}} \le P_{\text{live}} \le 1.15 \times P_{\text{calibrated}}$$
   the system identifies the appliance as currently active, dynamically displaying an active badge and appliance category icon (e.g., fan, refrigerator, heater) on the live meter.
3. **Simultaneous Appliance Collision Boundary**: If multiple appliances run concurrently on the single monitored extension wire, the PZEM sensor measures the superimposed total wattage. Because the combined draw will exceed individual single-appliance $\pm 15\%$ bands, the system displays "Unknown Active Load" rather than making a false guess. In the capstone manuscript, this is clearly identified as a single-circuit aggregate superposition boundary.

### 34. How does the monthly electricity budget tracker assist user awareness?

The dashboard features an interactive monthly budget tracker that compares projected monthly electricity expenses ($E_{\text{monthly}} \times \text{Rate}$) against a user-defined threshold in Philippine Pesos (PHP):
- **Normal Zone (Emerald, $<80\%$ of budget)**: Indicates safe operating consumption within household targets.
- **Approaching Limit (Amber, $80\%\text{--}100\%$ of budget)**: Proactively alerts users that current consumption habits are near the defined limit.
- **Exceeded Budget (Red Alert, $>100\%$ of budget)**: Issues a clear visual alert indicating budget overruns, helping households identify high-draw appliances before utility billing cycles conclude.

### 35. How does the system distinguish an idle circuit from an offline sensor or network failure?

To eliminate confusion between zero load (0 Watts) and system failure:
1. **Telemetry Freshness Watchdog**: The dashboard tracks the exact timestamp of incoming Supabase Realtime payloads. If a reading arrived within 25 seconds, an animated pulsing green heartbeat signal confirms active communication.
2. **Offline Diagnostic Popover**: If no payload is received for $>25$ seconds, the indicator turns amber/red and provides an interactive popover detailing diagnostic steps (ESP32 power, Wi-Fi reachability, PZEM UART communication).
3. **Persistent Standby Arc Gauges**: Active, Apparent, and Reactive power arc gauges remain continuously rendered in standby/idle states, confirming the interface is alive even when 0 Watts is drawn.

### 36. What happens during a blackout recovery when the IoT device wakes before the Wi-Fi router?

In a power outage recovery, the ESP32 boots in $<2$ seconds, whereas home routers typically require 1 to 3 minutes to synchronize and broadcast Wi-Fi. 

WattWatch addresses this discrepancy through **Autonomous Local Mode**:
1. **Non-Blocking Boot Sequence**: During `setup()`, the ESP32 attempts to join saved Wi-Fi credentials for at most 8 seconds. If the router is still starting up, the microcontroller does not freeze in a captive portal or restart in a loop.
2. **Immediate Local Measurement**: The ESP32 immediately enters `loop()`, reads the PZEM sensor, and renders live Voltage, Current, Power, and cumulative Energy on the SSD1306 OLED screen with an `[Offline]` badge.
3. **Background Reconnection**: The firmware non-blockingly retries `WiFi.reconnect()` every 5 seconds. The moment the router finishes booting, the ESP32 automatically joins the network, synchronizes its NTP clock, and resumes HTTPS POST ingestion to Supabase (`public.ingest_device_telemetry`) with zero user intervention.

### 37. Does the system lose energy consumption records when Wi-Fi or Internet is unavailable?

No, cumulative electrical energy ($kWh$) is **not lost**.

1. **Hardware-Level Non-Volatile Memory**: The PZEM-004T v3.0 contains its own dedicated metering processor and internal non-volatile EEPROM register. As long as AC mains power flows through the circuit, the PZEM hardware accumulates total watt-hours ($Wh$) independently of the ESP32's network status.
2. **Automatic Reconciliation**: High-frequency 2-second wattage samples during the offline gap are not stored in flash (which prevents premature flash silicon wear), but upon Wi-Fi reconnection, the ESP32 reads the true cumulative $kWh$ from `pzem.energy()` and transmits it to Supabase. The dashboard automatically synchronizes with the updated cumulative total, keeping monthly energy and cost calculations intact.

### 38. How does the system architecture distinguish WattWatch from existing smart meters and utility monitors?

The system architecture and Context Diagram (Figure 3.13) define the system's operational and ecological boundaries:
1. **Utility Revenue Meters (Macro Context)**: Official utility meters (e.g. Meralco AMI or electromechanical meters) measure aggregate gross household consumption across all branch circuits for billing purposes. They produce a black-box total kWh without disaggregating appliance loads. WattWatch operates within this context as an appliance-level awareness and educational auditing tool, never claiming to compute or replicate the official bill.
2. **Commercial Smart Plugs (Meso Context)**: Commercial smart plugs emphasize remote on/off relay switching and proprietary smartphone apps. WattWatch focuses on non-intrusive research-grade appliance profiling, true-RMS measurement, ESP32 idle baseline subtraction, and multi-appliance energy comparison.
3. **Six External Entities Boundary (Micro Context)**: WattWatch interfaces with the connected appliance, the AC grid, the local Wi-Fi router, the Supabase cloud backend, the multi-device user client, and a calibrated reference meter for ground-truth validation (documented in [`docs/capstone/conceptual-framework.md`](../capstone/conceptual-framework.md) and the Level 0 Context Diagram).

### 39. How does the Conceptual Framework's Input-Process-Output (IPO) model support your thesis objectives?

The Conceptual Framework utilizes a clean, academic IPO model where each phase contains 3 primary operational cards anchored by established theoretical foundations:
1. **INPUT Stage**:
   - *Raw Current Signals (From Electrical Load)*: True-RMS AC line voltage ($V_{\text{RMS}}$), load current ($I_{\text{RMS}}$), and active power ($P$) sampled from the load by the PZEM-004T v3.0 sensor, alongside the measured idle baseline ($1.8\text{--}2.5\text{W}$).
   - *Manual Utility Rates*: User-configured retail electricity tariff rate (₱/kWh) and assumed daily operating hours.
   - *Alert Thresholds*: Household monthly spending ceiling (PHP), appliance warning caps, and ephemeral 6-digit hardware pairing PIN.
   - *Theoretical Foundations*: Supported by *Internet of Things (IoT)*, *Embedded Systems Integration*, and *Electric Power Measurement*.

2. **PROCESS Stage**:
   - *Ingestion and Processing of Current Signals*: Sensor UART polling, fast-boot autonomous local fallback, and baseline subtraction ($P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$).
   - *Computation of Cumulative Consumption & Costs*: Hardware EEPROM cumulative energy counting ($kWh$), monthly energy forecasting ($E = P_{\text{corrected}} \times t \times 30 / 1000$), and combination synergy disaggregation.
   - *Evaluation of Alert Thresholds*: NILM signature matching within a $\pm 15\%$ tolerance band and 3-tier budget tracking (Emerald $<80\%$, Amber $80\text{--}100\%$, Red Alert $>100\%$).
   - *Theoretical Foundations*: Supported by *Real-Time Monitoring Systems*, *Automation Theory*, and *Technology Acceptance Model (TAM)*.

3. **OUTPUT Stage**:
   - *Real-Time Usage Analytics*: Persistent standby arc gauges (Active, Apparent, and Reactive Power), live sparklines, 25-second telemetry freshness watchdog, and local 0.96" OLED screen.
   - *Estimated Cost Reports*: Daily/monthly cost projection cards, appliance comparison inventory, and one-click print/PDF executive energy summaries.
   - *Automated Threshold Alerts*: Dynamic NILM active load recognition badges, semantic budget alert banners, and tactile toast notifications.
   - *Theoretical Foundations*: Supported by *Energy Consumption Awareness Theory* and *Smart Energy Management Systems* (documented in [`docs/capstone/conceptual-framework.md`](../capstone/conceptual-framework.md) and vector diagram [`docs/capstone/conceptual-framework.svg`](../capstone/conceptual-framework.svg)).
