# WattWatch ESP32 Firmware (Supabase Permanent-Key Edition)

The modular sketch under `smart_meter/` (`smart_meter.ino`, `config.h`, `oled_ui.h`, `offline_queue.h`, `cloud_sync.h`) reads the PZEM-004T v3.0 sensor over UART2 (`Core 1`), renders status on a `128x64` SSD1306 OLED, and publishes live electrical telemetry to Supabase PostgreSQL (`public.devices`) every 2 seconds on `Core 0` via the `public.ingest_device_telemetry` RPC function.

## Engineering Preflight

This sketch uses the Arduino ESP32 framework with native `<WiFiClientSecure.h>` and `<HTTPClient.h>` (no heavy `FirebaseESP32` library required). Before changing hardware-facing code, record the exact ESP32 variant and board revision, Arduino-ESP32 core version, flash size, partition selection (`huge_app`), power rails, and the complete PZEM/OLED wiring. Complete the preflight and evidence table in [`HARDWARE_VALIDATION.md`](HARDWARE_VALIDATION.md) before flashing a changed firmware build or claiming hardware acceptance.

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

The `128x64` SSD1306 I2C OLED (`0x3C`) shows the device state across startup, Wi-Fi provisioning, and live monitoring (`BOOT` short press cycles 3 OLED pages; hold `BOOT` 4 seconds to reset saved Wi-Fi credentials):

- `Starting WattWatch...` while hardware initializes.
- `Wi-Fi Setup Portal / Join: WattWatch-Setup / Open: 192.168.4.1 / Enter Wi-Fi details` when no saved Wi-Fi credentials exist or the user holds `BOOT` for 4s.
- `Reconnecting Wi-Fi... / Local [Offline] in ...s` during the 8-second grace period (`OFFLINE_GRACE_PERIOD_MS = 8000`) when router connectivity drops.
- `Local [Offline]` with `Saved offline: N/60` while buffering up to 60 downsampled samples in the offline ring buffer (`OFFLINE_QUEUE_CAP = 60`).
- `Wi-Fi Connected` with IP address displayed briefly upon joining Wi-Fi.
- `Pair Plug in Web App / Pair: smart-wire-01` when online and awaiting 1-Click Direct Account Pairing in the dashboard.
- `LIVE | Cloud Synced` displaying large-font Watts, Voltage, Current, PF, and cumulative energy (`kWh`).
- `! HIGH LOAD >=1800W!` (inverted header) and `! UNPLUG NOW >2200W!` overload warnings on high load.
- `Online | Plug 0V / Plug Unpowered (0V)` when the wall outlet is unpowered or PZEM-004T returns `NaN`.

### Supabase RPC Sync Cycle

Every 2 seconds (`SEND_INTERVAL_MS = 2000`), `cloudSyncTask` on Core 0 sends an HTTPS `POST` request (plus 1 drained offline-queue sample when available) to:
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
  "p_updated_at_ms": 1794670000000,
  "p_timestamp_source": "ntp"
}
```
Supabase atomically updates `public.devices` with NTP out-of-order protection, logs downsampled history into `device_telemetry_samples`, triggers Supabase Realtime (`postgres_changes`) for paired dashboard clients, and returns `{"ok": true, "hasPairedUser": true|false}` so the ESP32 updates its OLED status immediately.
