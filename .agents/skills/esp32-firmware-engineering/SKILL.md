---
name: esp32-firmware-engineering
description: >-
  Technical runbook for configuring, compiling, flashing, and diagnosing the WattWatch ESP32 firmware.
  Use when modifying firmware/smart_meter/smart_meter.ino, updating partition tables, debugging
  PZEM-004T serial communication, or resolving Wi-Fi captive portal issues.
---

# ESP32 Firmware Engineering & Flashing Runbook (Supabase Edition)

This skill guides development, configuration, compilation, and flashing of the WattWatch ESP32 firmware for the monitored smart extension-wire circuit connecting to Supabase.

## Hardware & Pinout Specifications

- **Microcontroller**: ESP32 Dev Module (WROOM-32 or similar 30-pin/38-pin board).
- **Power Sensor**: PZEM-004T v3.0 (AC 80-260V, 0-100A).
  - ESP32 GPIO 16 (RX2) $\rightarrow$ PZEM TX
  - ESP32 GPIO 17 (TX2) $\rightarrow$ PZEM RX
  - PZEM 5V $\rightarrow$ ESP32 5V (VIN) rail
  - PZEM GND $\rightarrow$ Common GND
- **Display**: 20x4 HD44780 character LCD with PCF8574 I2C backpack.
  - ESP32 GPIO 21 $\rightarrow$ SDA
  - ESP32 GPIO 22 $\rightarrow$ SCL
  - Address: `0x27` (`LCD_I2C_ADDR` in `config.h`; some backpacks use `0x3F`)
  - Power the backpack from 5V (VIN); I2C clock is 100 kHz
- **UART Baud Rate**: 115200 (Serial Monitor).

## Arduino IDE Configuration

1. **Board Selection**: `Tools > Board > ESP32 Arduino > ESP32 Dev Module`.
2. **Partition Scheme**:
   - Choose `Tools > Partition Scheme > Huge APP (3MB No OTA/1MB SPIFFS)` or select `Custom` using `firmware/smart_meter/partitions.csv`.
3. **Required Libraries**:
   - `WiFiManager` (by tzapu)
   - `LiquidCrystal I2C` (by Frank de Brabander)
   - `PZEM004Tv30` (by Mandar / Jakub)
   - *(Native to ESP32 Core)*: `WiFiClientSecure`, `HTTPClient`, `WiFi`, `Wire`

## Flashing & Provisioning Sequence

1. **Device Authentication**:
   - Run `npm run provision` to populate [firmware/smart_meter/secrets.h](../../firmware/smart_meter/secrets.h) with `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and permanent `DEVICE_API_KEY`.
   - Never hardcode user email/passwords into the microcontroller.
2. **Wi-Fi Provisioning (WiFiManager)**:
   - On initial power-up or network migration, the ESP32 launches an AP named `WattWatch-Setup`.
   - Connect a phone or PC to `WattWatch-Setup`, navigate to `192.168.4.1`, and input local Wi-Fi credentials.
   - To force Wi-Fi reset for re-provisioning, un-comment `wifiManager.resetSettings();` once in `setup()`, flash, then re-comment and flash again.
3. **Pairing Handshake & LCD Status**:
   - On boot, while online and awaiting an active user lease (`!hasPairedUser`), the 20x4 LCD displays `WattWatch Ready / Needs Pairing / Connect in Web App / Device: smart-wire-01` (no pairing code is displayed on the LCD).
   - Every 2 seconds, the ESP32 sends live telemetry to `/rest/v1/rpc/ingest_device_telemetry` using its permanent `DEVICE_API_KEY`.
   - The user clicks **Connect Smart Plug** in the web dashboard (`PairModal.tsx`), which verifies live hardware presence within the 25-second freshness gate (`/api/device/pair`) and grants a renewable 24-hour hardware lease.
   - Upon lease confirmation (`hasPairedUser == true`), the LCD switches to live `V: [Cloud]`, `I`, `P`, and `E` display (or `V: [Offline]` if operating autonomously offline after the 60-second grace period).

## Pre-Flight AC Safety Checklist

Before connecting AC mains voltage:
- [ ] Confirm no exposed 220V AC wiring or terminals.
- [ ] Verify neutral and line leads match the PZEM-004T terminal block markings.
- [ ] Ensure current transformer (CT) clamp is clipped around **only one wire** (Line wire), not both conductors.
- [ ] Inspect enclosure strain relief and insulation.
- [ ] Review [firmware/HARDWARE_VALIDATION.md](../../firmware/HARDWARE_VALIDATION.md) for pre-power testing evidence.
