# WattWatch ESP32 Firmware (Supabase Permanent-Key Edition)

`smart_meter/smart_meter.ino` reads the PZEM-004T v3.0 sensor over UART and publishes live electrical telemetry to Supabase PostgreSQL (`public.devices`) every 2 seconds via the `public.ingest_device_telemetry` RPC function.

## Engineering Preflight

This sketch uses the Arduino ESP32 framework with native `<WiFiClientSecure.h>` and `<HTTPClient.h>` (no heavy `FirebaseESP32` library required). Before changing hardware-facing code, record the exact ESP32 variant and board revision, Arduino-ESP32 core version, flash size, partition selection, power rails, and the complete PZEM/OLED wiring. Complete the preflight and evidence table in [`HARDWARE_VALIDATION.md`](HARDWARE_VALIDATION.md) before flashing a changed firmware build or claiming hardware acceptance.

## Required Arduino Libraries

- `WiFiManager` (by tzapu)
- `Adafruit GFX Library`
- `Adafruit SSD1306`
- `PZEM004Tv30`
- *(Built-in to ESP32 Arduino Core)*: `WiFi.h`, `WiFiClientSecure.h`, `HTTPClient.h`, `Wire.h`

## Before Uploading

1. Ensure [`supabase/schema.sql`](../supabase/schema.sql) has been executed in your Supabase SQL Editor.
2. Configure `.env.local` in the project root with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `DEVICE_API_KEY`.
3. Run `npm run provision` from the project root to generate `firmware/smart_meter/secrets.h` with `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and the permanent `DEVICE_API_KEY`. `secrets.h` is ignored by Git.
4. Confirm the PZEM UART and OLED I2C wiring:
   - ESP32 GPIO 16: PZEM TX
   - ESP32 GPIO 17: PZEM RX
   - OLED I2C address: `0x3C` (SDA = GPIO 21, SCL = GPIO 22)

## Permanent Hardware Authentication (No 1-Hour Expiry)

Unlike legacy Firebase Custom Tokens that expired after 1 hour, `DEVICE_API_KEY` is a permanent hardware secret verified against its SHA-256 hash (`device_key_hash`) in `public.devices`.
- Power outages, router reboots, or moving to a new Wi-Fi network via the `WattWatch-Setup` captive portal **never** invalidate the device key.
- You never need to reflash the ESP32 unless you modify C++ firmware code or intentionally rotate the key via `node device-provisioning/provision-device.js --rotate`.

### OLED and Runtime States

The OLED shows the device state as it moves through startup and monitoring:

- `Starting WattWatch...` while the board initializes.
- `Wi-Fi setup / Connect to: / WattWatch-Setup` when first-time setup needs network credentials.
- `WattWatch ready / Mode: Local (Offline)` when router is still booting; enters autonomous local mode immediately.
- `V: ...V [Offline] / I: ... / P: ... / E: ...` during Autonomous Local Mode, displaying live electrical metrics and advancing cumulative energy on the OLED screen even without Wi-Fi.
- `Wi-Fi connected` with the local IP address upon joining Wi-Fi.
- `WattWatch Ready / Needs Pairing / Connect in Web App / Device: smart-wire-01` until an active dashboard user is paired via 1-Click Direct Account Pairing.
- Live Voltage (`V: ... [Cloud]`), Current (`I`), Power (`P`), and Energy (`E`) lines after a valid user pairing lease (`active_until > now()`) is returned by `ingest_device_telemetry`.
- `PZEM not detected / Check wiring` when the sensor returns `NaN` values.

### Supabase RPC Sync Cycle

Every 2 seconds (`sendInterval = 2000`), the firmware sends an HTTPS `POST` request to:
```text
<SUPABASE_URL>/rest/v1/rpc/ingest_device_telemetry
```
with payload:
```json
{
  "p_device_id": "smart-wire-01",
  "p_device_key": "<DEVICE_API_KEY>",
  "p_voltage": 230.10,
  "p_current": 1.250,
  "p_power": 287.00,
  "p_energy": 0.0420,
  "p_frequency": 60.0,
  "p_pf": 0.98,
  "p_pairing_code": null
}
```
Supabase atomically updates `public.devices`, triggers Supabase Realtime (`postgres_changes`) for paired dashboard clients, and returns `{"ok": true, "hasPairedUser": true|false}` so the ESP32 updates its OLED display immediately.
