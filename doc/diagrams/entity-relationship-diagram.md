# Entity Relationship Diagram (ERD) - Live Supabase Schema

## 1. Visual Diagram
- High-Resolution PNG: [entity-relationship-diagram.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.png)
- Source Vector SVG: [entity-relationship-diagram.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.svg)

---

## 2. Notation & Architecture
This diagram uses **Crow's Foot Notation** to model the live, multi-tenant relational schema deployed on Supabase PostgreSQL (`supabase/schema.sql`).
- **Tables (Entities)**: 8 core production tables partitioned across user boundaries.
- **Multi-Tenant Security**: Enforced via PostgreSQL Row-Level Security (`auth.uid() = user_id`).
- **Hardware Lease Isolation**: Enforced via 24-hour sliding TTL (`device_owners.active_until`) and cumulative energy baseline snapshots (`initial_energy`, `accumulated_kwh`).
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
User-customized system and billing preferences.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `setting_key` (`text`, PK): Preference key (`tariff_rate`, `monthly_budget`, `alert_notifications`, `baseline_offset`, `onboarding_completed`).
- `setting_value` (`jsonb`): Dynamic setting configuration payload.
- `updated_at` (`timestamptz`): Last modification timestamp.

### 3. `user_history`
Aggregated daily kilowatt-hour (kWh) and utility cost rollups.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `date_key` (`text`, PK): ISO date identifier (`YYYY-MM-DD`).
- `kwh` (`float8`): Cumulative kilowatt-hours consumed on that date.
- `mode` (`text`): Energy mode or billing tier (`live` or `simulated`).
- `updated_at` (`timestamptz`): Record update timestamp.

### 4. `device_owners`
Hardware lease management, per-user energy delta tracking, and 24-hour exclusive session binding.
- `device_id` (`text`, PK, FK -> `devices.device_id`): Physical hardware identifier (`smart-wire-01`).
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Paired user ID.
- `paired` (`bool`): Active pairing boolean flag.
- `pairing_code` (`int4`): 6-digit pairing handshake code used during binding.
- `initial_energy` (`float8`): Snapshot of `devices.energy` at the start of the current lease window.
- `accumulated_kwh` (`float8`): Cumulative energy (kWh) banked by this user across prior pairing sessions.
- `paired_at` (`timestamptz`): Timestamp when pairing was completed.
- `active_until` (`timestamptz`): 24-hour lease expiration timestamp (automatically renewed while the dashboard is active).

### 5. `devices`
Physical hardware device state, dynamic pairing handshake state, and real-time metrology cache.
- `device_id` (`text`, PK): Hardware MAC / serial identifier (`smart-wire-01`).
- `device_key_hash` (`text`): SHA-256 HMAC hash of device secret key.
- `pairing_code` (`int4`): Ephemeral 6-digit handshake code (`100000`–`999999`, cleared after successful claim).
- `pairing_requested` (`bool`): Indicates whether a user has requested a fresh 6-digit pairing code.
- `pairing_requested_at` (`timestamptz`): Timestamp when the pairing request was initiated (10-minute validity window).
- `pairing_requested_by` (`uuid`, FK -> `auth.users.id`): Optional reference to the user who initiated the pairing code request.
- `voltage` (`float8`): Live true-RMS AC voltage (V).
- `current` (`float8`): Live true-RMS AC current (A).
- `power` (`float8`): Live active power consumption (W).
- `energy` (`float8`): Cumulative hardware meter energy reading (kWh).
- `frequency` (`float8`): AC grid frequency (Hz, ~60.0 Hz).
- `pf` (`float8`): Power factor (`0.00` to `1.00`).
- `timestamp_source` (`text`): Origin timestamp indicator (`ntp`, `server_fallback`, `pairing_request`, `paired`).
- `updated_at_ms` (`int8`): Millisecond epoch of latest telemetry.
- `updated_at` (`timestamptz`): PostgreSQL timestamp of latest update.

### 6. `user_devices`
User's calibrated electrical appliance catalog and multi-mode NILM signatures.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `appliance_id` (`text`, PK): Unique appliance identifier.
- `name` (`text`): Human-readable appliance name.
- `category` (`text`): Load classification (`Fixed`, `Multi-Setting`, `Variable`, `Inverter`, `Heating`, `Motor`).
- `signature_watts` (`float8`): Net active power draw (after idle baseline subtraction).
- `baseline_watts` (`float8`): Idle baseline power draw during calibration (~0.8W).
- `min_watts` (`float8`): Minimum operational power envelope.
- `max_watts` (`float8`): Maximum operational power envelope.
- `monthly_cap` (`float8`): Optional monthly energy budget cap (kWh).
- `daily_hours` (`float8`): Estimated daily operating duration (hours/day) for bill projections.
- `tolerance_pct` (`float8`): Acceptance window percentage (default `10.0%`).
- `modes` (`jsonb`): Optional array of multi-mode wattage profiles (e.g., Low/Med/High settings).
- `calibrated_at` (`timestamptz`): Timestamp of initial calibration run.
- `updated_at` (`timestamptz`): Last profile modification timestamp.

### 7. `user_calibrations`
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

### 8. `user_sessions`
Appliance runtime sessions and energy accumulation history.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `session_id` (`text`, PK): Unique session ID.
- `appliance_id` (`text`, FK -> `user_devices.appliance_id`): Recognized appliance ID.
- `appliance_name` (`text`): Recognized appliance name.
- `status` (`text`): Session state (`active`, `completed`).
- `usage_kwh` (`float8`): Energy accumulated during this session (kWh).
- `cost` (`float8`): Philippine Peso (PHP) cost incurred during session.
- `started_at` (`timestamptz`): Session start timestamp.
- `ended_at` (`timestamptz`): Session end timestamp.
- `updated_at` (`timestamptz`): Last session heartbeat update.

---

## 4. Entity Relationships & Data Flows
1. **`USERS (1..1) ——< user_settings (0..N)` [`configures`]**: A user configures zero or more personalized system and billing preferences (`user_settings.user_id -> auth.users.id`).
2. **`USERS (1..1) ——< user_history (0..N)` [`accumulates`]**: A user accumulates zero or more daily consumption history rollups (`user_history.user_id -> auth.users.id`).
3. **`USERS (0..1) ——< devices (0..N)` [`requests_pair`]**: A user optionally initiates an on-demand 6-digit pairing request on a physical meter (`devices.pairing_requested_by -> auth.users.id`).
4. **`USERS (1..1) ——< device_owners (0..N)` [`leases`]**: A user leases hardware device ownership records with a 24-hour renewable TTL (`device_owners.user_id -> auth.users.id`).
5. **`devices (1..1) ——< device_owners (0..N)` [`leased_by`]**: A physical smart meter is leased by user ownership records, isolating each user's energy delta via `initial_energy` and `accumulated_kwh` (`device_owners.device_id -> devices.device_id`).
6. **`USERS (1..1) ——< user_calibrations (0..N)` [`calibrates`]**: A user executes and owns appliance calibration audit trials (`user_calibrations.user_id -> auth.users.id`).
7. **`USERS (1..1) ——< user_devices (0..N)` [`owns`]**: A user owns zero or more calibrated appliance profiles (`user_devices.user_id -> auth.users.id`).
8. **`user_devices (1..1) ——< user_calibrations (0..N)` [`logs`]**: Each calibrated appliance profile logs its empirical calibration trial parameters and raw sample array (`(user_id, appliance_id)`).
9. **`user_devices (1..1) ——< user_sessions (0..N)` [`records`]**: Each calibrated appliance profile records disaggregated runtime usage sessions (`(user_id, appliance_id)`).
10. **`USERS (1..1) ——< user_sessions (0..N)` [`tracks`]**: A user tracks all active and completed appliance usage sessions (`user_sessions.user_id -> auth.users.id`).
