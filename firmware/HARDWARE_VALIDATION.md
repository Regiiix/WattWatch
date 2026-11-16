# WattWatch Hardware Validation Plan

Use this checklist before the capstone demonstration or deployment. Complete the low-voltage and network tests before connecting an AC load.

## Hardware configuration

| Part | Connection / setting |
| --- | --- |
| ESP32 | Board selected in Arduino IDE and USB serial verified |
| PZEM-004T TX | ESP32 GPIO 16 (`Serial2` RX) |
| PZEM-004T RX | ESP32 GPIO 17 (`Serial2` TX) |
| 20x4 I2C LCD SDA/SCL | Default ESP32 I2C pins unless the wiring is changed in the sketch |
| LCD address | `0x27` (20x4 HD44780 + PCF8574) |
| Supabase device ID | `smart-wire-01`, configurable with `DEVICE_ID` in the sketch |

## Required evidence before firmware changes

Record these values for the assembled device. Leave an item marked **unknown** until it has been confirmed from the board, toolchain, or wiring inspection.

| Item | Recorded value | Evidence source |
| --- | --- | --- |
| Exact ESP32 variant and board revision |  | Board marking or purchase record |
| Arduino-ESP32 core version |  | Arduino IDE Boards Manager |
| Flash size and partition scheme |  | Board settings and compile output |
| PZEM power and isolation arrangement |  | Wiring diagram and qualified inspection |
| LCD controller, I2C address, and voltage | HD44780 20x4 via PCF8574, `0x27`, 5 V backpack supply | Datasheet and wiring inspection |
| Firmware build date and source revision |  | Build record |

The software contract tests do not verify these physical facts. Do not substitute a generic ESP32 board assumption for the exact target variant.

The PZEM must be installed with appropriate isolation and enclosure for the mains voltage being measured. Do not handle exposed mains wiring while powered.

## Preflight checklist

- [ ] ESP32 board package is installed in Arduino IDE.
- [ ] WiFiManager, LiquidCrystal I2C, and PZEM004Tv30 are installed.
- [ ] Supabase Email/Password Authentication is configured for the dashboard test account.
- [ ] The live Supabase URL and anon key are configured via `npm run provision`.
- [ ] `supabase/schema.sql` is executed in the Supabase SQL Editor.
- [ ] WiFiManager credentials are provisioned for the test location.
- [ ] The OLED is connected to 3.3 V-compatible power and I2C wiring.
- [ ] The PZEM wiring and CT/voltage measurement connections have been inspected by a qualified person.

## Functional test sequence

### 1. Boot and Wi-Fi provisioning

1. Upload the sketch and open Serial Monitor at `115200` baud.
2. Confirm the OLED shows `Starting WattWatch...`.
3. On first setup, connect to `WattWatch-Setup` and configure the test Wi-Fi.
4. Confirm the serial output prints a local IP address.
5. Power-cycle the ESP32 and confirm it reconnects without opening the portal again.

**Pass condition:** the ESP32 reconnects within the configured portal timeout and reports a valid IP address.

### 2. Supabase telemetry sync and live payload

1. Confirm Serial Monitor at `115200` baud shows the boot banner, sensor readings, and `Supabase telemetry sync OK (200)`.
2. Open the dashboard and confirm the connection status changes from waiting to connected.
3. Inspect the Supabase `public.devices` table in the Table Editor.
4. Confirm the payload contains numeric `voltage`, `current`, `power`, and `energy` values, plus `deviceId`, `updatedAt`, and `timestampSource`.

**Pass condition:** a new payload updates `public.devices` for `smart-wire-01` at least every two seconds while Wi-Fi and Supabase are available.

### 2a. Pairing and access lease

1. Confirm the OLED waiting screen displays `WattWatch Ready / Needs Pairing / Connect in Web App / Device: smart-wire-01` while online and unpaired.
2. Sign in to the hosted dashboard with Email/Password authentication.
3. Select **Connect Device**, wait for the 25-second live hardware presence gate to report `Smart Plug Detected & Ready`, and click **Connect Smart Plug**.
4. Confirm the dashboard receives live readings, Supabase `public.device_owners` records an active lease with `active_until = now() + interval '24 hours'`, and the OLED changes from the waiting message to numeric readings.
5. Leave the dashboard open and confirm the client keep-alive heartbeat executes every 15 minutes to refresh the active lease.
6. Sign out or unpair and confirm live reads stop after the ownership lease expires.

**Pass condition:** only a signed-in, currently paired user can read live telemetry, while the device continues publishing independently of the paired user.

### 3. PZEM and OLED readings

1. With the measured circuit idle, record voltage, current, power, and energy.
2. Connect a known load such as a lamp or fan.
3. Confirm power and current increase on the OLED, Serial Monitor, Supabase, and dashboard.
4. Compare the reading with a trusted plug-in power meter.

Record at least three samples for each test load:

| Test load | Reference W | WattWatch W | Difference W | Error % |
| --- | ---: | ---: | ---: | ---: |
| Lamp | | | | |
| Fan | | | | |
| Other | | | | |

Use:

$$
\text{Error percentage} = \frac{|\text{WattWatch} - \text{reference}|}{\text{reference}} \times 100
$$

### 3a. Appliance calibration and saving

1. Open **My Appliances** and choose **Add appliance**.
2. Select a household preset or enter an appliance name.
3. Disconnect the appliance and run **Measure ESP32 Baseline**.
4. Confirm the dashboard shows the countdown, elapsed time, sample count, and progress bar.
5. Confirm a no-reading test reports **Unsuccessful** without saving a baseline.
6. Reconnect the appliance and complete the appliance test.
7. Save the appliance once from the final wizard step.
8. Add a second appliance and confirm both records remain in the user's device list.

**Pass condition:** the saved wattage is corrected by the ESP32 baseline, the monthly estimate is calculated, and adding another appliance does not overwrite the first record.

### 4. Failure recovery

- [ ] Turn off Wi-Fi and confirm the firmware reports an offline condition while continuing local OLED measurement.
- [ ] Restore Wi-Fi and confirm it reconnects without reflashing.
- [ ] Disconnect the PZEM signal and confirm the OLED shows `PZEM not detected`.
- [ ] Restore the PZEM connection and confirm valid readings return.
- [ ] Disconnect network temporarily and confirm the device continues local measurement and retries Supabase sync.
- [ ] Rotate the hardware device key via `node device-provisioning/provision-device.js --rotate`, provision `secrets.h`, reflash, and confirm authentication succeeds with the new key hash.

### 4.1 Simulated Blackout & Router Boot Lag Test

Simulate a power restoration where the ESP32 wakes up before the household Wi-Fi router finishes booting:
1. Turn off power to both the ESP32 and the test Wi-Fi router.
2. Power on the ESP32 *while keeping the router powered off*.
3. **Observation 1 (Fast Boot)**: Confirm the OLED attempts connection for 8 seconds and transitions into `WattWatch ready / Mode: Local (Offline)` without getting stuck in a 180-second captive portal.
4. **Observation 2 (Autonomous Local Mode)**: Plug an AC appliance into the monitored socket. Confirm the OLED displays live Voltage, Current, Power, and advancing Energy ($kWh$) with `[Offline]` badge within 2 seconds of startup.
5. **Observation 3 (Hardware Accumulator)**: Verify the PZEM hardware EEPROM counter tracks cumulative energy continuously.
6. **Observation 4 (Router Recovery)**: Power on the Wi-Fi router. Within 15 seconds of the router establishing Wi-Fi, verify the ESP32 Serial Monitor reports `Wi-Fi connection restored!` and `Supabase telemetry sync OK (200)`.
7. **Observation 5 (Cloud Reconciliation)**: Confirm the hosted web dashboard receives the live feed and the updated cumulative $kWh$ without requiring manual re-pairing.

## Capstone evidence to keep

- Photos of the assembled hardware and enclosure
- Wiring diagram with pin labels
- Serial Monitor screenshots showing device authentication and live updates
- Supabase `public.devices` row screenshot
- Dashboard screenshot showing the matching reading
- Reference-meter comparison table
- Test date, firmware version, board type, and test location
- Known limitations and safety controls

## Acceptance criteria

The hardware integration is ready for demonstration when:

1. Wi-Fi provisioning works without editing and reflashing credentials.
2. Permanent-key Supabase authentication and telemetry ingestion succeed.
3. Supabase `public.devices` receives valid numeric readings every two seconds via `ingest_device_telemetry`.
4. Dashboard values match the Supabase payload.
5. At least three reference-meter comparisons are recorded.
6. The system recovers from temporary Wi-Fi and Supabase interruptions, preserving cumulative energy.
7. The mains wiring is enclosed and inspected before live testing.
