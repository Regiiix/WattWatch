# WattWatch Hardware Specifications & Electrical Wiring Guide

> **System**: WattWatch Smart Electricity Extension Meter & Appliance Disaggregation System  
> **Document**: Hardware Architecture, Component Specifications, and Electrical Wiring Runbook  
> **Hardware Revision**: Rev 2.0 (WAGO 221-413 Splicing & I2C LCD 1602 Edition)  
> **Date**: November 2026  
> **Target Platform**: 230V AC 60Hz Single-Phase Residential Installations (Philippine Grid)

---

## 1. Executive Summary & Hardware Overview

The **WattWatch** smart electricity meter is an IoT embedded edge device engineered to deliver appliance-level true-RMS electrical metrology, autonomous threshold safety protection, dual-stage physical and digital visualization, and cloud-synchronized analytics.

### Key Architectural Upgrades in Revision 2.0:
1. **WAGO 221-413 Compact Splicing Lever Nuts**: Completely replaced hazardous twist-on wire nuts and loose screw terminals with maintenance-free, vibration-proof CAGE CLAMP lever nuts rated at 450V / 32A.
2. **I2C LCD 1602 Character Display Board**: Upgraded from fragile 0.96" OLEDs to an industrial HD44780-compatible 16x2 character LCD backed by a PCF8574 I2C adapter board (`0x27` address) over ESP32 GPIO21 (SDA) and GPIO22 (SCL).
3. **True-RMS AC Metrology with Optical Isolation**: Integrated the Peacefair PZEM-004T v3.0 module with built-in optocouplers (PC817) and an external 100A split-core current transformer (CT) for non-invasive sensing.
4. **Autonomous Hardware Acoustic Watchdog**: Connected a 5V passive piezoelectric buzzer on ESP32 GPIO18 delivering instant, sub-second auditory alarms at 800W (Caution) and 1000W (Critical Overload).
5. **IP65 Waterproof ABS Enclosure**: Encapsulated all components in a sealed flame-retardant ABS case with rubber gaskets and PG9/PG11 cable compression glands.

---

## 2. Complete Hardware Bill of Materials (BOM)

| Item # | Component Name | Model / Specification | Operating Ratings | Qty | Primary Function |
| :---: | :--- | :--- | :--- | :---: | :--- |
| **1** | **Embedded Microcontroller** | Espressif ESP32 NodeMCU-32S | 240 MHz Dual-Core, 520KB SRAM, 4MB Flash | 1 | Edge computing, UART/I2C, FreeRTOS, Wi-Fi HTTPS RPC |
| **2** | **AC Metrology Sensor** | Peacefair PZEM-004T v3.0 | 80–260V AC, 0–100A, 0–23kW, 45–65Hz | 1 | True-RMS V, I, P, E, Freq, PF via Modbus-RTU |
| **3** | **Split-Core CT Sensor** | PZEM 100A Split-Core CT | 100A : 50mA secondary ratio, ferrite core | 1 | Non-invasive current sensing clamped around Live line |
| **4** | **Splicing Lever Nuts** | WAGO 221-413 (3-Conductor) | 450V AC, 32A continuous, 24–12 AWG | 2 | Vibration-proof tool-free AC Line & Neutral branching |
| **5** | **Insulated Mains Wiring** | 18 AWG Stranded Copper Wire | 300V/600V, 105°C PVC (Red: Line, Black: N) | 1.5m | High-voltage mains distribution and voltage sensing |
| **6** | **I2C Character LCD Display** | LCD 1602 + PCF8574 I2C Backpack | 16x2 Characters, 5V DC, I2C Bus @ `0x27` | 1 | Physical display for live V/A/W, Wi-Fi IP, and status |
| **7** | **Isolated Power Supply** | Hi-Link HLK-PM01 / Step-Down | 100–240V AC In, 5.0V DC @ 2.0A Out (10W) | 1 | Galvanically isolated 5V rail for ESP32, PZEM, LCD |
| **8** | **Piezo Audio Buzzer** | 5V Passive Piezoelectric Buzzer | 5V DC, 85 dB @ 10cm, 1–2.5 kHz tone | 1 | Acoustic alarm for 800W Caution & 1000W Overload |
| **9** | **Appliance Receptacle** | Philippine NEMA 1-15 / 5-15 Outlet | 250V AC, 10A / 15A rating, heavy-duty brass | 1 | Pass-through socket connecting monitored appliance |
| **10** | **AC Mains Cord & Plug** | Grounded Heavy-Duty AC Plug | 250V AC, 10A rating, rubber jacket | 1 | Mains power supply to 230V residential wall outlet |
| **11** | **Waterproof Enclosure** | IP65 ABS Thermoplastic Box | Flame-retardant ABS, rubber gasket, screws | 1 | Dust, water, and mechanical touch safety enclosure |
| **12** | **Cable Glands** | PG9 / PG11 Nylon Cable Glands | Nylon PA66, EPDM washer, 4–10mm clamp | 2 | Strain-relieved cable ingress and egress |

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
                        | I2C LCD 1602 VCC|                 | I2C LCD 1602 GND|
                        +-----------------+                 +-----------------+
                                 |                                   |
                                 v                                   v
                        +-----------------+                 +-----------------+
                        | ESP32 VIN (5V)  |                 | ESP32 GND (0V)  |
                        +--------+--------+                 +--------+--------+
                                 |                                   |
                  +--------------+---------------+                   |
                  | UART2 Serial  | I2C Two-Wire | PWM Alert         |
                  | (9600 Baud)   | (Addr: 0x27) | (GPIO 18)         |
                  v               v              v                   v
            +-----------+   +-----------+  +-------------+     +-------------+
            | PZEM-004T |   | LCD 1602  |  | Piezo Buzzer|     | Common Star |
            | TX2 / RX2 |   | SDA / SCL |  | Signal (+)  |     | Ground (0V) |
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
| **5V Isolated Supply** | +5V Output | **I2C LCD 1602** | VCC Pin | 22 AWG Red | +5.0V DC | Powers HD44780 controller and LED backlight |
| **5V Isolated Supply** | GND Output | **ESP32 NodeMCU** | GND Pin | 22 AWG Black | 0V (DC Common) | Master system ground return plane |
| **5V Isolated Supply** | GND Output | **PZEM-004T Module** | GND Pin | 22 AWG Black | 0V (DC Common) | PZEM logic ground return |
| **5V Isolated Supply** | GND Output | **I2C LCD 1602** | GND Pin | 22 AWG Black | 0V (DC Common) | LCD controller ground return |
| **PZEM-004T Module** | TX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 16 (RX2) | 24 AWG Yellow | 3.3V/5V Serial | UART2 Data: PZEM sends Modbus-RTU frames to ESP32 |
| **PZEM-004T Module** | RX (Opto-Isolated)| **ESP32 NodeMCU** | GPIO 17 (TX2) | 24 AWG Green | 3.3V/5V Serial | UART2 Data: ESP32 sends polling commands to PZEM |
| **I2C LCD 1602** | SDA Pin | **ESP32 NodeMCU** | GPIO 21 (SDA) | 24 AWG Blue | 3.3V I2C Data | I2C Serial Data Bus communication at address `0x27` |
| **I2C LCD 1602** | SCL Pin | **ESP32 NodeMCU** | GPIO 22 (SCL) | 24 AWG Yellow | 3.3V I2C Clock | I2C Serial Clock Bus synchronization |
| **Passive Buzzer** | Positive (+) | **ESP32 NodeMCU** | GPIO 18 | 24 AWG Purple | PWM Pulse | Acoustic alarm: 800W Caution / 1000W Critical Overload |
| **Passive Buzzer** | Negative (-) | **ESP32 NodeMCU** | GND Pin | 24 AWG Black | 0V (DC Common) | Buzzer ground return |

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
2. Route regulated +5.0V DC to ESP32 `VIN`, PZEM `VCC`, and I2C LCD `VCC`.
3. Connect all low-voltage GND lines to a star ground point on ESP32 `GND`.

### Phase 4: PZEM-004T to ESP32 UART2 Interconnection
1. Connect PZEM `TX` to ESP32 `GPIO 16` (`RX2`).
2. Connect PZEM `RX` to ESP32 `GPIO 17` (`TX2`).
3. Modbus-RTU communication runs at 9600 baud, 8 data bits, no parity, 1 stop bit (8-N-1).

### Phase 5: I2C LCD 1602 Display Wiring & Contrast Tuning
1. Connect PCF8574 backpack `SDA` to ESP32 `GPIO 21`.
2. Connect PCF8574 backpack `SCL` to ESP32 `GPIO 22`.
3. Verify the 2-pin backlight jumper is seated.
4. Rotate the blue trimmer potentiometer on the rear of the PCF8574 board until alphanumeric characters appear sharp and crisp against the blue backlight.

### Phase 6: Passive Buzzer Watchdog Integration
1. Connect buzzer positive (+) to ESP32 `GPIO 18`.
2. Connect buzzer negative (-) to digital `GND`.
3. PWM frequency: 1000 Hz pulsed for 800W Caution; 2500 Hz siren for 1000W Critical Overload.

### Phase 7: IP65 ABS Enclosure Packaging
1. Secure high-voltage components (WAGO nuts, PZEM high-voltage side, AC-DC converter) in the bottom compartment.
2. Secure low-voltage electronics (ESP32, LCD, buzzer) in the upper compartment, maintaining at least **15 mm physical clearance** from AC mains terminals.
3. Tighten PG9/PG11 cable glands until internal rubber bushings seal tightly around cables.

---

## 6. I2C LCD 1602 Display Operating State Machine

```
+---------------------------------------------------------------------------------------+
| State 1: Boot & System Initialization                                                 |
| Shows initial firmware loading, FreeRTOS boot, and peripheral checks.                |
+---------------------------------------------------------------------------------------+
| Starting                                                                              |
| WattWatch...                                                                          |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 2: Wi-Fi Setup Captive Portal Mode                                              |
| Displayed when Wi-Fi credentials are unset. Directs user to the setup AP.            |
+---------------------------------------------------------------------------------------+
| Wi-Fi setup                                                                           |
| WattWatch-Setup                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 3: Autonomous Offline Monitoring Mode                                          |
| Activated after 60s blackout grace period. Operates fully offline without Wi-Fi.      |
+---------------------------------------------------------------------------------------+
| V: 228.4V [Off]                                                                       |
| 0.58A    132.5W                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 4: Online Ready / Awaiting User Direct Account Pairing                          |
| Connected to Wi-Fi, waiting for 1-Click Direct Pairing in the web app.                |
+---------------------------------------------------------------------------------------+
| WattWatch Ready                                                                       |
| ID:smart-wire-01                                                                      |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 5: Cloud Active Synchronized Telemetry Mode                                     |
| Normal paired operation. 2-second cloud telemetry sync to Supabase.                  |
+---------------------------------------------------------------------------------------+
| V: 230.1V [Cld]                                                                       |
| 1.25A    287.0W                                                                       |
+---------------------------------------------------------------------------------------+

+---------------------------------------------------------------------------------------+
| State 6: Metrology Sensor Diagnostic Fault State                                      |
| Displayed when PZEM returns NaN or UART communication fails.                          |
+---------------------------------------------------------------------------------------+
| PZEM not detect                                                                       |
| Check wiring                                                                          |
+---------------------------------------------------------------------------------------+
```

---

## 7. Electrical Safety, Code Compliance & Thermal Standards

- **Philippine Electrical Code (PEC Part 1)**: Conductor ampacity of 18 AWG copper (10A continuous / 2300W @ 230V) safely exceeds the 1000W maximum system safety threshold.
- **WAGO CAGE CLAMP Technology**: Gas-tight, spring-loaded clamping provides constant contact pressure regardless of temperature cycling or mechanical vibration.
- **Optical Isolation (IEC 61010-1)**: 3000V AC dielectric isolation between high-voltage AC mains and low-voltage digital processing protects human users and computer USB ports.
- **Edge Watchdog Safety Alarms**:
  - **800W Caution Threshold**: Intermittent pulsed audio chirp (1.0 kHz, 150 ms pulse every 1.0s).
  - **1000W Critical Overload**: Continuous 2.5 kHz emergency siren.

---

## 8. Hardware Acceptance Testing & Diagnostic Checklist

| Test Phase | Procedure | Nominal Pass Condition | Corrective Action If Failed |
| :--- | :--- | :--- | :--- |
| **1. Cold Continuity** | Measure DC resistance between Line and Neutral with DMM while unplugged | Open circuit (> 10 MΩ) | Check for shorted strands in WAGO splices or AC-DC converter input |
| **2. Isolation Test** | Measure DC resistance between AC Line and ESP32 GND / USB shell | Infinite resistance (Open circuit) | Immediate stop. Inspect optical isolation barrier on PZEM and converter |
| **3. WAGO Conductor Check** | Visually verify 11 mm strip seating through transparent WAGO case | Zero bare copper exposed outside housing | Re-strip wire to 11 mm and re-clamp lever |
| **4. CT Clamp Check** | Verify CT is clamped around ONLY the single Red Line wire | Single conductor enclosed; latch snapped | Unclamp and remove Neutral wire if enclosed together |
| **5. USB Logic Pre-Test** | Power via Micro-USB with AC mains unplugged | ESP32 boots; LCD backlight illuminates | Adjust PCF8574 contrast potentiometer if text is not visible |
| **6. AC Mains Test** | Plug into 230V outlet with no load connected | LCD shows ~230V, 0.00A, 0.0W | If 'PZEM not detect', verify GPIO16 (RX2) and GPIO17 (TX2) wiring |
| **7. Calibration Load** | Connect known 60W bulb or fan | Measured power within ±1.5% of reference meter | Run 10-second zero-load baseline subtraction in web dashboard |
