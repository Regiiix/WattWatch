# WattWatch Hardware Specifications & Electrical Wiring Guide

> **System**: WattWatch Smart Electricity Extension Meter & Appliance Disaggregation System  
> **Document**: Hardware Architecture, Component Specifications, and Electrical Wiring Runbook  
> **Hardware Revision**: Rev 2.1 (WAGO 221-413 Splicing & SSD1306 128x64 I2C OLED Edition)  
> **Date**: November 2026  
> **Target Platform**: 230V AC 60Hz Single-Phase Residential Installations (Philippine Grid)

---

## 1. Executive Summary & Hardware Overview

The **WattWatch** smart electricity meter is an IoT embedded edge device engineered to deliver appliance-level true-RMS electrical metrology, autonomous threshold safety protection, dual-stage physical OLED and web dashboard visualization, and cloud-synchronized analytics.

### Key Architectural Upgrades in Revision 2.1:
1. **WAGO 221-413 Compact Splicing Lever Nuts**: Maintenance-free, vibration-proof CAGE CLAMP lever nuts rated at 450V / 32A for Line and Neutral branching.
2. **SSD1306 0.96" 128x64 I2C OLED Display (`0x3C`)**: High-contrast graphical OLED over ESP32 `GPIO 21` (SDA) and `GPIO 22` (SCL) supporting multi-page telemetry, Wi-Fi setup instructions, offline ring-buffer count (`60` slots), and inverted high-load warning banners.
3. **True-RMS AC Metrology with Optical Isolation**: Integrated Peacefair PZEM-004T v3.0 module (`UART2` on `GPIO 16/17`) with built-in optocouplers (`PC817`) and an external 100A split-core current transformer (`CT`) for non-invasive sensing.
4. **Physical Control & Dual-Core Non-Blocking Architecture**: On-board `BOOT` tactile button (`GPIO 0`: short press cycles 3 OLED pages, 4-second hold resets saved Wi-Fi credentials), FreeRTOS **Core 1** handling PZEM sampling + OLED rendering, and **Core 0** handling persistent TLS cloud synchronization + offline queue flushing.
5. **High-Load Safety Thresholds**: Multi-tier electrical protection enforced simultaneously across ESP32 OLED alerts (`>= 1800W` Caution, `>= 2200W` Critical Overload) and web dashboard banners (`1500W` Safe, `1800W` Caution, `2200W` Critical, `2400W` Prohibited).

---

## 2. Complete Hardware Bill of Materials (BOM)

| Item # | Component Name | Model / Specification | Operating Ratings | Qty | Primary Function |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **1** | **Embedded Microcontroller** | Espressif ESP32 NodeMCU-32S | 240 MHz Dual-Core, 520KB SRAM, 4MB Flash | 1 | Dual-core FreeRTOS edge computing (`Core 0` sync, `Core 1` I/O), UART/I2C |
| **2** | **AC Metrology Sensor** | Peacefair PZEM-004T v3.0 | 80–260V AC, 0–100A, 0–23kW, 45–65Hz | 1 | True-RMS V, I, P, E, Freq, PF via Modbus-RTU |
| **3** | **Split-Core CT Sensor** | PZEM 100A Split-Core CT | 100A : 50mA secondary ratio, ferrite core | 1 | Non-invasive current sensing clamped around Live line |
| **4** | **Splicing Lever Nuts** | WAGO 221-413 (3-Conductor) | 450V AC, 32A continuous, 24–12 AWG | 2 | Vibration-proof tool-free AC Line & Neutral branching |
| **5** | **Insulated Mains Wiring** | 18 AWG Stranded Copper Wire | 300V/600V, 105°C PVC (Red: Line, Black: N) | 1.5m | High-voltage mains distribution and voltage sensing |
| **6** | **I2C Graphical OLED Display** | SSD1306 0.96" I2C OLED | 128x64 Pixels, 3.3V/5V DC, I2C Bus @ `0x3C` | 1 | Multi-page live V/A/W/PF/kWh, Wi-Fi status & safety alerts |
| **7** | **Isolated Power Supply** | Hi-Link HLK-PM01 / Step-Down | 100–240V AC In, 5.0V DC @ 2.0A Out (10W) | 1 | Galvanically isolated 5V rail for ESP32, PZEM, OLED |
| **8** | **Appliance Receptacle** | Philippine NEMA 1-15 / 5-15 Outlet | 250V AC, 10A / 15A rating, heavy-duty brass | 1 | Pass-through socket connecting monitored appliance |
| **9** | **AC Mains Cord & Plug** | Grounded Heavy-Duty AC Plug | 250V AC, 10A rating, rubber jacket | 1 | Mains power supply to 230V residential wall outlet |
| **10** | **Protective Enclosure** | Insulated Thermoplastic Box | Flame-retardant ABS, cable strain relief | 1 | Dust and mechanical touch safety enclosure |
| **11** | **Cable Glands** | PG9 / PG11 Nylon Cable Glands | Nylon PA66, EPDM washer, 4–10mm clamp | 2 | Strain-relieved cable ingress and egress |

---

## 3. Electrical Wiring Architecture & Domain Partitioning

```
+========================================================================================+
|                       HIGH-VOLTAGE AC MAINS DOMAIN (230V AC 60Hz)                     |
+========================================================================================+
                                          |
                        +-----------------+-----------------+
                        | 230V AC Mains Plug (Wall Outlet)  |
                        +-----------------+-----------------+
                                          |
                [Live / Line - Red 18 AWG]|  [Neutral - Black 18 AWG]
                                          |  |
               +--------------------------+  +--------------------------+
               |                                                        |
               v                                                        v
      +-------------------+                                    +-------------------+
      | WAGO 221-413 (#1) |                                    | WAGO 221-413 (#2) |
      | Line Distribution |                                    | Neut Distribution |
      +---------+---------+                                    +---------+---------+
       |        |        |                                      |        |        |
       |        |        +--> [AC-DC 5V Converter (L)]          |        |        +--> [AC-DC 5V Converter (N)]
       |        |                                               |        |
       |        +-----------> [PZEM-004T Screw (L)]             |        +-----------> [PZEM-004T Screw (N)]
       |                                                        |
       v                                                        v
    (Through 100A CT) -----------------------------------> [Monitored Appliance Socket]
            |
            | (Magnetic Induction)
            v
     [PZEM-004T CT Port]

========================= OPTICAL ISOLATION BARRIER (PC817) =============================

+========================================================================================+
|                       LOW-VOLTAGE DC LOGIC DOMAIN (5.0V / 3.3V DC)                     |
+========================================================================================+
                                          |
                        +-----------------+-----------------+
                        |  Isolated 5V 2A AC-DC Converter   |
                        +-----------------+-----------------+
                                          |
                        +-----------------+-----------------+
                        | +5V DC Supply Rail                | GND Common Return
                        +--------+--------+                 +--------+--------+
                                 |        |                          |        |
                                 |        v                          |        v
                                 |   +----------------+              |   +----------------+
                                 |   | PZEM-004T VCC  |              |   | PZEM-004T GND  |
                                 |   +----------------+              |   +----------------+
                                 |                                   |
                                 v                                   v
                        +-----------------+                 +-----------------+
                        | 0.96" OLED VCC  |                 | 0.96" OLED GND  |
                        | (3.3V Logic)    |                 |                 |
                        +-----------------+                 +-----------------+
                                 |                                   |
                                 v                                   v
                        +-----------------+                 +-----------------+
                        | ESP32 VIN / 3V3 |                 | ESP32 GND (0V)  |
                        +--------+--------+                 +--------+--------+
                                 |                                   |
                  +--------------+---------------+                   |
                  | UART2 Serial  | I2C Two-Wire | Onboard Input     |
                  | (9600 Baud)   | (Addr: 0x3C) | (GPIO 0 BOOT)     |
                  v               v              v                   v
            +-----------+   +-----------+  +-------------+     +-------------+
            | PZEM-004T |   | SSD1306   |  | Wi-Fi Reset |     | Common Star |
            | TX2 / RX2 |   | SDA / SCL |  | Hold 4s     |     | Ground (0V) |
            +-----------+   +-----------+  +-------------+     +-------------+
```

---

## 4. Master Pinout & Interconnection Table

| Source Component | Source Pin | Target Component | Target Pin | Wire Gauge & Color | Signal / Voltage | Functional Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AC Mains Cord** | Live (L) Lead | **WAGO 221-413 (#1)** | Terminal 1 | 18 AWG Red | 230V AC 60Hz | Mains phase supply to central Live distribution lever nut |
| **WAGO 221-413 (#1)** | Terminal 2 | **PZEM-004T Module** | Screw Block (L) | 18 AWG Red | 230V AC Phase | AC voltage sensing Live conductor |
| **WAGO 221-413 (#1)** | Terminal 3 | **5V Isolated Supply** | AC Input (L) | 18 AWG Red | 230V AC Phase | Supplies 230V AC Live to isolated power converter |
| **AC Mains Cord** | Neutral (N) Lead | **WAGO 221-413 (#2)** | Terminal 1 | 18 AWG Black | 230V AC Neutral | Mains return to central Neutral distribution lever nut |
| **WAGO 221-413 (#2)** | Terminal 2 | **PZEM-004T Module** | Screw Block (N) | 18 AWG Black | 230V AC Neutral | AC voltage sensing Neutral conductor |
| **WAGO 221-413 (#2)** | Terminal 3 | **5V Isolated Supply** | AC Input (N) | 18 AWG Black | 230V AC Neutral | Supplies 230V AC Neutral to isolated power converter |
| **100A Split-Core CT** | Black Wire (k) | **PZEM-004T Module** | CT Terminal 1 | 22 AWG Twisted | Secondary mA | Current transformer secondary inductive signal |
| **100A Split-Core CT** | White Wire (l) | **PZEM-004T Module** | CT Terminal 2 | 22 AWG Twisted | Secondary mA | Current transformer secondary signal return |
| **5V Isolated Supply** | +5V Output | **ESP32 NodeMCU** | VIN Pin | 22 AWG Red | +5.0V DC | Primary DC supply to ESP32 onboard regulator |
| **5V Isolated Supply** | +5V Output | **PZEM-004T Module** | VCC Pin | 22 AWG Red | +5.0V DC | Powers PZEM optocouplers and serial transceiver |
| **ESP32 NodeMCU** | 3V3 Pin (or 5V) | **SSD1306 0.96" OLED** | VCC Pin | 24 AWG Red | +3.3V DC | Powers SSD1306 controller and self-lit OLED matrix |
| **5V Isolated Supply** | GND Output | **ESP32 NodeMCU** | GND Pin | 22 AWG Black | 0V (DC Common) | Master system ground return plane |
| **5V Isolated Supply** | GND Output | **PZEM-004T Module** | GND Pin | 22 AWG Black | 0V (DC Common) | PZEM logic ground return |
| **ESP32 NodeMCU** | GND Pin | **SSD1306 0.96" OLED** | GND Pin | 24 AWG Black | 0V (DC Common) | OLED display ground return |
| **PZEM-004T Module** | TX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 16 (RX2) | 24 AWG Yellow | 3.3V/5V Serial | UART2 Data: PZEM sends Modbus-RTU frames to ESP32 |
| **PZEM-004T Module** | RX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 17 (TX2) | 24 AWG Green | 3.3V/5V Serial | UART2 Data: ESP32 sends polling commands to PZEM |
| **SSD1306 0.96" OLED** | SDA Pin | **ESP32 NodeMCU** | GPIO 21 (SDA) | 24 AWG Blue | 3.3V I2C Data | I2C Serial Data Bus communication at address `0x3C` |
| **SSD1306 0.96" OLED** | SCL Pin | **ESP32 NodeMCU** | GPIO 22 (SCL) | 24 AWG Yellow | 3.3V I2C Clock | I2C Serial Clock Bus synchronization |
| **Onboard Switch** | BOOT (`GPIO 0`) | **ESP32 NodeMCU** | GPIO 0 (Internal Pullup) | Onboard PCB | Active LOW | Hold 4 seconds to clear stored NVS Wi-Fi credentials and open `WattWatch-Setup` portal |

---

## 5. Step-by-Step Hardware Assembly Runbook

### Phase 1: High-Voltage AC Mains & WAGO Lever-Nut Splicing
1. Strip 50 mm of outer jacket from the AC mains power cord.
2. Strip **exactly 11 mm** of insulation from the Red (Live) and Black (Neutral) conductors. Use the molded 11 mm strip gauge on the rear of the WAGO 221 housing to verify strip length.
3. Open the orange lever of **WAGO 221-413 Nut #1 (Live)**. Insert the stripped mains Red Live conductor fully into Terminal 1 until visible through the clear housing. Push the lever down until it snaps flush. Pull gently to confirm clamp engagement.
4. Prepare two 18 AWG Red jumpers (11 mm strip length). Insert jumper #1 into Terminal 2 (feeding PZEM Line screw) and jumper #2 into Terminal 3 (feeding AC-DC converter AC-L). Snap both levers shut.
5. Repeat for **WAGO 221-413 Nut #2 (Neutral)** using the Black Neutral conductor and two 18 AWG Black jumpers.

### Phase 2: PZEM-004T Metrology & Split-Core CT Clamping
1. Secure the Red jumper from WAGO Nut #1 into PZEM-004T screw terminal `L`.
2. Secure the Black jumper from WAGO Nut #2 into PZEM-004T screw terminal `N`.
3. Unlatch the 100A split-core current transformer.
   > **CRITICAL RULE**: Clamp the CT around **ONLY the single Live (Red) wire** feeding the appliance outlet. Never clamp both Live and Neutral conductors inside the CT—opposing magnetic fields will cancel out and read 0 Amperes.
4. Snap the CT core shut until it clicks. Connect the secondary wires to the PZEM CT terminal block.

### Phase 3: Isolated AC-DC Power Converter & DC Power Rail Distribution
1. Connect AC-L and AC-N from WAGO Nut #1 and Nut #2 to the isolated converter AC input terminals.
2. Route regulated +5.0V DC to ESP32 `VIN` and PZEM `VCC`, and power the SSD1306 OLED from ESP32 `3V3` (or regulated 5V depending on module LDO).
3. Connect all low-voltage GND lines to a star ground point on ESP32 `GND`.

### Phase 4: PZEM-004T to ESP32 UART2 Interconnection
1. Connect PZEM `TX` to ESP32 `GPIO 16` (`RX2`).
2. Connect PZEM `RX` to ESP32 `GPIO 17` (`TX2`).
3. Modbus-RTU communication runs at 9600 baud, 8 data bits, no parity, 1 stop bit (8-N-1).

### Phase 5: SSD1306 128x64 I2C OLED Display Wiring
1. Connect OLED `SDA` to ESP32 `GPIO 21`.
2. Connect OLED `SCL` to ESP32 `GPIO 22`.
3. Confirm I2C slave address `0x3C` (`SCREEN_ADDRESS` in `firmware/smart_meter/config.h`). No external contrast potentiometer is required on the self-emissive SSD1306 panel.

### Phase 6: Onboard BOOT Button & Dual-Core Safety Architecture
1. No external piezo buzzer is wired (`GPIO 18` is unused). Overload warnings are rendered visually on the OLED (page 0 safety footer at `>= 1800W` Caution and `> 2200W` Critical Overload) and surfaced in the WattWatch web dashboard.
2. Core 1 polls PZEM-004T via UART2 at 1 Hz and refreshes the SSD1306 display; Core 0 runs the `CloudSync` FreeRTOS task with TLS reuse and a 60-slot offline RAM ring buffer (`10s` downsample cadence).
3. Holding the ESP32 onboard `BOOT` button (`GPIO 0`) for 4 seconds clears saved Wi-Fi NVS credentials and restarts the `WattWatch-Setup` captive portal (`192.168.4.1`).

### Phase 7: IP65 ABS Enclosure Packaging
1. Secure high-voltage components (WAGO nuts, PZEM high-voltage side, AC-DC converter) in the bottom compartment.
2. Secure low-voltage electronics (ESP32 and SSD1306 OLED) in the upper compartment, maintaining at least **15 mm physical clearance** from AC mains terminals.
3. Tighten PG9/PG11 cable glands until internal rubber bushings seal tightly around cables.

---

## 6. SSD1306 128x64 I2C OLED Display Operating State Machine

```
+---------------------------------------------------------------------------------------+
| State 1: Boot & System Initialization                                                 |
| Shows initial firmware loading, FreeRTOS boot, and Wi-Fi auto-reconnect checks.      |
+---------------------------------------------------------------------------------------+
| WattWatch                                                                             |
| Starting up... / Connecting WiFi...                                                   |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 2: Wi-Fi Setup Captive Portal Mode                                              |
| Displayed when Wi-Fi credentials are unset or reset via 4s BOOT button hold.          |
+---------------------------------------------------------------------------------------+
| Wi-Fi Setup Needed                                                                    |
| 1. Join: WattWatch-Setup                                                              |
| 2. Open: 192.168.4.1                                                                  |
| [WiFi Wait / AP Ready]                                                                |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 3: Autonomous Offline Monitoring Mode                                          |
| Activated after 8s Wi-Fi dropout grace period. Queues up to 60 downsampled frames.    |
+---------------------------------------------------------------------------------------+
| LOCAL [Offline]                                                                       |
|  132.5W   | 228.4V | 0.58A | PF:0.99                                                  |
| Saved offline: 4/60                                                                   |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 4: Online Ready / Awaiting Account Pairing (1-Click or 6-Digit PIN)            |
| Connected to Wi-Fi, waiting for 1-Click Direct Claim or optional 6-digit PIN entry.   |
+---------------------------------------------------------------------------------------+
| ONLINE | Pair in App                                                                  |
| Pair Plug in Web App  (or 6-Digit Pairing Code when PIN handshake requested)          |
| Hold BOOT 4s=WiFiRst                                                                  |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 5: Cloud Active Synchronized Telemetry Mode                                     |
| Normal paired operation (pages rotate every 4s across Live, Details, and Plug Status).|
+---------------------------------------------------------------------------------------+
| LIVE | Cloud Synced                                                                   |
|  287.0W   | 230.1V | 1.25A | PF:0.99                                                  |
| ! HIGH LOAD >=1800W! / ! UNPLUG NOW >2200W! (when overload threshold is exceeded)      |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 6: Metrology Sensor Diagnostic Fault State                                      |
| Displayed when PZEM returns NaN voltage or UART2 communication fails.                 |
+---------------------------------------------------------------------------------------+
| Sensor Check: No AC                                                                   |
| Verify RX16/TX17 & Mains                                                              |
+---------------------------------------------------------------------------------------+
```

---

## 7. Electrical Safety, Code Compliance & Thermal Standards

- **Philippine Electrical Code (PEC Part 1)**: Conductor ampacity of 18 AWG copper (10A continuous / 2300W @ 230V) supports residential branch loads up to the **2200W** critical threshold, with continuous monitoring warnings starting at **1800W**.
- **WAGO CAGE CLAMP Technology**: Gas-tight, spring-loaded clamping provides constant contact pressure regardless of temperature cycling or mechanical vibration.
- **Optical Isolation (IEC 61010-1)**: 3000V AC dielectric isolation between high-voltage AC mains and low-voltage digital processing protects human users and computer USB ports.
- **Edge & Web Safety Thresholds**:
  - **1800W Caution Threshold (`LOAD_CAUTION_WATTS`)**: High-load banner in web dashboard and `! HIGH LOAD >=1800W!` alert footer on OLED Page 0.
  - **2200W Critical Overload (`LOAD_CRITICAL_WATTS`)**: Critical danger banner in web dashboard and `! UNPLUG NOW >2200W!` warning footer on OLED Page 0.

---

## 8. Hardware Acceptance Testing & Diagnostic Checklist

| Test Phase | Procedure | Nominal Pass Condition | Corrective Action If Failed |
| :--- | :--- | :--- | :--- |
| **1. Cold Continuity** | Measure DC resistance between Line and Neutral with DMM while unplugged | Open circuit (> 10 MΩ) | Check for shorted strands in WAGO splices or AC-DC converter input |
| **2. Isolation Test** | Measure DC resistance between AC Line and ESP32 GND / USB shell | Infinite resistance (Open circuit) | Immediate stop. Inspect optical isolation barrier on PZEM and converter |
| **3. WAGO Conductor Check** | Visually verify 11 mm strip seating through transparent WAGO case | Zero bare copper exposed outside housing | Re-strip wire to 11 mm and re-clamp lever |
| **4. CT Clamp Check** | Verify CT is clamped around ONLY the single Red Line wire | Single conductor enclosed; latch snapped | Unclamp and remove Neutral wire if enclosed together |
| **5. USB Logic Pre-Test** | Power via Micro-USB with AC mains unplugged | ESP32 boots; SSD1306 OLED renders status text | Verify `GPIO 21` (SDA), `GPIO 22` (SCL), `3.3V`/`GND`, and I2C address `0x3C` |
| **6. AC Mains Test** | Plug into 230V outlet with no load connected | OLED shows ~230V, 0.00A, 0.0W | If sensor check fault appears, verify `GPIO 16` (`RX2`) and `GPIO 17` (`TX2`) wiring |
| **7. Calibration Load** | Connect known 60W bulb or fan | Measured power within ±1.5% of reference meter | Run 10-second zero-load baseline subtraction in web dashboard |
