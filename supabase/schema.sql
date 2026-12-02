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

-- Seed initial smart-wire-01 row if not yet provisioned (never overwrites an already-rotated device_key_hash)
insert into public.devices (device_id, device_key_hash, pairing_code)
values (
  'smart-wire-01',
  encode(digest('ww_live_smart_wire_01_secret_key_2026', 'sha256'), 'hex'),
  123456
)
on conflict (device_id) do nothing;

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
alter table public.device_owners add column if not exists manual_lock_appliance_id text;
alter table public.device_owners add column if not exists manual_lock_appliance_name text;
alter table public.device_owners add column if not exists manual_lock_category text not null default 'Other';
alter table public.device_owners add column if not exists manual_lock_baseline_w double precision not null default 0;
alter table public.device_owners add column if not exists manual_lock_tariff_rate double precision not null default 14.83;
alter table public.device_owners add column if not exists manual_lock_started_at timestamptz;
alter table public.device_owners add column if not exists manual_lock_session_id text;
alter table public.device_owners add column if not exists manual_lock_last_energy_kwh double precision;
alter table public.device_owners add column if not exists manual_lock_last_power_w double precision;
alter table public.device_owners add column if not exists manual_lock_last_sample_at timestamptz;
alter table public.device_owners add column if not exists manual_lock_idle_since timestamptz;
alter table public.device_owners add column if not exists manual_lock_sample_count integer not null default 0;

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

-- Helper: Cryptographically secure 6-digit pairing code (100000..999999) via pgcrypto
create or replace function public.generate_secure_pairing_code()
returns integer
language sql
volatile
set search_path = public, extensions
as $$
  select 100000 + (abs(('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 900000)::integer;
$$;

-- 1. Dynamic Pairing Code Request (ownership-guarded, never leaks PIN back to browser response)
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
  v_fresh_code := public.generate_secure_pairing_code();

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
          when coalesce(pairing_failed_attempts, 0) + 1 >= 5 then public.generate_secure_pairing_code()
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
      pairing_code = public.generate_secure_pairing_code()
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

-- 2d. Internal helper to finalize/prune an active manual_lock session cleanly
create or replace function public._finalize_manual_lock_session(
  p_user_id uuid,
  p_session_id text,
  p_end_at timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_sess record;
  v_dur_sec double precision := 0;
  v_final_end timestamptz;
begin
  if p_user_id is null or p_session_id is null then
    return;
  end if;

  select session_id, status, usage_kwh, started_at, last_seen_at
  into v_sess
  from public.user_sessions
  where user_id = p_user_id
    and session_id = p_session_id
    and status in ('active', 'grace_hold');

  if not found then
    return;
  end if;

  v_final_end := coalesce(v_sess.last_seen_at, p_end_at, now());
  v_dur_sec := greatest(0, extract(epoch from (v_final_end - coalesce(v_sess.started_at, v_final_end))));

  if v_dur_sec < 45.0 and coalesce(v_sess.usage_kwh, 0) < 0.0005 then
    delete from public.user_sessions
    where user_id = p_user_id
      and session_id = p_session_id;
  else
    update public.user_sessions
    set status = 'completed',
        ended_at = v_final_end,
        updated_at = now()
    where user_id = p_user_id
      and session_id = p_session_id
      and status in ('active', 'grace_hold');
  end if;
end;
$$;

-- 2e. Trigger to keep Manual Lock state & sessions clean across unpair/lease-expiry/re-pair
create or replace function public.trg_device_owners_manual_lock_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if tg_op = 'UPDATE' and old.paired = true and new.paired = false then
    if old.manual_lock_session_id is not null then
      perform public._finalize_manual_lock_session(old.user_id, old.manual_lock_session_id, now());
    end if;
    new.manual_lock_appliance_id := null;
    new.manual_lock_appliance_name := null;
    new.manual_lock_started_at := null;
    new.manual_lock_session_id := null;
    new.manual_lock_last_energy_kwh := null;
    new.manual_lock_last_power_w := null;
    new.manual_lock_last_sample_at := null;
    new.manual_lock_idle_since := null;
    new.manual_lock_sample_count := 0;
  elsif tg_op = 'UPDATE' and old.paired = false and new.paired = true then
    new.manual_lock_appliance_id := null;
    new.manual_lock_appliance_name := null;
    new.manual_lock_started_at := null;
    new.manual_lock_session_id := null;
    new.manual_lock_last_energy_kwh := null;
    new.manual_lock_last_power_w := null;
    new.manual_lock_last_sample_at := null;
    new.manual_lock_idle_since := null;
    new.manual_lock_sample_count := 0;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'trg_device_owners_manual_lock'
  ) then
    create trigger trg_device_owners_manual_lock
      before update on public.device_owners
      for each row
      execute function public.trg_device_owners_manual_lock_lifecycle();
  end if;
end $$;

-- 2f. Set or Clear Manual Tracking Lock (persists across refreshes, app switches, closures)
create or replace function public.set_manual_tracking_lock(
  p_device_id text,
  p_appliance_id text,
  p_appliance_name text default null,
  p_category text default 'Other',
  p_baseline_w double precision default 0,
  p_tariff_rate double precision default 14.83
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_owner record;
  v_dev record;
  v_safe_baseline double precision := greatest(0, coalesce(p_baseline_w, 0));
  v_safe_rate double precision := case when coalesce(p_tariff_rate, 0) > 0 then p_tariff_rate else 14.83 end;
  v_dev_live boolean := false;
  v_curr_net_w double precision := 0;
  v_new_session_id text := null;
  v_existing_open record;
  v_started_at timestamptz := now();
begin
  if not public.is_verified_user() or v_uid is null then
    raise exception 'Please sign in with an email and password account first.';
  end if;

  select *
  into v_owner
  from public.device_owners
  where device_id = p_device_id
    and user_id = v_uid
    and paired = true
    and active_until > now()
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_paired', 'manualLock', null);
  end if;

  select voltage, power, energy, updated_at
  into v_dev
  from public.devices
  where device_id = p_device_id;

  v_dev_live := v_dev.updated_at is not null
    and v_dev.updated_at >= now() - interval '25 seconds'
    and coalesce(v_dev.voltage, 0) >= 10;
  v_curr_net_w := greatest(0, coalesce(v_dev.power, 0) - v_safe_baseline);

  if v_owner.manual_lock_session_id is not null
     and (p_appliance_id is null or v_owner.manual_lock_appliance_id is distinct from p_appliance_id) then
    perform public._finalize_manual_lock_session(v_uid, v_owner.manual_lock_session_id, now());
  end if;

  if p_appliance_id is null or length(trim(p_appliance_id)) = 0 then
    update public.device_owners
    set manual_lock_appliance_id = null,
        manual_lock_appliance_name = null,
        manual_lock_category = 'Other',
        manual_lock_baseline_w = 0,
        manual_lock_tariff_rate = v_safe_rate,
        manual_lock_started_at = null,
        manual_lock_session_id = null,
        manual_lock_last_energy_kwh = null,
        manual_lock_last_power_w = null,
        manual_lock_last_sample_at = null,
        manual_lock_idle_since = null,
        manual_lock_sample_count = 0
    where device_id = p_device_id
      and user_id = v_uid;

    return jsonb_build_object('ok', true, 'manualLock', null);
  end if;

  if v_owner.manual_lock_appliance_id = p_appliance_id then
    update public.device_owners
    set manual_lock_appliance_name = coalesce(nullif(trim(p_appliance_name), ''), v_owner.manual_lock_appliance_name),
        manual_lock_category = coalesce(nullif(trim(p_category), ''), v_owner.manual_lock_category, 'Other'),
        manual_lock_baseline_w = v_safe_baseline,
        manual_lock_tariff_rate = v_safe_rate
    where device_id = p_device_id
      and user_id = v_uid;

    if v_owner.manual_lock_session_id is not null then
      update public.user_sessions
      set appliance_name = coalesce(nullif(trim(p_appliance_name), ''), appliance_name),
          category = coalesce(nullif(trim(p_category), ''), category),
          tariff_rate = v_safe_rate,
          updated_at = now()
      where user_id = v_uid
        and session_id = v_owner.manual_lock_session_id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'manualLock', jsonb_build_object(
        'applianceId', p_appliance_id,
        'applianceName', coalesce(nullif(trim(p_appliance_name), ''), v_owner.manual_lock_appliance_name),
        'category', coalesce(nullif(trim(p_category), ''), v_owner.manual_lock_category, 'Other'),
        'baselineWatts', v_safe_baseline,
        'tariffRate', v_safe_rate,
        'startedAt', v_owner.manual_lock_started_at,
        'sessionId', v_owner.manual_lock_session_id
      )
    );
  end if;

  select session_id, started_at
  into v_existing_open
  from public.user_sessions
  where user_id = v_uid
    and device_id = p_device_id
    and appliance_id = p_appliance_id
    and status in ('active', 'grace_hold')
  order by started_at desc
  limit 1;

  if v_existing_open.session_id is not null then
    v_new_session_id := v_existing_open.session_id;
    update public.user_sessions
    set status = case when v_dev_live and v_curr_net_w >= 2.0 then 'active' else status end,
        appliance_name = coalesce(nullif(trim(p_appliance_name), ''), appliance_name),
        category = coalesce(nullif(trim(p_category), ''), category),
        confidence = 100,
        tariff_rate = v_safe_rate,
        disaggregation_method = 'manual_lock',
        last_seen_at = case when v_dev_live and v_curr_net_w >= 2.0 then now() else last_seen_at end,
        updated_at = now()
    where user_id = v_uid
      and session_id = v_new_session_id;
  elsif v_dev_live and v_curr_net_w >= 2.0 then
    v_new_session_id := 'mlock_' || round(extract(epoch from v_started_at) * 1000)::bigint::text;
    insert into public.user_sessions (
      user_id, session_id, device_id, appliance_id, appliance_name, category,
      status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method,
      usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
    )
    values (
      v_uid,
      v_new_session_id,
      p_device_id,
      p_appliance_id,
      coalesce(nullif(trim(p_appliance_name), ''), 'Locked Appliance'),
      coalesce(nullif(trim(p_category), ''), 'Other'),
      'active',
      round(v_curr_net_w::numeric, 1)::double precision,
      round(v_curr_net_w::numeric, 1)::double precision,
      100,
      v_safe_rate,
      'manual_lock',
      0,
      0,
      v_started_at,
      v_started_at,
      null,
      v_started_at
    )
    on conflict (user_id, session_id) do nothing;
  end if;

  update public.device_owners
  set manual_lock_appliance_id = p_appliance_id,
      manual_lock_appliance_name = coalesce(nullif(trim(p_appliance_name), ''), 'Locked Appliance'),
      manual_lock_category = coalesce(nullif(trim(p_category), ''), 'Other'),
      manual_lock_baseline_w = v_safe_baseline,
      manual_lock_tariff_rate = v_safe_rate,
      manual_lock_started_at = v_started_at,
      manual_lock_session_id = v_new_session_id,
      manual_lock_last_energy_kwh = greatest(0, coalesce(v_dev.energy, 0)),
      manual_lock_last_power_w = case when v_dev_live then v_curr_net_w else 0 end,
      manual_lock_last_sample_at = coalesce(v_dev.updated_at, v_started_at),
      manual_lock_idle_since = null,
      manual_lock_sample_count = case when v_new_session_id is not null then 1 else 0 end
  where device_id = p_device_id
    and user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'manualLock', jsonb_build_object(
      'applianceId', p_appliance_id,
      'applianceName', coalesce(nullif(trim(p_appliance_name), ''), 'Locked Appliance'),
      'category', coalesce(nullif(trim(p_category), ''), 'Other'),
      'baselineWatts', v_safe_baseline,
      'tariffRate', v_safe_rate,
      'startedAt', v_started_at,
      'sessionId', v_new_session_id
    )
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
        pairing_code = public.generate_secure_pairing_code()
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

  -- Finalize any open server-tracked lock session before expiring stale leases
  perform public._finalize_manual_lock_session(o.user_id, o.manual_lock_session_id, coalesce(o.active_until, now()))
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until <= now()
    and o.manual_lock_session_id is not null;

  -- Expire stale leases
  update public.device_owners
  set paired = false,
      manual_lock_appliance_id = null,
      manual_lock_appliance_name = null,
      manual_lock_session_id = null,
      manual_lock_idle_since = null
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

  select
    user_id, paired, active_until, initial_energy, accumulated_kwh,
    manual_lock_appliance_id, manual_lock_appliance_name, manual_lock_category,
    manual_lock_baseline_w, manual_lock_tariff_rate, manual_lock_started_at, manual_lock_session_id
  into v_lease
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
      'serverNowMs', v_server_now_ms,
      'manualLock', null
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
      'serverNowMs', v_server_now_ms,
      'manualLock', case
        when v_lease.manual_lock_appliance_id is not null then jsonb_build_object(
          'applianceId', v_lease.manual_lock_appliance_id,
          'applianceName', v_lease.manual_lock_appliance_name,
          'category', v_lease.manual_lock_category,
          'baselineWatts', coalesce(v_lease.manual_lock_baseline_w, 0),
          'tariffRate', coalesce(v_lease.manual_lock_tariff_rate, 14.83),
          'startedAt', v_lease.manual_lock_started_at,
          'sessionId', v_lease.manual_lock_session_id
        )
        else null
      end
    );
  else
    return jsonb_build_object(
      'isPaired', false,
      'isPairedByOtherUser', true,
      'isLive', v_is_online,
      'ageMs', v_age_ms,
      'serverNowMs', v_server_now_ms,
      'manualLock', null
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
  v_has_paired_user boolean := false;
  v_pairing_requested boolean;
  v_active_code integer;
  v_last_sample record;
  v_hist_ts timestamptz;
  v_owner record;
  v_raw_ts timestamptz;
  v_eff_ts timestamptz;
  v_dt_sec double precision := 0;
  v_net_w double precision := 0;
  v_prev_net_w double precision := 0;
  v_rate double precision := 14.83;
  v_delta_kwh double precision := 0;
  v_pzem_delta double precision := 0;
  v_base_kwh double precision := 0;
  v_sess_id text;
  v_sess record;
  v_next_usage double precision := 0;
  v_next_cost double precision := 0;
  v_next_count integer := 0;
  v_next_avg_w double precision := 0;
  v_next_peak_w double precision := 0;
  v_next_idle_since timestamptz := null;
  v_idle_sec double precision := 0;
  v_auto_unlocked boolean := false;
begin
  v_key_hash := encode(digest(p_device_key, 'sha256'), 'hex');

  -- Finalize any open server lock session before expiring stale leases
  perform public._finalize_manual_lock_session(o.user_id, o.manual_lock_session_id, coalesce(o.active_until, now()))
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until <= now()
    and o.manual_lock_session_id is not null;

  -- Sweep expired leases for this device cleanly
  update public.device_owners
  set paired = false,
      manual_lock_appliance_id = null,
      manual_lock_appliance_name = null,
      manual_lock_session_id = null,
      manual_lock_idle_since = null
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

  -- Fetch confirmed active leaseholder & Manual Lock configuration
  select *
  into v_owner
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until > now()
  order by o.paired_at desc
  limit 1;

  v_has_paired_user := (v_owner.user_id is not null);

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

    -- 24/7 Server-Side Background Manual Lock Accumulation & AC-Verified Auto-Resume
    if v_has_paired_user and v_owner.manual_lock_appliance_id is not null then
      v_raw_ts := now();
      if coalesce(p_timestamp_source, 'ntp') = 'ntp'
         and coalesce(p_updated_at_ms, 0) > 1000000000000 then
        v_hist_ts := to_timestamp(p_updated_at_ms / 1000.0);
        if v_hist_ts < now() - interval '15 seconds' and v_hist_ts >= now() - interval '7 days' then
          v_raw_ts := v_hist_ts;
        end if;
      end if;

      v_eff_ts := greatest(coalesce(v_owner.manual_lock_last_sample_at, v_raw_ts), v_raw_ts);
      v_dt_sec := greatest(0, extract(epoch from (v_eff_ts - coalesce(v_owner.manual_lock_last_sample_at, v_eff_ts))));
      v_net_w := greatest(0, coalesce(v_power, 0) - coalesce(v_owner.manual_lock_baseline_w, 0));
      v_prev_net_w := greatest(0, coalesce(v_owner.manual_lock_last_power_w, v_net_w));
      v_rate := case when coalesce(v_owner.manual_lock_tariff_rate, 0) > 0 then v_owner.manual_lock_tariff_rate else 14.83 end;
      v_sess_id := v_owner.manual_lock_session_id;
      v_next_idle_since := v_owner.manual_lock_idle_since;
      v_next_count := coalesce(v_owner.manual_lock_sample_count, 0);

      if coalesce(v_voltage, 0) < 10 or v_preserve_energy then
        v_delta_kwh := 0;
      elsif v_dt_sec <= 30.0 then
        if v_net_w >= 2.0 or v_prev_net_w >= 2.0 then
          v_delta_kwh := (((v_prev_net_w + v_net_w) / 2.0) * (v_dt_sec / 3600.0)) / 1000.0;
        else
          v_delta_kwh := 0;
        end if;
      else
        v_pzem_delta := greatest(0, coalesce(v_energy, 0) - coalesce(v_owner.manual_lock_last_energy_kwh, v_energy));
        v_base_kwh := (coalesce(v_owner.manual_lock_baseline_w, 0) * (least(v_dt_sec, 86400.0) / 3600.0)) / 1000.0;
        v_delta_kwh := greatest(0, v_pzem_delta - v_base_kwh);
      end if;

      if coalesce(v_voltage, 0) < 10 or v_preserve_energy then
        v_next_idle_since := null;
        if v_sess_id is not null then
          update public.user_sessions
          set status = 'grace_hold',
              updated_at = now()
          where user_id = v_owner.user_id
            and session_id = v_sess_id
            and status = 'active';
        end if;
      elsif v_net_w >= 2.0 or v_delta_kwh >= 0.0005 then
        if v_net_w >= 2.0 then
          v_next_idle_since := null;
        elsif v_next_idle_since is null then
          v_next_idle_since := v_eff_ts;
        end if;

        if v_sess_id is null then
          v_sess_id := 'mlock_' || round(extract(epoch from v_eff_ts) * 1000)::bigint::text;
          v_next_count := 1;
          v_next_usage := round(greatest(0, v_delta_kwh)::numeric, 6)::double precision;
          v_next_cost := round((v_next_usage * v_rate)::numeric, 4)::double precision;
          v_next_avg_w := round(
            (case
              when v_net_w >= 2.0 then v_net_w
              when v_dt_sec > 0 then least(3500.0, (v_delta_kwh * 3600.0 * 1000.0) / least(v_dt_sec, 86400.0))
              else 0
            end)::numeric,
            1
          )::double precision;
          v_next_peak_w := greatest(v_next_avg_w, round(v_net_w::numeric, 1)::double precision);

          insert into public.user_sessions (
            user_id, session_id, device_id, appliance_id, appliance_name, category,
            status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method,
            usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
          )
          values (
            v_owner.user_id,
            v_sess_id,
            p_device_id,
            v_owner.manual_lock_appliance_id,
            coalesce(v_owner.manual_lock_appliance_name, 'Locked Appliance'),
            coalesce(v_owner.manual_lock_category, 'Other'),
            case when v_net_w >= 2.0 then 'active' else 'grace_hold' end,
            v_next_avg_w,
            v_next_peak_w,
            100,
            v_rate,
            'manual_lock',
            v_next_usage,
            v_next_cost,
            case
              when v_net_w < 2.0 and v_owner.manual_lock_last_sample_at is not null then v_owner.manual_lock_last_sample_at
              else v_eff_ts
            end,
            v_eff_ts,
            null,
            now()
          )
          on conflict (user_id, session_id) do nothing;
        else
          select usage_kwh, avg_w, peak_w, started_at, last_seen_at
          into v_sess
          from public.user_sessions
          where user_id = v_owner.user_id
            and session_id = v_sess_id;

          if found then
            v_next_usage := round((coalesce(v_sess.usage_kwh, 0) + greatest(0, v_delta_kwh))::numeric, 6)::double precision;
            v_next_cost := round((v_next_usage * v_rate)::numeric, 4)::double precision;
            if v_net_w >= 2.0 then
              v_next_count := greatest(1, v_next_count) + 1;
              v_next_avg_w := round(((coalesce(v_sess.avg_w, v_net_w) * greatest(1, v_next_count - 1) + v_net_w) / v_next_count)::numeric, 1)::double precision;
            else
              v_next_avg_w := coalesce(v_sess.avg_w, 0);
            end if;
            v_next_peak_w := round(greatest(coalesce(v_sess.peak_w, 0), v_net_w)::numeric, 1)::double precision;

            update public.user_sessions
            set status = case when v_net_w >= 2.0 then 'active' else 'grace_hold' end,
                usage_kwh = v_next_usage,
                cost = v_next_cost,
                avg_w = v_next_avg_w,
                peak_w = v_next_peak_w,
                confidence = 100,
                tariff_rate = v_rate,
                disaggregation_method = 'manual_lock',
                last_seen_at = v_eff_ts,
                ended_at = null,
                updated_at = now()
            where user_id = v_owner.user_id
              and session_id = v_sess_id;
          end if;
        end if;
      else
        if v_sess_id is not null then
          v_next_idle_since := coalesce(v_owner.manual_lock_idle_since, v_eff_ts);
          v_idle_sec := greatest(0, extract(epoch from (v_eff_ts - v_next_idle_since)));

          if v_idle_sec >= 120.0 then
            perform public._finalize_manual_lock_session(v_owner.user_id, v_sess_id, v_eff_ts);
            update public.device_owners
            set manual_lock_appliance_id = null,
                manual_lock_appliance_name = null,
                manual_lock_started_at = null,
                manual_lock_session_id = null,
                manual_lock_last_energy_kwh = case
                  when coalesce(v_voltage, 0) >= 10 and not v_preserve_energy then coalesce(v_energy, 0)
                  else manual_lock_last_energy_kwh
                end,
                manual_lock_last_power_w = v_net_w,
                manual_lock_last_sample_at = v_eff_ts,
                manual_lock_idle_since = null,
                manual_lock_sample_count = 0
            where device_id = p_device_id
              and user_id = v_owner.user_id;
            v_auto_unlocked := true;
          elsif v_idle_sec >= 10.0 then
            update public.user_sessions
            set status = 'grace_hold',
                updated_at = now()
            where user_id = v_owner.user_id
              and session_id = v_sess_id
              and status = 'active';
          end if;
        end if;
      end if;

      if not v_auto_unlocked then
        update public.device_owners
        set manual_lock_session_id = v_sess_id,
            manual_lock_idle_since = v_next_idle_since,
            manual_lock_last_power_w = v_net_w,
            manual_lock_last_sample_at = v_eff_ts,
            manual_lock_sample_count = v_next_count,
            manual_lock_last_energy_kwh = case
              when coalesce(v_voltage, 0) >= 10 and not v_preserve_energy then coalesce(v_energy, 0)
              else manual_lock_last_energy_kwh
            end
        where device_id = p_device_id
          and user_id = v_owner.user_id;
      end if;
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
    'updatedAt', now()
  );
end;
$$;

-- Telemetry retention maintenance helper (invoke via pg_cron or service_role)
create or replace function public.prune_old_telemetry_samples(p_retention_days integer default 45)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(7, coalesce(p_retention_days, 45));
  v_deleted bigint := 0;
begin
  delete from public.device_telemetry_samples
  where recorded_at < now() - make_interval(days => v_days);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Tighten EXECUTE permissions on SECURITY DEFINER RPCs
revoke all on function public.prune_old_telemetry_samples(integer) from public, anon, authenticated;
revoke all on function public.generate_secure_pairing_code() from public, anon, authenticated;
revoke all on function public._finalize_manual_lock_session(uuid, text, timestamptz) from public, anon, authenticated;

revoke all on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) to authenticated;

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

-- Enable Realtime on public.devices, public.device_owners, public.user_devices, and public.user_sessions safely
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
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'device_owners'
  ) then
    alter publication supabase_realtime add table public.device_owners;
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
