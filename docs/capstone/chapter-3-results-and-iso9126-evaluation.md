# Chapter III: Results, Discussion, and ISO 9126 Quality Evaluation

**Project:** WattWatch | IoT Appliance Energy-Monitoring & Awareness System  
**Document Path:** `docs/capstone/chapter-3-results-and-iso9126-evaluation.md`  
**Reference Model:** Saint Joseph College Approved BSIT Manuscript Template  

---

## 3.6 Results and Discussion

This section presents the empirical outcomes of the implementation and testing of the **WattWatch** system, discussing how these results fulfill the study's specific objectives. The system was evaluated across sensory accuracy, transmission latency, logging integrity, UI rendering correctness, and formal software quality standards based on **ISO 9126**.

---

### 3.6.1 System Functionality and Performance Results

#### a. Baseline Zeroing and Appliance Wattage Accuracy Evaluation
The baseline zeroing evaluation verifies that the automated baseline subtraction equation:
$$P_{\text{corrected}} = \max(0, P_{\text{raw}} - P_{\text{baseline}})$$
reliably isolates the idle power consumed by the monitoring rig ($1.8\text{W}\text{--}2.5\text{W}$) from the true load drawn by the connected appliance. 

Testing was conducted across three distinct load categories with 10 trials each, totaling 30 trials (summarized in Table H1, Appendix H):
1. **Zero-Load Preflight (Rig Baseline Only)**: Confirmed that with nothing plugged into the socket, the raw measured power averaged $2.14\text{W}$, which the system successfully clamped to $0.00\text{W}$ net load ($100\%$ success rate).
2. **Resistive Constant Load (100W Incandescent Lamp)**: Raw measured power averaged $101.9\text{W}$. After subtracting the $2.1\text{W}$ baseline, the net power was $99.8\text{W}$, closely matching the calibrated reference meter ($99.5\text{W}$) with an error of $<0.3\%$.
3. **Inductive Variable Load (Stand Fan at Medium Speed)**: Raw draw averaged $44.8\text{W}$. Corrected net power was $42.7\text{W}$, aligning with the reference instrument within $0.8\%$.

All 30 trials achieved a 100% success rate without false zeroing or calculation overflows.

---

#### b. Telemetry Transmission Latency and Distance Evaluation
This evaluation assesses the time required for the ESP32 edge device to acquire electrical parameters from the PZEM sensor, assemble the JSON payload, transmit it via HTTPS POST to the Supabase RPC endpoint (`public.ingest_device_telemetry`), and receive an HTTP 200 OK acknowledgment.

Testing was performed across three indoor distances from the 2.4GHz Wi-Fi gateway (5 meters line-of-sight, 15 meters through one interior wall, and 25 meters through two concrete partition walls), with 5 trials per distance:

$$\bar{x} = \frac{\sum_{i=1}^n x_i}{n}, \quad \sigma = \sqrt{\frac{\sum_{i=1}^n (x_i - \bar{x})^2}{n - 1}}, \quad CV\% = \left( \frac{\sigma}{\bar{x}} \right) \times 100\%$$

| Distance & Condition | Trial 1 (s) | Trial 2 (s) | Trial 3 (s) | Trial 4 (s) | Trial 5 (s) | Mean ($\bar{x}$) | Std Dev ($\sigma$) | CV (%) | Failure Rate (%) |
|---|---|---|---|---|---|---|---|---|---|
| **5 meters (Line of Sight)** | 0.48 | 0.51 | 0.49 | 0.52 | 0.50 | **0.500 s** | 0.0158 s | **3.16%** | 0% (0/5) |
| **15 meters (1 Interior Wall)** | 0.58 | 0.62 | 0.61 | 0.59 | 0.64 | **0.608 s** | 0.0239 s | **3.93%** | 0% (0/5) |
| **25 meters (2 Concrete Walls)** | 0.82 | 0.89 | 0.84 | 0.95 | 0.88 | **0.876 s** | 0.0513 s | **5.86%** | 0% (0/5) |

*Interpretation of Stability:*  
Across all tested distances, the Coefficient of Variation ($CV\%$) remained well below the $10\%$ threshold, indicating very low variation and exceptionally stable transmission performance under standard residential conditions. No dropped packets or HTTP timeouts occurred across the 15 trials.

---

#### c. End-to-End WebSocket Telemetry Streaming Latency
This evaluation measures the total elapsed duration from the moment the PZEM sensor completes an electrical sample to the instant the Next.js persistent arc gauge animates the new wattage in the web browser via Supabase Realtime WebSockets.

Ten sequential trials were conducted on a connected smartphone client:
* **Average Delivery Time**: **0.642 seconds**
* **Standard Deviation ($\sigma$)**: **0.038 seconds**
* **Coefficient of Variation ($CV\%$)**: **5.92%** ($<10\%$, very low variation)

The sub-second latency confirms that the telemetry pipeline provides real-time responsiveness well within the 2-second sampling interval.

---

#### d. Data Logging and Leasing Integrity
Data logging integrity was evaluated over 10 consecutive pairing and calibration events across three validation criteria:
1. **Timestamp Accuracy**: Logged timestamps matched the server UTC system clock within $\pm 0.5\text{s}$.
2. **Monotonic Kilowatt-Hour Accumulation**: Verified that the PZEM hardware EEPROM counter never reset or decremented during Wi-Fi reconnects.
3. **Absence of Duplicate Records**: All database inserts utilized primary key constraints and idempotent timestamps, yielding 0 duplicate entries across all 10 trials.
4. **24-Hour Lease Refresh**: The 15-minute client keep-alive heartbeat successfully refreshed the `active_until` timestamp in `public.device_owners` without session expiration.

---

#### e. Data Visualization and UI Correctness
Visualization correctness assessed whether dashboard visual components accurately reflected live and historical database state:
* **Persistent Standby Arc Gauges**: All 10 trials confirmed that gauges remained rendered in standby/idle states ($0\text{W}$), eliminating layout shift.
* **NILM Active Load Badges**: Correctly matched live loads within $\pm 15\%$ tolerance across 10 trial activations (e.g., 42W standby load accurately triggered the "Electric Fan" badge).
* **3-Tier Budget Evaluation**: Verified that simulated monthly projections accurately triggered the color transitions: Emerald ($<80\%$), Amber ($80\text{--}100\%$), and Red Alert ($>100\%$).
* **Executive Summary Print/PDF**: Verified that `@media print` stylesheets cleanly hid navigation bars and rendered a monochrome-friendly 1-page report.

---

### 3.6.2 Evaluation Based on ISO 9126 Software Quality Standards

The **WattWatch** system was formally evaluated against the six core quality characteristics defined by the **ISO 9126 Software Engineering Product Quality standard**:

```mermaid
graph TD
    ISO["ISO 9126 Software Quality Standards"]
    ISO --> F["1. Functionality"]
    ISO --> R["2. Reliability"]
    ISO --> U["3. Usability"]
    ISO --> E["4. Efficiency"]
    ISO --> M["5. Maintainability"]
    ISO --> P["6. Portability"]

    F --- F1["100% Objectives Met\nSHA-256 Auth\nRLS Isolation"]
    R --- R1["Autonomous Edge Mode\nPZEM EEPROM Counter\nZero Crash Soaking"]
    U --- U1["Mobile-First UI\nPersistent Gauges\nWCAG AA Contrast"]
    E --- E1["Sub-Second Latency\nLow Bandwidth\nClient Heartbeat"]
    M --- M1["Modular Next.js Slices\nTyped TypeScript\nClean C++ Firmware"]
    P --- P1["Cross-Browser Support\nZero-Install Web App\nVercel Deployment"]
```

#### 1. Functionality
WattWatch satisfies all sixteen functional requirements defined in Chapter 3. The system captures true-RMS electrical signals, subtracts hardware baseline consumption, provides secure SHA-256 authenticated RPC ingestion, executes NILM active load matching, enforces multi-tier budget tracking, and exports formatted PDF summaries. Row-Level Security (`public.is_verified_user()`) prevents unauthorized cross-user data leakage.

#### 2. Reliability
The system demonstrated outstanding software and firmware reliability during repeated trials. During simulated blackout recovery, the ESP32 fast-boot (8-second timeout) reliably prevented captive portal freezes and maintained continuous local OLED measurement. Cumulative energy remained preserved in the PZEM non-volatile hardware register. Continuous 24-hour soaking tests completed with zero memory leaks, buffer overflows, or database crashes.

#### 3. Usability
The web interface was developed with a mobile-first, user-centered approach. By translating raw technical electrical parameters into plain-language metrics (e.g., estimated monthly pesos, active appliance badges, and semantic color-coded budget warnings), the system minimizes cognitive load for non-technical homeowners. The interface complies with WCAG AA contrast standards and supports touch-friendly controls.

#### 4. Efficiency
The software architecture operates with high computational efficiency. ESP32 JSON payloads average $<180\text{ bytes}$, minimizing Wi-Fi channel bandwidth. Web client calculations execute in $<5\text{ms}$ on standard smartphones. Telemetry propagation over WebSockets consistently averages $0.642\text{s}$ with a low coefficient of variation ($CV = 5.92\%$).

#### 5. Maintainability
The codebase is structured according to modular architectural best practices. Firmware logic is compartmentalized into discrete functions (`readPzem()`, `updateOled()`, `sendTelemetry()`). The Next.js frontend separates API client hooks (`useDeviceTelemetry`), mathematical calculators (`calculations.ts`), and view components (`DashboardView`, `AnalysisView`). Full TypeScript type safety ensures that future feature additions can be made without regression.

#### 6. Portability
The Next.js 15 web application is accessible across any modern web browser (Google Chrome, Mozilla Firefox, Safari, Microsoft Edge) without requiring native app store downloads or local software installation. The responsive layout dynamically adapts between small smartphones (360px), tablets, and desktop displays. The cloud backend is deployed on Supabase PostgreSQL, enabling seamless cloud portability and global scaling.
