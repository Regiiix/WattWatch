# Appendix B – Hardware Wiring Tables

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  

---

## 1. Sensor and Microcontroller Interconnections

### Table B1. Connections between PZEM-004T v3.0 Sensor and ESP32 Microcontroller
| PZEM-004T Pin | Wire Color | ESP32 Pin | Function / Description |
|---|---|---|---|
| **VCC** | Red | 5V (VIN) | 5V DC Logic Power Supply |
| **RX** | Orange | GPIO 17 (TX2) | Serial Transmit from ESP32 to Sensor |
| **TX** | Yellow | GPIO 16 (RX2) | Serial Receive from Sensor to ESP32 |
| **GND** | Black | GND | Common Logic Ground |

---

### Table B2. Connections between SSD1306 OLED Display (0.96" I2C) and ESP32 Microcontroller
| SSD1306 OLED Pin | Wire Color | ESP32 Pin | Function / Description |
|---|---|---|---|
| **VCC** | Red | 3.3V | 3.3V DC Display Power Supply |
| **GND** | Black | GND | Common Logic Ground |
| **SCL** | Blue | GPIO 22 (SCL) | I2C Clock Bus Line |
| **SDA** | Green | GPIO 21 (SDA) | I2C Data Bus Line |

---

## 2. AC High-Voltage and Current Transformer (CT) Wiring

### Table B3. High-Voltage AC Mains and Sensor Induction Connections
| Component Terminal | Wire Color / Type | Connection Point | Voltage Rating | Function / Safety Note |
|---|---|---|---|---|
| **AC Line In (Hot / Live)** | Brown (14 AWG) | Screw Terminal L | 220V AC, 60Hz | AC mains live feed from wall plug |
| **AC Neutral In** | Blue (14 AWG) | Screw Terminal N | 220V AC, 60Hz | AC mains neutral return to wall plug |
| **PZEM Voltage Input L** | Red (20 AWG) | Screw Terminal L | 220V AC | Voltage sensing input to PZEM IC |
| **PZEM Voltage Input N** | Black (20 AWG) | Screw Terminal N | 220V AC | Voltage sensing return to PZEM IC |
| **CT Coil (Terminal 1)** | Black (Twisted Pair) | PZEM CT Terminal 1 | Isolated AC | Inductive current signal from transformer |
| **CT Coil (Terminal 2)** | White (Twisted Pair) | PZEM CT Terminal 2 | Isolated AC | Inductive current signal from transformer |
| **Monitored AC Outlet (Live)** | Brown (14 AWG) | Outlet Live Pin | 220V AC | **Routed through CT Toroid center** |
| **Monitored AC Outlet (Neutral)**| Blue (14 AWG) | Outlet Neutral Pin | 220V AC | Direct connection to Neutral bus bar |
| **Ground (Protective Earth)** | Green / Yellow | Outlet Ground Pin | Ground | Direct bond to wall plug Earth terminal |

> [!CAUTION]
> High-voltage 220V AC lines must be completely enclosed within a flame-retardant junction box. Only the isolated low-voltage DC logic and CT secondary coil interface with the ESP32 microcontroller.
