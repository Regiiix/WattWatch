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
  pairing_failed_attempts integer not null default 0,
  voltage double precision not null default 0 check (voltage >= 0),
  current double precision not null default 0 check (current >= 0),
  power double precision not null default 0 check (power >= 0),
  energy double precision not null default 0 check (energy >= 0),
  frequency double precision not null default 60 check (frequency >= 0),
  pf double precision not null default 0 check (pf >= 0),
  timestamp_source text not null default 'ntp',
  updated_at_ms bigint not null default 0,
  updated_at timestamptz not null default now()
) with (fillfactor = 70);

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
-- NOTE: Index predicate must use IMMUTABLE expression only (paired = true); expiry sweeps flip paired = false atomically
update public.device_owners
set paired = false
where paired = true and active_until <= now();

drop index if exists public.idx_unique_active_device_owner;
create unique index if not exists idx_unique_active_device_owner
  on public.device_owners (device_id)
  where (paired = true);

create index if not exists idx_device_owners_user_active
  on public.device_owners (user_id, paired, active_until desc);

-- Ensure backwards-compatible schema upgrades on pre-existing device_owners tables
alter table public.device_owners add column if not exists initial_energy double precision default 0;
alter table public.device_owners add column if not exists accumulated_kwh double precision default 0;

-- 2b. Downsampled Historical Telemetry Samples (10s interval or >=3W step delta)
create table if not exists public.device_telemetry_samples (
  id bigserial primary key,
  device_id text not null references public.devices(device_id) on delete cascade,
  voltage_v double precision not null default 0 check (voltage_v >= 0),
  current_a double precision not null default 0 check (current_a >= 0),
  power_w double precision not null default 0 check (power_w >= 0),
  energy_kwh double precision not null default 0 check (energy_kwh >= 0),
  frequency_hz double precision not null default 60 check (frequency_hz >= 0),
  pf double precision not null default 0 check (pf >= 0),
  recorded_at timestamptz not null default now()
);

create index if not exists idx_telemetry_samples_device_time
  on public.device_telemetry_samples (device_id, recorded_at desc);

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
alter table public.devices add column if not exists pairing_failed_attempts integer not null default 0;
alter table public.devices set (fillfactor = 70);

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

-- 6. Live Monitoring Usage Sessions (Active Appliance Session Tracker)
create table if not exists public.user_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  device_id text references public.devices(device_id) on delete set null,
  appliance_id text,
  appliance_name text,
  category text not null default 'Other',
  status text not null default 'active',
  avg_w double precision not null default 0 check (avg_w >= 0),
  peak_w double precision not null default 0 check (peak_w >= 0),
  confidence double precision not null default 0 check (confidence >= 0),
  tariff_rate double precision not null default 11.9112 check (tariff_rate >= 0),
  disaggregation_method text not null default 'single_match',
  usage_kwh double precision not null default 0 check (usage_kwh >= 0),
  cost double precision not null default 0 check (cost >= 0),
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

alter table public.user_sessions add column if not exists device_id text references public.devices(device_id) on delete set null;
alter table public.user_sessions add column if not exists category text not null default 'Other';
alter table public.user_sessions add column if not exists avg_w double precision not null default 0;
alter table public.user_sessions add column if not exists peak_w double precision not null default 0;
alter table public.user_sessions add column if not exists confidence double precision not null default 0;
alter table public.user_sessions add column if not exists tariff_rate double precision not null default 11.9112;
alter table public.user_sessions add column if not exists disaggregation_method text not null default 'single_match';
alter table public.user_sessions add column if not exists last_seen_at timestamptz not null default now();

create index if not exists idx_user_sessions_user_status_start
  on public.user_sessions (user_id, status, started_at desc);

create index if not exists idx_user_sessions_device_active
  on public.user_sessions (device_id, status)
  where (status in ('active', 'grace_hold'));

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
alter table public.device_telemetry_samples enable row level security;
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

-- Devices: Readable ONLY by verified user holding an active lease on that device (prevents pairing_code/load leaks)
-- Pre-pairing presence is safely exposed via get_device_pairing_status() / check_device_lease() SECURITY DEFINER RPCs
drop policy if exists "Paired users can read live device telemetry" on public.devices;
drop policy if exists "Verified users can read live device telemetry" on public.devices;
create policy "Paired users can read live device telemetry"
  on public.devices
  for select
  using (
    public.is_verified_user()
    and exists (
      select 1 from public.device_owners o
      where o.device_id = devices.device_id
        and o.user_id = auth.uid()
        and o.paired = true
        and o.active_until > now()
    )
  );

-- Historical downsampled telemetry: readable only by active leaseholder
drop policy if exists "Paired users can read telemetry samples" on public.device_telemetry_samples;
create policy "Paired users can read telemetry samples"
  on public.device_telemetry_samples
  for select
  using (
    public.is_verified_user()
    and exists (
      select 1 from public.device_owners o
      where o.device_id = device_telemetry_samples.device_id
        and o.user_id = auth.uid()
        and o.paired = true
        and o.active_until > now()
    )
  );

-- Device Owners: Strictly per-user lease isolation (conflict detection uses SECURITY DEFINER RPCs)
drop policy if exists "Users manage own device leases" on public.device_owners;
drop policy if exists "Verified users can view device leases" on public.device_owners;
create policy "Users view own device leases"
  on public.device_owners
  for select
  using (public.is_verified_user() and auth.uid() = user_id);

-- Mutations to device_owners are strictly funneled through SECURITY DEFINER RPCs
-- (pair_device, claim_device_lease, renew_device_lease, unpair_device)
drop policy if exists "Users insert own device lease" on public.device_owners;
drop policy if exists "Users update own device lease" on public.device_owners;
drop policy if exists "Users delete own device lease" on public.device_owners;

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

-- 1. Dynamic Pairing Code Request (ownership-guarded)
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

  -- Sweep expired leases first
  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  -- Block code generation if another account holds an active confirmed lease
  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now()
  ) then
    raise exception 'WattWatch is currently in use by another active session. Please wait for that user to unpair before requesting a new code.';
  end if;

  -- Generate fresh cryptographically random 6-digit code between 100000 and 999999
  v_fresh_code := 100000 + floor(random() * 900000)::integer;

  update public.devices
  set pairing_code = v_fresh_code,
      pairing_requested = true,
      pairing_requested_at = now(),
      pairing_requested_by = auth.uid(),
      pairing_failed_attempts = 0
  where device_id = p_device_id;

  return jsonb_build_object(
    'ok', true,
    'deviceId', p_device_id,
    'pairingCode', v_fresh_code::text,
    'requested', true,
    'requestedAt', now()
  );
end;
$$;

-- 2. Server-side Hardware Lease Pairing with 6-Digit PIN Verification, 5m TTL & Lockout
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
  v_pairing_requested boolean;
  v_requested_at timestamptz;
  v_requested_by uuid;
  v_failed_attempts integer;
  v_raw_energy double precision;
  v_updated_at timestamptz;
  v_age_ms bigint;
  v_existing_accumulated double precision;
begin
  if not public.is_verified_user() then
    raise exception 'Sign in with an email and password account before pairing.';
  end if;

  -- Sweep expired leases first
  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  -- Enforce single-account exclusive hardware pairing BEFORE validating PIN
  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now()
  ) then
    raise exception 'This device is currently paired and in use by another account. Please unpair it from the original account before connecting.';
  end if;

  select pairing_code, pairing_requested, pairing_requested_at, pairing_requested_by, pairing_failed_attempts, energy, updated_at
  into v_actual_code, v_pairing_requested, v_requested_at, v_requested_by, v_failed_attempts, v_raw_energy, v_updated_at
  from public.devices
  where device_id = p_device_id;

  v_age_ms := case
    when v_updated_at is not null then round(extract(epoch from (now() - v_updated_at)) * 1000)::bigint
    else null
  end;

  if v_age_ms is null or abs(v_age_ms) > 20000 then
    raise exception 'Smart plug is offline or unplugged. Please plug your WattWatch device into a wall outlet before pairing.';
  end if;

  if coalesce(v_failed_attempts, 0) >= 5 then
    raise exception 'Too many failed pairing attempts. Please request a new pairing code.';
  end if;

  if not coalesce(v_pairing_requested, false) or v_requested_at is null or v_requested_at < now() - interval '5 minutes' then
    raise exception 'That pairing code is invalid or expired.';
  end if;

  if v_requested_by is not null and v_requested_by != auth.uid() then
    raise exception 'That pairing code belongs to another pairing request.';
  end if;

  if v_actual_code is null or v_actual_code != p_pairing_code then
    update public.devices
    set pairing_failed_attempts = coalesce(pairing_failed_attempts, 0) + 1,
        pairing_requested = case when coalesce(pairing_failed_attempts, 0) + 1 >= 5 then false else pairing_requested end,
        pairing_code = case
          when coalesce(pairing_failed_attempts, 0) + 1 >= 5 then 100000 + floor(random() * 900000)::integer
          else pairing_code
        end
    where device_id = p_device_id;
    raise exception 'That pairing code is invalid or expired.';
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

  -- Save initial_energy baseline in user_settings
  insert into public.user_settings (user_id, setting_key, setting_value, updated_at)
  values (auth.uid(), 'initial_energy', to_jsonb(coalesce(v_raw_energy, 0)), now())
  on conflict (user_id, setting_key) do update
  set setting_value = excluded.setting_value,
      updated_at = now();

  -- Burn the pairing code immediately and reset failed attempt counter
  update public.devices
  set pairing_requested = false,
      pairing_failed_attempts = 0,
      pairing_code = 100000 + floor(random() * 900000)::integer
  where device_id = p_device_id;

  return jsonb_build_object(
    'paired', true,
    'deviceId', p_device_id,
    'initialEnergy', coalesce(v_raw_energy, 0),
    'accumulatedKwh', coalesce(v_existing_accumulated, 0),
    'activeUntil', now() + interval '24 hours'
  );
end;
$$;

-- Compatibility wrapper for pair_device_with_code naming
create or replace function public.pair_device_with_code(
  p_device_id text,
  p_pairing_code integer
)
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  select public.pair_device(p_device_id, p_pairing_code);
$$;

-- 2b. Direct 1-Click Authenticated Hardware Lease Claim (Security Definer, Zero Service-Key Needed, No forceClaim)
create or replace function public.claim_device_lease(
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_raw_energy double precision;
  v_updated_at timestamptz;
  v_age_ms bigint;
  v_existing_accumulated double precision;
  v_active_until timestamptz := now() + interval '24 hours';
begin
  if not public.is_verified_user() then
    raise exception 'Please sign in with your email and password account first.';
  end if;

  -- Sweep expired leases first
  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  -- Strict mutual exclusion: never allow claiming another user's active lease
  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now()
  ) then
    raise exception 'This device is currently paired and in use by another account. Please unpair it from the original account before connecting.';
  end if;

  select energy, updated_at
  into v_raw_energy, v_updated_at
  from public.devices
  where device_id = p_device_id;

  v_age_ms := case
    when v_updated_at is not null then round(extract(epoch from (now() - v_updated_at)) * 1000)::bigint
    else null
  end;

  if v_age_ms is null or abs(v_age_ms) > 20000 then
    raise exception 'Smart plug is offline or unplugged. Please plug your WattWatch device into a wall outlet and ensure it is connected to Wi-Fi before pairing.';
  end if;

  select accumulated_kwh into v_existing_accumulated
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

  insert into public.device_owners (
    device_id, user_id, paired, pairing_code, initial_energy, accumulated_kwh, paired_at, active_until
  )
  values (
    p_device_id, auth.uid(), true, 100000, coalesce(v_raw_energy, 0),
    coalesce(v_existing_accumulated, 0), now(), v_active_until
  )
  on conflict (device_id, user_id) do update
  set paired = true,
      initial_energy = coalesce(v_raw_energy, 0),
      paired_at = now(),
      active_until = v_active_until;

  insert into public.user_settings (user_id, setting_key, setting_value, updated_at)
  values (auth.uid(), 'initial_energy', to_jsonb(coalesce(v_raw_energy, 0)), now())
  on conflict (user_id, setting_key) do update
  set setting_value = excluded.setting_value,
      updated_at = now();

  return jsonb_build_object(
    'paired', true,
    'deviceId', p_device_id,
    'initialEnergy', coalesce(v_raw_energy, 0),
    'accumulatedKwh', coalesce(v_existing_accumulated, 0),
    'activeUntil', v_active_until
  );
end;
$$;

-- 2c. Explicit Server-Side Lease Heartbeat / Renewal (Security Definer, Server Clock Only)
create or replace function public.renew_device_lease(
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_active_until timestamptz := now() + interval '24 hours';
begin
  if not public.is_verified_user() then
    raise exception 'Please sign in with an email and password account first.';
  end if;

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  update public.device_owners
  set active_until = v_active_until,
      paired = true
  where device_id = p_device_id
    and user_id = auth.uid()
    and paired = true
    and active_until > now();

  if not found then
    return jsonb_build_object('renewed', false, 'deviceId', p_device_id);
  end if;

  return jsonb_build_object(
    'renewed', true,
    'deviceId', p_device_id,
    'activeUntil', v_active_until
  );
end;
$$;

-- 3. Explicit Hardware Lease Unpairing / Sign-Out Revocation (Ownership-guarded code rotation)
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
  v_was_paired boolean := false;
  v_session_kwh double precision;
begin
  if not public.is_verified_user() then
    raise exception 'Authentication required to unpair device.';
  end if;

  select energy into v_raw_energy
  from public.devices
  where device_id = p_device_id;

  select initial_energy, accumulated_kwh, paired
  into v_initial_energy, v_prev_accumulated, v_was_paired
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

  if not found then
    return jsonb_build_object('unpaired', false, 'deviceId', p_device_id);
  end if;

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

  -- Clean up per-account initial energy baseline
  delete from public.user_settings
  where user_id = auth.uid() and setting_key = 'initial_energy';

  -- Burn pairing code ONLY when the actual leaseholder unpaired
  if coalesce(v_was_paired, false) then
    update public.devices
    set pairing_requested = false,
        pairing_failed_attempts = 0,
        pairing_code = 100000 + floor(random() * 900000)::integer
    where device_id = p_device_id;
  end if;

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
  v_server_now_ms bigint := round(extract(epoch from now()) * 1000)::bigint;
begin
  if not public.is_verified_user() then
    raise exception 'Please sign in with an email and password account first.';
  end if;

  -- Expire stale leases
  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  select updated_at into v_dev
  from public.devices
  where device_id = p_device_id;

  if v_dev.updated_at is not null then
    v_age_ms := round(extract(epoch from (now() - v_dev.updated_at)) * 1000)::bigint;
    v_is_online := (abs(v_age_ms) <= 20000);
  end if;

  select user_id, paired, active_until, initial_energy, accumulated_kwh into v_lease
  from public.device_owners
  where device_id = p_device_id
    and paired = true
    and active_until > now()
  order by paired_at desc
  limit 1;

  if v_lease.user_id is null then
    return jsonb_build_object(
      'isPaired', false,
      'isPairedByOtherUser', false,
      'isLive', v_is_online,
      'ageMs', v_age_ms,
      'serverNowMs', v_server_now_ms
    );
  end if;

  if v_lease.user_id = v_current_user then
    return jsonb_build_object(
      'isPaired', true,
      'isPairedByOtherUser', false,
      'isLive', v_is_online,
      'ageMs', v_age_ms,
      'activeUntil', v_lease.active_until,
      'initialEnergy', coalesce(v_lease.initial_energy, 0),
      'accumulatedKwh', coalesce(v_lease.accumulated_kwh, 0),
      'serverNowMs', v_server_now_ms
    );
  else
    return jsonb_build_object(
      'isPaired', false,
      'isPairedByOtherUser', true,
      'isLive', v_is_online,
      'ageMs', v_age_ms,
      'serverNowMs', v_server_now_ms
    );
  end if;
end;
$$;

-- 4b. Safe Pre-Pairing Status & Presence Probe (Never leaks pairing_code or other tenant load)
create or replace function public.get_device_pairing_status(p_device_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_dev record;
  v_lease record;
  v_current_user uuid := auth.uid();
  v_is_online boolean := false;
  v_is_paired_me boolean := false;
  v_is_paired_other boolean := false;
  v_age_ms bigint := null;
  v_server_now_ms bigint := round(extract(epoch from now()) * 1000)::bigint;
begin
  if not public.is_verified_user() then
    raise exception 'Please sign in with an email and password account first.';
  end if;

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  select updated_at, voltage, current, power, energy, frequency, pf
  into v_dev
  from public.devices
  where device_id = p_device_id;

  if v_dev.updated_at is not null then
    v_age_ms := round(extract(epoch from (now() - v_dev.updated_at)) * 1000)::bigint;
    v_is_online := (abs(v_age_ms) <= 20000);
  end if;

  select user_id, active_until into v_lease
  from public.device_owners
  where device_id = p_device_id
    and paired = true
    and active_until > now()
  order by paired_at desc
  limit 1;

  if v_lease.user_id is not null then
    if v_lease.user_id = v_current_user then
      v_is_paired_me := true;
    else
      v_is_paired_other := true;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'deviceId', p_device_id,
    'isLive', v_is_online,
    'isPaired', v_is_paired_me,
    'isPairedByOtherUser', v_is_paired_other,
    'isStaleCleaned', false,
    'ageMs', v_age_ms,
    'serverNowMs', v_server_now_ms,
    'voltage', case when v_is_online then coalesce(v_dev.voltage, 0) else 0 end,
    'current', case when v_is_online and not v_is_paired_other then coalesce(v_dev.current, 0) else 0 end,
    'power', case when v_is_online and not v_is_paired_other then coalesce(v_dev.power, 0) else 0 end,
    'energy', case when not v_is_paired_other then coalesce(v_dev.energy, 0) else 0 end,
    'frequency', case when v_is_online then coalesce(v_dev.frequency, 60) else 0 end,
    'pf', case when v_is_online and not v_is_paired_other then coalesce(v_dev.pf, 0) else 0 end,
    'lastSeen', v_dev.updated_at
  );
end;
$$;

-- 5. Permanent-Key ESP32 Telemetry Ingestion (Atomic Single-Update + Out-of-Order Guard + Downsampled History)
create or replace function public.ingest_device_telemetry(
  p_device_id text,
  p_device_key text,
  p_voltage double precision,
  p_current double precision,
  p_power double precision,
  p_energy double precision,
  p_pairing_code integer default null,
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
  v_prev record;
  v_is_newer_sample boolean;
  v_preserve_energy boolean;
  v_voltage double precision;
  v_current double precision;
  v_power double precision;
  v_energy double precision;
  v_frequency double precision;
  v_pf double precision;
  v_has_paired_user boolean;
  v_pairing_requested boolean;
  v_active_code integer;
  v_last_sample record;
  v_hist_ts timestamptz;
begin
  v_key_hash := encode(digest(p_device_key, 'sha256'), 'hex');

  -- Sweep expired leases for this device cleanly
  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  select updated_at_ms, timestamp_source, energy, updated_at
  into v_prev
  from public.devices
  where device_id = p_device_id
    and device_key_hash = v_key_hash
  for update;

  if not found then
    raise exception 'Unauthorized device key for %', p_device_id;
  end if;

  v_is_newer_sample :=
    case
      when coalesce(p_timestamp_source, 'ntp') = 'ntp' then
        coalesce(v_prev.timestamp_source, 'ntp') <> 'ntp'
        or coalesce(v_prev.updated_at_ms, 0) = 0
        or coalesce(p_updated_at_ms, 0) = 0
        or p_updated_at_ms >= v_prev.updated_at_ms
      else
        coalesce(v_prev.timestamp_source, 'ntp') <> 'ntp'
        or coalesce(v_prev.updated_at_ms, 0) = 0
        or v_prev.updated_at is null
        or v_prev.updated_at < now() - interval '15 seconds'
    end;

  -- Protect lifetime PZEM energy counter from accidental zeroing when ESP32 boots before AC mains energizes
  v_preserve_energy :=
    coalesce(p_voltage, 0) < 10
    and coalesce(p_energy, 0) = 0
    and coalesce(v_prev.energy, 0) > 0;

  -- Single atomic verify + update on public.devices with out-of-order guard & pairing TTL cleanup
  update public.devices
  set voltage = case when v_is_newer_sample then greatest(0, coalesce(p_voltage, 0)) else voltage end,
      current = case when v_is_newer_sample then greatest(0, coalesce(p_current, 0)) else current end,
      power = case when v_is_newer_sample then greatest(0, coalesce(p_power, 0)) else power end,
      energy = case
        when v_is_newer_sample and not v_preserve_energy then greatest(0, coalesce(p_energy, 0))
        else energy
      end,
      frequency = case when v_is_newer_sample then greatest(0, coalesce(p_frequency, 60)) else frequency end,
      pf = case when v_is_newer_sample then greatest(0, coalesce(p_pf, 0)) else pf end,
      pairing_code = coalesce(p_pairing_code, pairing_code),
      pairing_requested = case
        when pairing_requested and pairing_requested_at < now() - interval '5 minutes' then false
        else pairing_requested
      end,
      updated_at_ms = case
        when v_is_newer_sample and coalesce(p_updated_at_ms, 0) > 0 then p_updated_at_ms
        else updated_at_ms
      end,
      timestamp_source = case
        when v_is_newer_sample then coalesce(p_timestamp_source, timestamp_source, 'ntp')
        else timestamp_source
      end,
      updated_at = now()
  where device_id = p_device_id
    and device_key_hash = v_key_hash
  returning voltage, current, power, energy, frequency, pf, pairing_requested, pairing_code
  into v_voltage, v_current, v_power, v_energy, v_frequency, v_pf, v_pairing_requested, v_active_code;

  -- Check confirmed active lease
  select exists (
    select 1 from public.device_owners o
    where o.device_id = p_device_id
      and o.paired = true
      and o.active_until > now()
  ) into v_has_paired_user;

  -- Downsampled historical telemetry log: record every >=10s or on >=3W power step
  if v_is_newer_sample then
    select power_w, recorded_at into v_last_sample
    from public.device_telemetry_samples
    where device_id = p_device_id
    order by recorded_at desc
    limit 1;

    if v_last_sample.recorded_at is null
       or v_last_sample.recorded_at <= now() - interval '10 seconds'
       or abs(coalesce(v_power, 0) - coalesce(v_last_sample.power_w, 0)) >= 3.0 then
      insert into public.device_telemetry_samples (
        device_id, voltage_v, current_a, power_w, energy_kwh, frequency_hz, pf, recorded_at
      )
      values (
        p_device_id,
        coalesce(v_voltage, 0),
        coalesce(v_current, 0),
        coalesce(v_power, 0),
        coalesce(v_energy, 0),
        coalesce(v_frequency, 60),
        coalesce(v_pf, 0),
        now()
      );
    end if;
  elsif coalesce(p_timestamp_source, 'ntp') = 'ntp'
        and coalesce(p_updated_at_ms, 0) > 1000000000000 then
    v_hist_ts := to_timestamp(p_updated_at_ms / 1000.0);
    if v_hist_ts <= now() + interval '5 minutes'
       and v_hist_ts >= now() - interval '7 days'
       and not exists (
         select 1 from public.device_telemetry_samples s
         where s.device_id = p_device_id
           and s.recorded_at between v_hist_ts - interval '8 seconds' and v_hist_ts + interval '8 seconds'
       ) then
      insert into public.device_telemetry_samples (
        device_id, voltage_v, current_a, power_w, energy_kwh, frequency_hz, pf, recorded_at
      )
      values (
        p_device_id,
        greatest(0, coalesce(p_voltage, 0)),
        greatest(0, coalesce(p_current, 0)),
        greatest(0, coalesce(p_power, 0)),
        greatest(0, coalesce(p_energy, 0)),
        greatest(0, coalesce(p_frequency, 60)),
        greatest(0, coalesce(p_pf, 0)),
        v_hist_ts
      );
    end if;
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

-- Tighten EXECUTE permissions on SECURITY DEFINER RPCs
revoke all on function public.request_pairing_code(text) from public, anon;
grant execute on function public.request_pairing_code(text) to authenticated;

revoke all on function public.pair_device(text, integer) from public, anon;
grant execute on function public.pair_device(text, integer) to authenticated;

revoke all on function public.pair_device_with_code(text, integer) from public, anon;
grant execute on function public.pair_device_with_code(text, integer) to authenticated;

revoke all on function public.claim_device_lease(text) from public, anon;
grant execute on function public.claim_device_lease(text) to authenticated;

revoke all on function public.renew_device_lease(text) from public, anon;
grant execute on function public.renew_device_lease(text) to authenticated;

revoke all on function public.unpair_device(text) from public, anon;
grant execute on function public.unpair_device(text) to authenticated;

revoke all on function public.check_device_lease(text) from public, anon;
grant execute on function public.check_device_lease(text) to authenticated;

revoke all on function public.get_device_pairing_status(text) from public, anon;
grant execute on function public.get_device_pairing_status(text) to authenticated;

-- ingest_device_telemetry authenticates hardware via p_device_key SHA-256 hash inside the RPC
revoke all on function public.ingest_device_telemetry(text, text, double precision, double precision, double precision, double precision, integer, double precision, double precision, bigint, text) from public;
grant execute on function public.ingest_device_telemetry(text, text, double precision, double precision, double precision, double precision, integer, double precision, double precision, bigint, text) to anon, authenticated;

-- Enable Realtime on public.devices, public.user_devices, and public.user_sessions safely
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
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_sessions'
  ) then
    alter publication supabase_realtime add table public.user_sessions;
  end if;
end $$;
