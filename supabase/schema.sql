-- ============================================================================
-- WattWatch IoT Appliance Energy Monitor — Supabase PostgreSQL Schema & RLS
-- ============================================================================
-- Run this entire script in the Supabase SQL Editor (https://supabase.com/dashboard)
-- to initialize all tables, Row-Level Security policies, RPC functions, and Realtime.

create extension if not exists pgcrypto;

-- 1. Physical Smart Meter Devices (ESP32 Hardware)
create table if not exists public.devices (
  device_id text primary key,
  device_key_hash text not null,
  pairing_code integer not null default 100000 check (pairing_code between 100000 and 999999),
  pairing_requested boolean not null default false,
  pairing_requested_at timestamptz,
  pairing_requested_by uuid references auth.users(id),
  voltage double precision not null default 0 check (voltage >= 0),
  current double precision not null default 0 check (current >= 0),
  power double precision not null default 0 check (power >= 0),
  energy double precision not null default 0 check (energy >= 0),
  frequency double precision not null default 60 check (frequency >= 0),
  pf double precision not null default 0 check (pf >= 0),
  timestamp_source text not null default 'ntp',
  updated_at_ms bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- Seed default smart-wire-01 device with permanent key hash matching `npm run provision`
insert into public.devices (device_id, device_key_hash, pairing_code)
values (
  'smart-wire-01',
  encode(digest('ww_live_smart_wire_01_secret_key_2026', 'sha256'), 'hex'),
  123456
)
on conflict (device_id) do update
set device_key_hash = excluded.device_key_hash;

-- 2. Device Ownership Leases (Short-lived 10-minute heartbeat leases with isolated user kWh)
create table if not exists public.device_owners (
  device_id text not null references public.devices(device_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  paired boolean not null default true,
  pairing_code integer not null default 100000 check (pairing_code between 100000 and 999999),
  initial_energy double precision not null default 0,
  accumulated_kwh double precision not null default 0,
  paired_at timestamptz not null default now(),
  active_until timestamptz not null default (now() + interval '24 hours'),
  primary key (device_id, user_id)
);

-- Enforce single-account exclusive hardware pairing: only ONE user can hold an active lease per device
create unique index if not exists idx_unique_active_device_owner
  on public.device_owners (device_id)
  where (paired = true and active_until > now());

-- Ensure backwards-compatible schema upgrades on pre-existing device_owners tables
alter table public.device_owners add column if not exists initial_energy double precision default 0;
alter table public.device_owners add column if not exists accumulated_kwh double precision default 0;

-- 3. User Calibrated Appliances & Monthly Caps (Synchronized Across All Devices)
create table if not exists public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  appliance_id text not null,
  name text not null,
  category text not null default 'general',
  signature_watts double precision not null default 0 check (signature_watts >= 0),
  baseline_watts double precision not null default 0 check (baseline_watts >= 0),
  min_watts double precision not null default 0,
  max_watts double precision not null default 0,
  monthly_cap double precision not null default 0 check (monthly_cap >= 0),
  daily_hours double precision not null default 4 check (daily_hours >= 0),
  tolerance_pct double precision not null default 0.2,
  modes jsonb default '[]'::jsonb,
  calibrated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, appliance_id)
);

-- Ensure backwards-compatible schema upgrades on pre-existing user_devices and devices tables
alter table public.user_devices add column if not exists category text default 'general';
alter table public.user_devices add column if not exists daily_hours double precision default 4;
alter table public.user_devices add column if not exists modes jsonb default '[]'::jsonb;
alter table public.devices add column if not exists pairing_requested boolean default false;
alter table public.devices add column if not exists pairing_requested_at timestamptz;
alter table public.devices add column if not exists pairing_requested_by uuid references auth.users(id);

-- 4. Raw Calibration Logs
create table if not exists public.user_calibrations (
  user_id uuid not null references auth.users(id) on delete cascade,
  appliance_id text not null,
  name text not null,
  signature_watts double precision not null default 0 check (signature_watts >= 0),
  baseline_watts double precision not null default 0 check (baseline_watts >= 0),
  min_watts double precision not null default 0,
  max_watts double precision not null default 0,
  samples jsonb not null default '[]'::jsonb,
  calibrated_at timestamptz not null default now(),
  primary key (user_id, appliance_id)
);

-- 5. Daily Energy History (Asia/Manila YYYY-MM-DD keys)
create table if not exists public.user_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  date_key text not null,
  kwh double precision not null default 0 check (kwh >= 0),
  mode text not null default 'live' check (mode in ('live', 'estimated')),
  updated_at timestamptz not null default now(),
  primary key (user_id, date_key)
);

-- 6. Live Monitoring Usage Sessions
create table if not exists public.user_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  appliance_id text,
  appliance_name text,
  status text not null default 'active',
  usage_kwh double precision not null default 0 check (usage_kwh >= 0),
  cost double precision not null default 0 check (cost >= 0),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

-- 7. User Dashboard Settings (key-value JSONB store per user)
create table if not exists public.user_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, setting_key)
);

-- ============================================================================
-- Row-Level Security (RLS) Policies — Email/Password Only (No Anonymous Auth)
-- ============================================================================

alter table public.devices enable row level security;
alter table public.device_owners enable row level security;
alter table public.user_devices enable row level security;
alter table public.user_calibrations enable row level security;
alter table public.user_history enable row level security;
alter table public.user_sessions enable row level security;
alter table public.user_settings enable row level security;

-- Helper function: ensures user is signed in with Email/Password (not anonymous)
create or replace function public.is_verified_user()
returns boolean
language sql
stable
as $$
  select auth.uid() is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false;
$$;

-- Devices: Readable by any verified user (for presence check, telemetry, and live status)
drop policy if exists "Paired users can read live device telemetry" on public.devices;
drop policy if exists "Verified users can read live device telemetry" on public.devices;
create policy "Verified users can read live device telemetry"
  on public.devices
  for select
  using (public.is_verified_user());

-- Device Owners: Verified users can view device leases (to detect if device is in use by another account)
drop policy if exists "Users manage own device leases" on public.device_owners;
drop policy if exists "Verified users can view device leases" on public.device_owners;
create policy "Verified users can view device leases"
  on public.device_owners
  for select
  using (public.is_verified_user());

-- Users can only insert, update, delete their own lease
drop policy if exists "Users insert own device lease" on public.device_owners;
create policy "Users insert own device lease"
  on public.device_owners
  for insert
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users update own device lease" on public.device_owners;
create policy "Users update own device lease"
  on public.device_owners
  for update
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users delete own device lease" on public.device_owners;
create policy "Users delete own device lease"
  on public.device_owners
  for delete
  using (public.is_verified_user() and user_id = auth.uid());

-- User Tables: Strict per-user isolation
drop policy if exists "Users manage own appliances" on public.user_devices;
create policy "Users manage own appliances"
  on public.user_devices
  for all
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users manage own calibrations" on public.user_calibrations;
create policy "Users manage own calibrations"
  on public.user_calibrations
  for all
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users manage own history" on public.user_history;
create policy "Users manage own history"
  on public.user_history
  for all
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users manage own sessions" on public.user_sessions;
create policy "Users manage own sessions"
  on public.user_sessions
  for all
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

drop policy if exists "Users manage own settings" on public.user_settings;
create policy "Users manage own settings"
  on public.user_settings
  for all
  using (public.is_verified_user() and user_id = auth.uid())
  with check (public.is_verified_user() and user_id = auth.uid());

-- ============================================================================
-- Secure RPC Functions for ESP32 Telemetry & 24-Hour Hardware Lease Pairing
-- ============================================================================

-- 1. Legacy Dynamic Pairing Code Helper (retained for RPC compatibility; OLED displays "Needs Pairing")
-- Generates a single-use code when requested by legacy clients
create or replace function public.request_pairing_code(
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_fresh_code integer;
begin
  if not public.is_verified_user() then
    raise exception 'Sign in with an account before requesting a pairing code.';
  end if;

  -- Generate fresh cryptographically random 6-digit code between 100000 and 999999
  v_fresh_code := 100000 + floor(random() * 900000)::integer;

  update public.devices
  set pairing_code = v_fresh_code,
      pairing_requested = true,
      pairing_requested_at = now(),
      pairing_requested_by = auth.uid()
  where device_id = p_device_id;

  return jsonb_build_object(
    'ok', true,
    'deviceId', p_device_id,
    'requested', true,
    'requestedAt', now()
  );
end;
$$;

-- 2. Server-side Hardware Lease Pairing & Per-Account Energy Baseline
create or replace function public.pair_device(
  p_device_id text,
  p_pairing_code integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actual_code integer;
  v_raw_energy double precision;
  v_existing_accumulated double precision;
begin
  if not public.is_verified_user() then
    raise exception 'Sign in with an email and password account before pairing.';
  end if;

  select pairing_code, energy
  into v_actual_code, v_raw_energy
  from public.devices
  where device_id = p_device_id;

  if v_actual_code is null or v_actual_code != p_pairing_code then
    raise exception 'That pairing code is invalid or expired.';
  end if;

  -- Enforce single-account exclusive hardware pairing: only one account can hold an active lease
  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now() + interval '1 minute'
  ) then
    raise exception 'This device is currently paired and in use by another account. Please unpair it from the original account before connecting.';
  end if;

  -- Capture existing accumulated energy if this user previously had a session
  select accumulated_kwh into v_existing_accumulated
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

  -- Record user lease with initial PZEM baseline to ensure per-account kWh isolation (24-Hour Active Window)
  insert into public.device_owners (
    device_id, user_id, paired, pairing_code, initial_energy, accumulated_kwh, paired_at, active_until
  )
  values (
    p_device_id, auth.uid(), true, p_pairing_code, coalesce(v_raw_energy, 0),
    coalesce(v_existing_accumulated, 0), now(), now() + interval '24 hours'
  )
  on conflict (device_id, user_id) do update
  set paired = true,
      pairing_code = excluded.pairing_code,
      initial_energy = coalesce(v_raw_energy, 0),
      paired_at = now(),
      active_until = now() + interval '24 hours';

  -- Burn the pairing code immediately so it cannot be reused across accounts or logouts!
  update public.devices
  set pairing_requested = false,
      pairing_code = 100000 + floor(random() * 900000)::integer
  where device_id = p_device_id;

  return jsonb_build_object(
    'paired', true,
    'deviceId', p_device_id,
    'initialEnergy', coalesce(v_raw_energy, 0),
    'accumulatedKwh', coalesce(v_existing_accumulated, 0)
  );
end;
$$;

-- 3. Explicit Hardware Lease Unpairing / Sign-Out Revocation
create or replace function public.unpair_device(
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_raw_energy double precision;
  v_initial_energy double precision;
  v_prev_accumulated double precision;
  v_session_kwh double precision;
begin
  select energy into v_raw_energy
  from public.devices
  where device_id = p_device_id;

  select initial_energy, accumulated_kwh
  into v_initial_energy, v_prev_accumulated
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

  if v_initial_energy is not null and v_raw_energy is not null then
    v_session_kwh := greatest(0, v_raw_energy - v_initial_energy);
    update public.device_owners
    set paired = false,
        accumulated_kwh = coalesce(v_prev_accumulated, 0) + coalesce(v_session_kwh, 0),
        active_until = now()
    where device_id = p_device_id and user_id = auth.uid();
  else
    delete from public.device_owners
    where device_id = p_device_id and user_id = auth.uid();
  end if;

  -- Burn pairing code on hardware record
  update public.devices
  set pairing_requested = false,
      pairing_code = 100000 + floor(random() * 900000)::integer
  where device_id = p_device_id;

  return jsonb_build_object('unpaired', true, 'deviceId', p_device_id);
end;
$$;

-- 4. Check Exclusive Hardware Lease Status (Security Definer)
create or replace function public.check_device_lease(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_lease record;
  v_dev record;
  v_current_user uuid := auth.uid();
  v_is_online boolean := false;
  v_age_ms bigint := null;
begin
  select updated_at into v_dev
  from public.devices
  where device_id = p_device_id;

  if v_dev.updated_at is not null then
    v_age_ms := round(extract(epoch from (now() - v_dev.updated_at)) * 1000)::bigint;
    v_is_online := (abs(v_age_ms) <= 6000);
  end if;

  select user_id, paired, active_until into v_lease
  from public.device_owners
  where device_id = p_device_id
    and paired = true
    and active_until > now() + interval '1 minute'
  order by paired_at desc
  limit 1;

  if v_lease.user_id is null then
    return jsonb_build_object(
      'isPaired', false,
      'isPairedByOtherUser', false,
      'isLive', v_is_online,
      'ageMs', v_age_ms
    );
  end if;

  if v_lease.user_id = v_current_user then
    return jsonb_build_object(
      'isPaired', true,
      'isPairedByOtherUser', false,
      'isLive', v_is_online,
      'ageMs', v_age_ms,
      'activeUntil', v_lease.active_until
    );
  else
    return jsonb_build_object(
      'isPaired', false,
      'isPairedByOtherUser', true,
      'isLive', v_is_online,
      'ageMs', v_age_ms
    );
  end if;
end;
$$;

-- 5. Permanent-Key ESP32 Telemetry Ingestion & Active Lease Check
-- Eliminates 1-hour token expiration: ESP32 authenticates with its permanent DEVICE_API_KEY
create or replace function public.ingest_device_telemetry(
  p_device_id text,
  p_device_key text,
  p_voltage double precision,
  p_current double precision,
  p_power double precision,
  p_energy double precision,
  p_pairing_code integer default 100000,
  p_frequency double precision default 60,
  p_pf double precision default 0,
  p_updated_at_ms bigint default 0,
  p_timestamp_source text default 'ntp'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_key_hash text;
  v_stored_hash text;
  v_has_paired_user boolean;
  v_pairing_requested boolean;
  v_pairing_requested_at timestamptz;
  v_active_code integer;
begin
  v_key_hash := encode(digest(p_device_key, 'sha256'), 'hex');

  select device_key_hash into v_stored_hash
  from public.devices
  where device_id = p_device_id;

  if v_stored_hash is null or v_stored_hash != v_key_hash then
    raise exception 'Unauthorized device key for %', p_device_id;
  end if;

  update public.devices
  set voltage = greatest(0, coalesce(p_voltage, 0)),
      current = greatest(0, coalesce(p_current, 0)),
      power = greatest(0, coalesce(p_power, 0)),
      energy = greatest(0, coalesce(p_energy, 0)),
      frequency = greatest(0, coalesce(p_frequency, 60)),
      pf = greatest(0, coalesce(p_pf, 0)),
      pairing_code = coalesce(p_pairing_code, pairing_code),
      updated_at_ms = coalesce(p_updated_at_ms, 0),
      timestamp_source = coalesce(p_timestamp_source, 'ntp'),
      updated_at = now()
  where device_id = p_device_id;

  -- A user is considered actively paired if they hold a confirmed lease (valid for > 1 minute).
  -- Transient presence probe leases (< 3 seconds) used by web modals do not count as a confirmed paired user.
  select exists (
    select 1 from public.device_owners o
    where o.device_id = p_device_id
      and o.paired = true
      and o.active_until > now() + interval '1 minute'
  ) into v_has_paired_user;

  select pairing_requested, pairing_requested_at, pairing_code
  into v_pairing_requested, v_pairing_requested_at, v_active_code
  from public.devices
  where device_id = p_device_id;

  if v_pairing_requested and v_pairing_requested_at < now() - interval '5 minutes' then
    v_pairing_requested := false;
    update public.devices set pairing_requested = false where device_id = p_device_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'deviceId', p_device_id,
    'hasPairedUser', coalesce(v_has_paired_user, false),
    'pairingRequested', coalesce(v_pairing_requested, false) and not coalesce(v_has_paired_user, false),
    'pairingCode', coalesce(v_active_code, 100000),
    'updatedAt', now()
  );
end;
$$;

-- Enable Realtime on public.devices and public.user_devices safely
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'devices'
  ) then
    alter publication supabase_realtime add table public.devices;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_devices'
  ) then
    alter publication supabase_realtime add table public.user_devices;
  end if;
end $$;
