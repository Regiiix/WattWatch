# WattWatch Hardware Documentation

This folder contains the complete engineering documentation, bill of materials (BOM), pinout configurations, and wiring runbooks for the physical **WattWatch Smart Electricity Meter** prototype (Hardware Revision 2.0).

## Available Documents

1. **[`WattWatch_Hardware_Specification_and_Wiring_Guide.docx`](WattWatch_Hardware_Specification_and_Wiring_Guide.docx)**
   - Official publication-formatted Microsoft Word document with styled tables, metadata headers, and complete wiring schematics. Ready for submission or printing.
2. **[`HARDWARE_SPECIFICATIONS_AND_WIRING.md`](HARDWARE_SPECIFICATIONS_AND_WIRING.md)**
   - Full GitHub Flavored Markdown version for immediate reading in the repository, VS Code, or web browsers.

## Key Hardware Specifications (Rev 2.0)

- **Microcontroller**: Espressif ESP32 NodeMCU-32S (Dual-Core 240 MHz, 4MB Flash)
- **Metrology Front-End**: Peacefair PZEM-004T v3.0 (True-RMS, Optically Isolated UART)
- **Current Sensor**: 100A Split-Core Current Transformer (Clamped on Live Line only)
- **Mains Splicing**: Genuine WAGO 221-413 3-Conductor Lever Nuts (450V, 32A, CAGE CLAMP)
- **Mains Wiring**: 18 AWG Stranded Copper (Red = Live/Line, Black = Neutral)
- **Display**: I2C LCD 1602 Character Display (16x2 characters, PCF8574 backpack @ `0x27`, GPIO21/22)
- **Power Supply**: Isolated 5V 2A AC-DC Step-Down Converter (3000V AC galvanic isolation)
- **Acoustic Watchdog**: 5V Passive Piezo Buzzer on GPIO18 (800W Caution / 1000W Critical Overload)
- **Enclosure**: IP65 Waterproof ABS Plastic Box with PG9/PG11 cable glands
