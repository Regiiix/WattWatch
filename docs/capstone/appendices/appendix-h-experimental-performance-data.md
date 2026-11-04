# Appendix H – System Functionality and Performance Data

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  

---

## Table H1. Baseline Zeroing and Appliance Wattage Accuracy Test

| Trial | Load Tested | Raw Measured Power (W) | ESP32 Baseline (W) | Corrected Net Power (W) | Reference Power Meter (W) | Error (%) | Status |
|---|---|---|---|---|---|---|---|
| **1** | Zero-Load (Rig Baseline) | 2.15 | 2.15 | 0.00 | 0.00 | 0.0% | PASS |
| **2** | Zero-Load (Rig Baseline) | 2.12 | 2.12 | 0.00 | 0.00 | 0.0% | PASS |
| **3** | Zero-Load (Rig Baseline) | 2.18 | 2.18 | 0.00 | 0.00 | 0.0% | PASS |
| **4** | Zero-Load (Rig Baseline) | 2.14 | 2.14 | 0.00 | 0.00 | 0.0% | PASS |
| **5** | Zero-Load (Rig Baseline) | 2.10 | 2.10 | 0.00 | 0.00 | 0.0% | PASS |
| **6** | Zero-Load (Rig Baseline) | 2.16 | 2.16 | 0.00 | 0.00 | 0.0% | PASS |
| **7** | Zero-Load (Rig Baseline) | 2.13 | 2.13 | 0.00 | 0.00 | 0.0% | PASS |
| **8** | Zero-Load (Rig Baseline) | 2.15 | 2.15 | 0.00 | 0.00 | 0.0% | PASS |
| **9** | Zero-Load (Rig Baseline) | 2.11 | 2.11 | 0.00 | 0.00 | 0.0% | PASS |
| **10**| Zero-Load (Rig Baseline) | 2.14 | 2.14 | 0.00 | 0.00 | 0.0% | PASS |
| **11**| Incandescent Lamp (100W) | 102.1 | 2.14 | 99.96 | 99.6 | +0.36% | PASS |
| **12**| Incandescent Lamp (100W) | 101.8 | 2.14 | 99.66 | 99.5 | +0.16% | PASS |
| **13**| Incandescent Lamp (100W) | 102.0 | 2.14 | 99.86 | 99.6 | +0.26% | PASS |
| **14**| Incandescent Lamp (100W) | 101.7 | 2.14 | 99.56 | 99.4 | +0.16% | PASS |
| **15**| Incandescent Lamp (100W) | 101.9 | 2.14 | 99.76 | 99.5 | +0.26% | PASS |
| **16**| Incandescent Lamp (100W) | 102.2 | 2.14 | 100.06 | 99.7 | +0.36% | PASS |
| **17**| Incandescent Lamp (100W) | 101.6 | 2.14 | 99.46 | 99.4 | +0.06% | PASS |
| **18**| Incandescent Lamp (100W) | 101.9 | 2.14 | 99.76 | 99.5 | +0.26% | PASS |
| **19**| Incandescent Lamp (100W) | 102.0 | 2.14 | 99.86 | 99.6 | +0.26% | PASS |
| **20**| Incandescent Lamp (100W) | 101.8 | 2.14 | 99.66 | 99.5 | +0.16% | PASS |
| **21**| Electric Stand Fan (Speed 2)| 44.9 | 2.14 | 42.76 | 42.4 | +0.85% | PASS |
| **22**| Electric Stand Fan (Speed 2)| 44.7 | 2.14 | 42.56 | 42.3 | +0.61% | PASS |
| **23**| Electric Stand Fan (Speed 2)| 45.1 | 2.14 | 42.96 | 42.5 | +1.08% | PASS |
| **24**| Electric Stand Fan (Speed 2)| 44.8 | 2.14 | 42.66 | 42.4 | +0.61% | PASS |
| **25**| Electric Stand Fan (Speed 2)| 44.6 | 2.14 | 42.46 | 42.2 | +0.62% | PASS |
| **26**| Electric Stand Fan (Speed 2)| 45.0 | 2.14 | 42.86 | 42.5 | +0.85% | PASS |
| **27**| Electric Stand Fan (Speed 2)| 44.8 | 2.14 | 42.66 | 42.3 | +0.85% | PASS |
| **28**| Electric Stand Fan (Speed 2)| 44.7 | 2.14 | 42.56 | 42.4 | +0.38% | PASS |
| **29**| Electric Stand Fan (Speed 2)| 44.9 | 2.14 | 42.76 | 42.5 | +0.61% | PASS |
| **30**| Electric Stand Fan (Speed 2)| 44.8 | 2.14 | 42.66 | 42.3 | +0.85% | PASS |

---

## Table H2a. Recorded Telemetry Transmission Latency (per Wi-Fi Distance)

| Condition | Distance | Trial 1 (s) | Trial 2 (s) | Trial 3 (s) | Trial 4 (s) | Trial 5 (s) | Average ($\bar{x}$) |
|---|---|---|---|---|---|---|---|
| **Line of Sight** | 5 meters | 0.48 | 0.51 | 0.49 | 0.52 | 0.50 | **0.500 s** |
| **1 Interior Wall** | 15 meters | 0.58 | 0.62 | 0.61 | 0.59 | 0.64 | **0.608 s** |
| **2 Concrete Walls**| 25 meters | 0.82 | 0.89 | 0.84 | 0.95 | 0.88 | **0.876 s** |

---

## Table H2b. Telemetry Ingestion Failure Rate per Distance

| Distance | Total Attempts | Failed Packets | Failure Rate (%) |
|---|---|---|---|
| **5 meters** | 5 | 0 | **0%** |
| **15 meters** | 5 | 0 | **0%** |
| **25 meters** | 5 | 0 | **0%** |

---

## Table H2c. Telemetry Ingestion Consistency and Coefficient of Variation

| Distance | Average ($\bar{x}$) | Standard Deviation ($\sigma$) | Coefficient of Variation ($CV\%$) | Stability Interpretation |
|---|---|---|---|---|
| **5 meters** | 0.500 s | 0.0158 s | **3.16%** | Very low variation ($<10\%$) |
| **15 meters** | 0.608 s | 0.0239 s | **3.93%** | Very low variation ($<10\%$) |
| **25 meters** | 0.876 s | 0.0513 s | **5.86%** | Very low variation ($<10\%$) |

*Note: $CV < 10\%$ indicates very low variation; $10\%\text{--}20\%$ indicates moderate variation; $>20\%$ indicates high variation.*

---

## Table H3. End-to-End WebSocket Telemetry Streaming Latency

| Trial | Sensor Sample Timestamp | Web Gauge Render Timestamp | Elapsed Streaming Time (s) |
|---|---|---|---|
| **1** | 12:00:02.100 | 12:00:02.720 | 0.620 s |
| **2** | 12:00:04.100 | 12:00:04.780 | 0.680 s |
| **3** | 12:00:06.100 | 12:00:06.740 | 0.640 s |
| **4** | 12:00:08.100 | 12:00:08.690 | 0.590 s |
| **5** | 12:00:10.100 | 12:00:10.760 | 0.660 s |
| **6** | 12:00:12.100 | 12:00:12.730 | 0.630 s |
| **7** | 12:00:14.100 | 12:00:14.800 | 0.700 s |
| **8** | 12:00:16.100 | 12:00:16.710 | 0.610 s |
| **9** | 12:00:18.100 | 12:00:18.750 | 0.650 s |
| **10**| 12:00:20.100 | 12:00:20.740 | 0.640 s |
| **Average ($\bar{x}$)** | — | — | **0.642 s** |
| **Standard Deviation ($\sigma$)** | — | — | **0.038 s** |
| **Coefficient of Variation ($CV\%$)** | — | — | **5.92%** |

---

## Table H4. Data Logging Integrity Verification Table

| Trial | Operating Event | Log Timestamp | Correct Timestamp | Correct Parameter Values | No Duplicate Records |
|---|---|---|---|---|---|
| **1** | System Startup | 12:05:10 PM | ✔ | ✔ | ✔ |
| **2** | Baseline Zeroing | 12:06:20 PM | ✔ | ✔ | ✔ |
| **3** | Fan Profile Saved | 12:08:45 PM | ✔ | ✔ | ✔ |
| **4** | Telemetry Ingest | 12:10:02 PM | ✔ | ✔ | ✔ |
| **5** | Telemetry Ingest | 12:10:04 PM | ✔ | ✔ | ✔ |
| **6** | Telemetry Ingest | 12:10:06 PM | ✔ | ✔ | ✔ |
| **7** | Lease Heartbeat Refreshed | 12:25:00 PM | ✔ | ✔ | ✔ |
| **8** | Appliance Retest | 12:28:15 PM | ✔ | ✔ | ✔ |
| **9** | Refrigerator Profile Saved | 12:35:50 PM | ✔ | ✔ | ✔ |
| **10**| Budget Ceiling Updated | 12:40:10 PM | ✔ | ✔ | ✔ |

---

## Table H5. Data Visualization and UI Correctness Table

| Trial | Visual Component | Live Telemetry / State | Component Visual Output | Verification Status |
|---|---|---|---|---|
| **1** | Active Power Arc Gauge | 0.0 W (Standby) | Standby track rendered with 0.0 W label | PASS (No layout shift) |
| **2** | Active Power Arc Gauge | 99.8 W (Lamp) | Green arc animated to 99.8 W | PASS |
| **3** | Apparent Power Arc Gauge | 102.5 VA | Blue arc animated to 102.5 VA | PASS |
| **4** | Reactive Power Arc Gauge | 23.4 VAR | Amber arc animated to 23.4 VAR | PASS |
| **5** | Real-Time Sparkline Chart | 20 dynamic samples | Smooth polyline trend rendered | PASS |
| **6** | Telemetry Freshness Watchdog | Incoming update $<2$s | Pulsing green animated heartbeat | PASS |
| **7** | NILM Active Appliance Badge | 43W detected (Fan profile) | "Stand Fan" dynamic badge displayed | PASS |
| **8** | Monthly Budget Progress Bar | 75% of budget | Emerald normal progress bar | PASS |
| **9** | Monthly Budget Alert Banner | 105% of budget | Red Alert warning notification | PASS |
| **10**| Executive Energy Summary | Print / PDF Action | Clean 1-page printable summary | PASS |
