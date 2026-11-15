# Entity Relationship Diagram (ERD) - Live Supabase Schema

## 1. Visual Diagram
- High-Resolution PNG: [entity-relationship-diagram.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.png)
- Source Vector SVG: [entity-relationship-diagram.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.svg)

---

## 2. Notation & Architecture
This diagram uses **Crow's Foot Notation** to model the live, multi-tenant relational schema deployed on Supabase PostgreSQL (`supabase/schema.sql`).
- **Tables (Entities)**: 9 production tables (`auth.users` + 8 `public.*` tables) partitioned across user and hardware boundaries.
- **Multi-Tenant Security**: Enforced via PostgreSQL Row-Level Security (`auth.uid() = user_id`), verified-user gates (`public.is_verified_user()`), and `SECURITY DEFINER` RPCs/triggers for safe cross-user lease checks, claiming, and 24/7 background lock tracking (`check_device_lease`, `get_device_pairing_status`, `claim_device_lease`, `renew_device_lease`, `unpair_device`, `set_manual_tracking_lock`, `ingest_device_telemetry`, `_finalize_manual_lock_session`, `trg_device_owners_manual_lock`, plus legacy/internal `request_pairing_code` / `pair_device`).
- **Hardware Lease & Background Lock Isolation**: Enforced via a 24-hour sliding TTL (`device_owners.active_until`), partial unique active-owner index (`idx_unique_active_device_owner WHERE (paired = true)`), 20-second live hardware presence gate on claim, cumulative energy baseline snapshots (`initial_energy`, `accumulated_kwh`), and server-side Manual Lock state columns (`manual_lock_*`) with `supabase_realtime` enabled on `device_owners` so cloud accumulation continues 24/7 even when all browser tabs are closed.
- **Keys**: Primary Keys (`PK`), Foreign Keys (`FK`), Unique Constraints (`UQ`).

---

## 3. Data Dictionary of Production Tables

### 1. `USERS (auth.users)`
Internal Supabase Auth user identity table.
- `id` (`uuid`, PK): Unique user identifier.
- `email` (`text`, UQ): User email address.
- `encrypted_password` (`text`): Bcrypt password hash.
- `created_at` (`timestamptz`): User registration timestamp.

### 2. `user_settings`
User-customized system, dual-store appliance sync backup, and billing preferences.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `setting_key` (`text`, PK): Preference key (`appliances`, `tariff_rate`, `monthly_budget`, `baseline_watts`, `initial_energy`, `accumulated_kwh`, `smart_plug_name`, `onboarding_completed`).
- `setting_value` (`jsonb`): Dynamic setting configuration payload (including serialized `ApplianceRecord[]` backup under `appliances` for non-destructive merge sync).
- `updated_at` (`timestamptz`): Last modification timestamp.

### 3. `user_history`
Aggregated daily kilowatt-hour (kWh) and utility cost rollups (Asia/Manila date keys).
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `date_key` (`text`, PK): ISO date identifier (`YYYY-MM-DD`).
- `kwh` (`float8`): Cumulative kilowatt-hours consumed on that date.
- `mode` (`text`): Energy mode (`live` or `estimated`).
- `updated_at` (`timestamptz`): Record update timestamp.

### 4. `device_owners`
Hardware lease management, per-user energy delta tracking, 24-hour exclusive Direct Account Pairing (`idx_unique_active_device_owner`), and 24/7 server-side Manual Lock state (`supabase_realtime` enabled).
- `device_id` (`text`, PK, FK -> `devices.device_id`): Physical hardware identifier (`smart-wire-01`).
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Paired user ID.
- `paired` (`bool`): Active pairing boolean flag.
- `pairing_code` (`int4`): Optional internal pairing marker stored alongside Direct Account Claim (`claim_device_lease`).
- `initial_energy` (`float8`): Snapshot of `devices.energy` at the start of the current lease window.
- `accumulated_kwh` (`float8`): Cumulative energy (kWh) banked by this user across prior pairing sessions.
- `paired_at` (`timestamptz`): Timestamp when pairing was completed.
- `active_until` (`timestamptz`): 24-hour lease expiration timestamp (automatically renewed every 15 minutes while the dashboard is active).
- `manual_lock_appliance_id` (`text`): Locked appliance identifier when Manual Single-Appliance Lock is active (`NULL` when in Auto Detect mode).
- `manual_lock_appliance_name` (`text`): Locked appliance display name snapshot for server-side `user_sessions` writes.
- `manual_lock_category` (`text`): Locked appliance category label snapshot.
- `manual_lock_baseline_w` (`float8`): Subtracted ESP32 idle baseline wattage at lock time (W).
- `manual_lock_tariff_rate` (`float8`): Utility rate snapshot applied during server-side Manual Lock accumulation (PHP/kWh).
- `manual_lock_started_at` (`timestamptz`): Timestamp when Manual Lock was armed (`set_manual_tracking_lock`).
- `manual_lock_session_id` (`text`): Active `user_sessions.session_id` updated 24/7 by `ingest_device_telemetry`.
- `manual_lock_last_energy_kwh` (`float8`): Last PZEM cumulative EEPROM `devices.energy` checkpoint (kWh) for `ΔkWh` Wi-Fi outage bridging.
- `manual_lock_last_power_w` (`float8`): Last sampled net power draw (W) for trapezoidal integration during live streaming.
- `manual_lock_last_sample_at` (`timestamptz`): Timestamp of the last telemetry tick processed while locked.
- `manual_lock_idle_since` (`timestamptz`): Timestamp when live AC power (`voltage >= 10V`, draw `< 2W`) first dropped idle for 120s auto-unlock countdown (frozen on blackout `< 10V`).
- `manual_lock_sample_count` (`int4`): Sample counter used to maintain running `avg_w` in `user_sessions` across server-side telemetry ticks.

### 5. `devices`
Physical hardware device state, legacy internal pairing fields, and real-time metrology cache (`fillfactor = 70` for high-frequency HOT updates). Active web pairing uses Direct Account Claim (`claim_device_lease`) verified against a 20-second `updated_at` presence gate rather than a user-entered PIN.
- `device_id` (`text`, PK): Hardware serial identifier (`smart-wire-01`).
- `device_key_hash` (`text`): SHA-256 hash of permanent device secret key.
- `pairing_code` (`int4`): Legacy internal pairing column preserved for schema compatibility (active pairing uses `claim_device_lease`).
- `pairing_requested` (`bool`): Legacy internal flag preserved in `supabase/schema.sql`.
- `pairing_requested_at` (`timestamptz`): Legacy timestamp column preserved in `supabase/schema.sql`.
- `pairing_requested_by` (`uuid`, FK -> `auth.users.id`): Legacy nullable reference to requesting user (`auth.users.id`).
- `pairing_failed_attempts` (`int4`): Legacy failed pairing counter column preserved in schema.
- `voltage` (`float8`): Live true-RMS AC voltage (V).
- `current` (`float8`): Live true-RMS AC current (A).
- `power` (`float8`): Live active power consumption (W).
- `energy` (`float8`): Cumulative hardware meter energy reading (kWh).
- `frequency` (`float8`): AC grid frequency (Hz, ~60.0 Hz).
- `pf` (`float8`): Power factor (`0.00` to `1.00`).
- `timestamp_source` (`text`): Origin timestamp indicator (`ntp`, `uptime_fallback`, etc.).
- `updated_at_ms` (`int8`): Millisecond epoch of latest NTP-guarded telemetry sample.
- `updated_at` (`timestamptz`): PostgreSQL timestamp of latest update.

### 6. `device_telemetry_samples`
Downsampled historical time-series telemetry log populated inside `ingest_device_telemetry()` whenever `>= 10 seconds` have elapsed since the previous row or active power changes by `>= 3.0 W` (indexed on `(device_id, recorded_at desc)`).
- `id` (`int8` / `bigserial`, PK): Monotonic sample sequence identifier.
- `device_id` (`text`, FK -> `devices.device_id`): Source physical smart meter identifier (`ON DELETE CASCADE`).
- `voltage_v` (`float8`): Sampled AC RMS voltage (V).
- `current_a` (`float8`): Sampled AC RMS current (A).
- `power_w` (`float8`): Sampled active power (W).
- `energy_kwh` (`float8`): Cumulative meter energy at sample time (kWh).
- `frequency_hz` (`float8`): AC grid frequency (Hz).
- `pf` (`float8`): Power factor (`0.00` to `1.00`).
- `recorded_at` (`timestamptz`): Server ingestion timestamp (`now()`).

### 7. `user_devices`
User's calibrated electrical appliance catalog and multi-mode NILM signatures (synced non-destructively with `user_settings["appliances"]` via `mergeCloudAppliances`).
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `appliance_id` (`text`, PK): Unique appliance identifier.
- `name` (`text`): Human-readable appliance name.
- `category` (`text`): Load classification (`Fixed`, `Multi-Setting`, `Variable`, `Inverter`, `Heating`, `Motor`).
- `signature_watts` (`float8`): Net active power draw (after idle baseline subtraction).
- `baseline_watts` (`float8`): Idle baseline power draw during calibration (~0.8W).
- `min_watts` (`float8`): Minimum operational power envelope (dynamically expandable in Manual Lock Mode).
- `max_watts` (`float8`): Maximum operational power envelope (dynamically expandable in Manual Lock Mode).
- `monthly_cap` (`float8`): Optional monthly energy budget cap (kWh).
- `daily_hours` (`float8`): Estimated daily operating duration (hours/day) for bill projections.
- `tolerance_pct` (`float8`): Acceptance window percentage.
- `modes` (`jsonb`): Optional array of multi-mode wattage profiles (e.g., Low/Med/High settings).
- `calibrated_at` (`timestamptz`): Timestamp of initial calibration run.
- `updated_at` (`timestamptz`): Last profile modification timestamp.

### 8. `user_calibrations`
Raw time-series audit trail of appliance calibration runs.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `appliance_id` (`text`, PK, FK -> `user_devices.appliance_id`): Calibrated appliance identifier.
- `name` (`text`): Appliance label at time of calibration.
- `signature_watts` (`float8`): Net active power calculated.
- `baseline_watts` (`float8`): Baseline power recorded before load activation.
- `min_watts` (`float8`): Minimum sampled power during stabilization window.
- `max_watts` (`float8`): Maximum sampled power during stabilization window.
- `samples` (`jsonb`): Array of raw time-series active power samples captured during trial.
- `calibrated_at` (`timestamptz`): Calibration execution timestamp.

### 9. `user_sessions`
Active Appliance Session Tracker persistence storing `active`, `grace_hold` (120s live-AC standby or `<10V` blackout hold), and `completed` NILM / Manual Lock appliance runtime sessions with full disaggregation telemetry metadata. Updated both by client Auto Detect + `sessionReconciler` catch-up and 24/7 server-side by `ingest_device_telemetry` / `_finalize_manual_lock_session`.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `session_id` (`text`, PK): Unique session ID.
- `device_id` (`text`, FK -> `devices.device_id`): Originating hardware meter ID (`ON DELETE SET NULL`).
- `appliance_id` (`text`, FK -> `user_devices.appliance_id`): Recognized appliance ID.
- `appliance_name` (`text`): Recognized appliance name.
- `category` (`text`): Load category label (default `'Other'`).
- `status` (`text`): Session FSM state (`active`, `grace_hold`, `completed`).
- `avg_w` (`float8`): Running average net wattage during session (W).
- `peak_w` (`float8`): Maximum net wattage observed during session (W).
- `confidence` (`float8`): 4-stage NILM classification confidence score (`0`–`100`).
- `tariff_rate` (`float8`): Utility rate snapshot applied during session (PHP/kWh).
- `disaggregation_method` (`text`): Matcher stage used (`single_match`, `subset_sum`, `transient_step`, `manual_lock`, `manual_override`).
- `usage_kwh` (`float8`): Energy accumulated via trapezoidal integration (kWh; paused during `grace_hold`).
- `cost` (`float8`): Philippine Peso (PHP) cost incurred during session.
- `started_at` (`timestamptz`): Session start timestamp.
- `last_seen_at` (`timestamptz`): Timestamp of last confirmed telemetry match.
- `ended_at` (`timestamptz`): Session completion timestamp (`NULL` while `active` or `grace_hold`).
- `updated_at` (`timestamptz`): Last session persistence update.

---

## 4. Entity Relationships & Data Flows
1. **`USERS (1..1) ——o< user_settings (0..N)` [`configures`]**: A user configures zero or more personalized system and billing preferences (`user_settings.user_id -> auth.users.id`).
2. **`USERS (1..1) ——o< user_history (0..N)` [`accumulates`]**: A user accumulates zero or more daily consumption history rollups (`user_history.user_id -> auth.users.id`).
3. **`USERS (0..1) o|——o< devices (0..N)` [`requests_pair`]**: Nullable foreign-key reference (`devices.pairing_requested_by -> auth.users.id`) linking optional pairing request metadata in `devices` to an owning user.
4. **`USERS (1..1) ——o< device_owners (0..N)` [`leases`]**: A user leases hardware device ownership records with a 24-hour renewable TTL (`device_owners.user_id -> auth.users.id`).
5. **`device_owners (0..N) >o——|| devices (1..1)` [`leased_by`]**: A physical smart meter is leased exclusively (`WHERE paired = true`), isolating each user's energy delta via `initial_energy` and `accumulated_kwh` (`device_owners.device_id -> devices.device_id`).
6. **`USERS (1..1) ——o< user_calibrations (0..N)` [`calibrates`]**: A user executes and owns appliance calibration audit trials (`user_calibrations.user_id -> auth.users.id`).
7. **`USERS (1..1) ——o< user_devices (0..N)` [`owns`]**: A user owns zero or more calibrated appliance profiles (`user_devices.user_id -> auth.users.id`).
8. **`user_devices (1..1) ——o< user_calibrations (0..N)` [`logs`]**: Each calibrated appliance profile logs its empirical calibration trial parameters and raw sample array (`(user_id, appliance_id)`).
9. **`user_devices (1..1) ——o< user_sessions (0..N)` [`records`]**: Each calibrated appliance profile records disaggregated runtime usage sessions (`(user_id, appliance_id)`).
10. **`USERS (1..1) ——o< user_sessions (0..N)` [`tracks`]**: A user tracks all `active`, `grace_hold`, and `completed` appliance usage sessions (`user_sessions.user_id -> auth.users.id`).
11. **`devices (1..1) ——o< device_telemetry_samples (0..N)` [`logs_samples`]**: Each physical meter logs downsampled (`>= 10s` or `>= 3W` delta) telemetry snapshots (`device_telemetry_samples.device_id -> devices.device_id`).
12. **`devices (0..1) o|——o< user_sessions (0..N)` [`monitored_on`]**: Disaggregated appliance sessions optionally reference the originating hardware meter (`user_sessions.device_id -> devices.device_id`).
