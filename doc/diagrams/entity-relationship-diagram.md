# Entity Relationship Diagram (ERD) - Live Supabase Schema

## 1. Visual Diagram
- High-Resolution PNG: [entity-relationship-diagram.png](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.png)
- Source Vector SVG: [entity-relationship-diagram.svg](file:///d:/Codes/Capstone/Smart%20Electricity/doc/diagrams/entity-relationship-diagram.svg)

---

## 2. Notation & Architecture
This diagram uses **Crow's Foot Notation** to model the live, multi-tenant relational schema deployed on Supabase PostgreSQL.
- **Tables (Entities)**: 8 core production tables partitioned across user boundaries.
- **Multi-Tenant Security**: Enforced via PostgreSQL Row-Level Security (`auth.uid() = user_id`).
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
- `setting_key` (`text`, PK): Preference key (`tariff_rate`, `monthly_budget`, `alert_notifications`, `baseline_offset`).
- `setting_value` (`jsonb`): Dynamic setting configuration payload.
- `updated_at` (`timestamptz`): Last modification timestamp.

### 3. `user_history`
Aggregated daily kilowatt-hour (kWh) and utility cost rollups.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `date_key` (`text`, PK): ISO date identifier (`YYYY-MM-DD`).
- `kwh` (`float8`): Cumulative kilowatt-hours consumed.
- `mode` (`text`): Energy mode or billing tier.
- `updated_at` (`timestamptz`): Record timestamp.

### 4. `device_owners`
Hardware lease management and 24-hour exclusive session binding.
- `device_id` (`text`, PK, FK -> `devices.device_id`): Physical hardware identifier (`smart-wire-01`).
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Current paired user ID.
- `paired` (`bool`): Active pairing boolean flag.
- `pairing_code` (`int4`): Legacy pairing indicator.
- `paired_at` (`timestamptz`): Timestamp when 1-Click pairing was completed.
- `active_until` (`timestamptz`): 24-hour lease expiration timestamp (renewed by 15-minute background heartbeat).

### 5. `devices`
Physical hardware device state and real-time metrology cache.
- `device_id` (`text`, PK): Hardware MAC / serial identifier.
- `device_key_hash` (`text`): Argon2/SHA-256 HMAC hash of device secret key.
- `pairing_code` (`int4`): Ephemeral handshake code.
- `voltage` (`float8`): Live true-RMS AC voltage (V).
- `current` (`float8`): Live true-RMS AC current (A).
- `power` (`float8`): Live active power consumption (W).
- `energy` (`float8`): Cumulative meter energy reading (kWh).
- `frequency` (`float8`): AC grid frequency (Hz, ~60.0 Hz).
- `pf` (`float8`): Power factor (0.00 to 1.00).
- `timestamp_source` (`text`): Origin timestamp indicator (`device_ntp` or `server_ingest`).
- `updated_at_ms` (`int8`): Millisecond epoch of latest telemetry.
- `updated_at` (`timestamptz`): PostgreSQL timestamp of latest update.

### 6. `user_devices`
User's calibrated electrical appliance catalog.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `appliance_id` (`text`, PK): Unique appliance identifier.
- `name` (`text`): Human-readable appliance name.
- `signature_watts` (`float8`): Net active power draw (after idle baseline subtraction).
- `baseline_watts` (`float8`): Idle baseline power draw during calibration (~0.8W).
- `min_watts` (`float8`): Minimum operational power envelope (used for Multi-Setting/Variable appliances).
- `max_watts` (`float8`): Maximum operational power envelope (used for Multi-Setting/Variable appliances).
- `monthly_cap` (`float8`): Optional monthly energy budget cap (kWh).
- `tolerance_pct` (`float8`): Acceptance window percentage (default ±10.0%).
- `calibrated_at` (`timestamptz`): Timestamp of calibration run.
- `updated_at` (`timestamptz`): Last profile modification.

### 7. `user_calibrations`
Raw time-series audit trail of calibration runs.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `appliance_id` (`text`, PK): Calibrated appliance identifier.
- `name` (`text`): Appliance label.
- `signature_watts` (`float8`): Net power calculated.
- `baseline_watts` (`float8`): Baseline recorded.
- `min_watts` (`float8`): Minimum sampled power.
- `max_watts` (`float8`): Maximum sampled power.
- `samples` (`jsonb`): Array of raw time-series active power samples captured during trial.
- `calibrated_at` (`timestamptz`): Calibration execution timestamp.

### 8. `user_sessions`
Appliance runtime sessions and energy accumulation history.
- `user_id` (`uuid`, PK, FK -> `auth.users.id`): Owning user ID.
- `session_id` (`text`, PK): Unique session ID.
- `appliance_id` (`text`): Recognized appliance ID.
- `appliance_name` (`text`): Recognized appliance name.
- `status` (`text`): Session state (`active`, `completed`).
- `usage_kwh` (`float8`): Energy accumulated during this session.
- `cost` (`float8`): Philippine peso cost incurred during session.
- `started_at` (`timestamptz`): Session start timestamp.
- `ended_at` (`timestamptz`): Session end timestamp.
- `updated_at` (`timestamptz`): Last session heartbeat update.

---

## 4. Entity Relationships
1. **USERS (1) ——< user_settings (N)**: A user `configures` zero or more personalized configuration settings.
2. **USERS (1) ——< user_history (N)**: A user `accumulates` zero or more daily consumption history records.
3. **USERS (1) ——< device_owners (N)**: A user `leases` hardware device ownership records.
4. **devices (1) ——< device_owners (N)**: A physical meter is `leased_by` a user under a 24-hour renewable lease.
5. **USERS (1) ——< user_devices (N)**: A user `owns` calibrated appliance profiles.
6. **user_devices (1) ——< user_calibrations (1..N)**: An appliance profile `logs` calibration trial runs and raw sample arrays.
7. **user_devices (1) ——< user_sessions (N)**: An appliance profile `records` real-time usage sessions.
8. **USERS (1) ——< user_sessions (N)**: A user `tracks` all active and historical appliance usage sessions.
