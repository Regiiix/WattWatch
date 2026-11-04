# Appendix C – Hardware Wiring Diagrams

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  

---

## 1. Overall System Wiring Diagram

```text
       +-------------------------------------------------------------+
       |                   WATTWATCH MONITORING RIG                  |
       |                                                             |
       |   +-------------------+              +------------------+   |
       |   |  SSD1306 OLED     |              | PZEM-004T v3.0   |   |
       |   |  128x64 I2C       |              | Energy Sensor    |   |
       |   |                   |              |                  |   |
       |   | VCC GND SCL SDA   |              | 5V RX  TX  GND   |   |
       |   +--+---+---+---+----+              +--+--+---+---+----+   |
       |      |   |   |   |                      |  |   |   |        |
       |      |   |   |   +----------+           |  |   |   |        |
       |      |   |   +--------+     |           |  |   |   |        |
       |      |   |            |     |           |  |   |   |        |
       |   +--+---+------------+-----+-----------+--+---+---+----+   |
       |   | 3V3 GND          D22   D21         VIN D17 D16 GND  |   |
       |   |                                                     |   |
       |   |                ESP32 WROOM-32 MCU                   |   |
       |   |                                                     |   |
       |   |      [USB Port]              [Wi-Fi Antenna]        |   |
       |   +----------+--------------------------+---------------+   |
       |              |                          |                   |
       +--------------|--------------------------|-------------------+
                      |                          |
               (5V DC Adapter)            (2.4GHz Wi-Fi)
                      |
                      v
             AC Mains Wall Outlet
                      |
      +---------------+---------------+
      |                               |
      |   AC LINE (LIVE)              |  AC NEUTRAL
      |   (Brown 14 AWG)              |  (Blue 14 AWG)
      |         |                     |        |
      |         v                     |        |
      |   [CT Toroid Coil]            |        |
      |         |                     |        |
      |         v                     v        v
      |   +------------------------------------+---+
      |   |    MONITORED APPLIANCE OUTLET          |
      |   +----------------------------------------+
```
*Figure C1. Overall wiring architecture of the WattWatch energy monitoring rig.*

---

## 2. Zoomed Wiring Diagrams

### Figure C1a. Zoomed View of ESP32 and SSD1306 OLED Connections
* **Pin D21 (SDA)** connects to the OLED `SDA` pin (green wire).
* **Pin D22 (SCL)** connects to the OLED `SCL` pin (blue wire).
* **3.3V Pin** connects to OLED `VCC` pin (red wire).
* **GND Pin** connects to OLED `GND` pin (black wire).

### Figure C1b. Zoomed View of ESP32 and PZEM-004T UART Connections
* **Pin D16 (RX2)** connects to PZEM `TX` pin (yellow wire).
* **Pin D17 (TX2)** connects to PZEM `RX` pin (orange wire).
* **VIN Pin (5V)** connects to PZEM `5V` pin (red wire).
* **GND Pin** connects to PZEM `GND` pin (black wire).

---

## 3. High-Voltage Isolation and Enclosure Schematic

```text
               +--------------------------------------------------+
               |        FLAME-RETARDANT VENTILATED ENCLOSURE       |
               |                                                  |
               |  +--------------------+  +--------------------+  |
               |  | LOW-VOLTAGE ZONE   |  | HIGH-VOLTAGE ZONE  |  |
               |  |                    |  |                    |  |
               |  | [ESP32 MCU]        |  | [Screw Terminals]  |  |
               |  | [SSD1306 OLED]     |  | [PZEM-004T AC In]  |  |
               |  | [Isolated 5V PSU]  |  | [CT Toroid Ring]   |  |
               |  |                    |  |                    |  |
               |  | < 5V DC Logic      |  | 220V AC Mains      |  |
               |  +---------+----------+  +----------+---------+  |
               |            |                        |            |
               |            +--- PHYSICAL BARRIER ---+            |
               +--------------------------------------------------+
```
*Figure C2. Physical partition between low-voltage DC logic and 220V AC mains terminals inside the enclosure.*
