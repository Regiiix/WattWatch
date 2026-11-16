# WattWatch ESP32 Firmware (Supabase Permanent-Key Edition)

The modular sketch under `smart_meter/` (`smart_meter.ino`, `config.h`, `lcd_ui.h`, `offline_queue.h`, `cloud_sync.h`) reads the PZEM-004T v3.0 sensor over UART2 (`Core 1`), renders status on a `20x4` I2C character LCD (`0x27`), and publishes live electrical telemetry to Supabase PostgreSQL (`public.devices`) every 2 seconds on `Core 0` via the `public.ingest_device_telemetry` RPC function.

## Engineering Preflight

This sketch uses the Arduino ESP32 framework with native `<WiFiClientSecure.h>` and `<HTTPClient.h>` (no heavy `FirebaseESP32` library required). Before changing hardware-facing code, record the exact ESP32 variant and board revision, Arduino-ESP32 core version, flash size, partition selection (`huge_app`), power rails, and the complete PZEM/LCD wiring. Complete the preflight and evidence table in [`HARDWARE_VALIDATION.md`](HARDWARE_VALIDATION.md) before flashing a changed firmware build or claiming hardware acceptance.

## Required Arduino Libraries

- `WiFiManager` (by tzapu)
- `LiquidCrystal I2C` (Frank de Brabander)
- `PZEM004Tv30`
- *(Built-in to ESP32 Arduino Core)*: `WiFi.h`, `WiFiClientSecure.h`, `HTTPClient.h`, `Wire.h`

## Before Uploading

1. Ensure [`supabase/schema.sql`](../supabase/schema.sql) has been executed in your Supabase SQL Editor.
2. Configure `.env.local` in the project root with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `DEVICE_API_KEY`.
3. Run `npm run provision` from the project root to generate `firmware/smart_meter/secrets.h` with `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and the permanent `DEVICE_API_KEY`. `secrets.h` is ignored by Git.
4. Confirm the PZEM UART and LCD I2C wiring:
   - ESP32 GPIO 16: PZEM TX
   - ESP32 GPIO 17: PZEM RX
   - LCD I2C address: `0x27` (20x4) (SDA = GPIO 21, SCL = GPIO 22)

## Permanent Hardware Authentication (No 1-Hour Expiry)

Unlike legacy Firebase Custom Tokens that expired after 1 hour, `DEVICE_API_KEY` is a permanent hardware secret verified against its SHA-256 hash (`device_key_hash`) in `public.devices`.
- Power outages, router reboots, or moving to a new Wi-Fi network via the `WattWatch-Setup` captive portal **never** invalidate the device key.
- You never need to reflash the ESP32 unless you modify C++ firmware code or intentionally rotate the key via `node device-provisioning/provision-device.js --rotate`.

### LCD and Runtime States

The `20x4` I2C LCD (`0x27`) uses a fixed-column layout: labels flush left, values flush right, only changed characters are rewritten (no flicker), and two custom glyph sets draw a load bar and a Wi-Fi signal icon. Row 1 is always a header: status text, page `n/3`, and the Wi-Fi icon (`x` when offline). `BOOT` short press cycles the 3 pages; hold `BOOT` 4 seconds to reset saved Wi-Fi credentials.

```
Page 1/3 (live)        Page 2/3 (electrical)   Page 3/3 (device)
LIVE Synced    1/3 ))) Voltage       230.1 V   ID smart-wire-01
Power         456.7 W  Current       1.986 A   IP 192.168.100.100
#########-----------   PF 0.98    50 Hz        Hold BOOT 4s=WiFiRst
230V 1.99A 0.123kWh
```

Page 2 and 3 headers use the same `status  n/3  icon` row. Page 1 row 3 is a 20-cell load bar where 100% equals `LOAD_CRITICAL_WATTS` (2200 W).

Status screens (every line centered):

- `WattWatch Booting` while hardware initializes.
- `Wi-Fi Setup Portal / Join WattWatch-Setup / Open: 192.168.4.1 / Enter Wi-Fi details` when no saved Wi-Fi credentials exist or the user holds `BOOT` for 4s.
- `Reconnecting` header with live power and `Local mode in Ns` during the offline grace period (`OFFLINE_GRACE_PERIOD_MS`).
- `Local Offline` header with `Saved offline N/60` while buffering up to 60 downsampled samples (`OFFLINE_QUEUE_CAP = 60`).
- `Wi-Fi Connected!` with the IP address displayed briefly upon joining Wi-Fi.
- `Pair via App` header with `Pair: smart-wire-01` when online and awaiting Direct Account Pairing in the dashboard.
- `LIVE Synced` header with Power, load bar, voltage, current, and cumulative energy (`kWh`).
- `! HIGH LOAD >=1800W!` and `! UNPLUG NOW >2200W!` full-width header warnings (the backlight stays on).
- `Plug 0V Online` header with `Connect wall outlet` when the outlet is unpowered or PZEM-004T returns `NaN`.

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
Supabase atomically updates `public.devices` with NTP out-of-order protection, logs downsampled history into `device_telemetry_samples`, triggers Supabase Realtime (`postgres_changes`) for paired dashboard clients, and returns `{"ok": true, "hasPairedUser": true|false}` so the ESP32 updates its LCD status immediately.
