-- ============================================================================
-- WattWatch Phase 2 Idempotent Upgrade Migration (2026-11-14)
-- Safe to run on an existing WattWatch Supabase database via SQL Editor.
-- ============================================================================

-- 1. Devices fillfactor + pairing & backwards-compatible columns
alter table public.devices add column if not exists pairing_requested boolean not null default false;
alter table public.devices add column if not exists pairing_requested_at timestamptz;
alter table public.devices add column if not exists pairing_requested_by uuid references auth.users(id);
alter table public.devices add column if not exists pairing_failed_attempts integer not null default 0;
alter table public.devices set (fillfactor = 70);

alter table public.device_owners add column if not exists initial_energy double precision not null default 0;
alter table public.device_owners add column if not exists accumulated_kwh double precision not null default 0;

alter table public.user_devices add column if not exists category text not null default 'general';
alter table public.user_devices add column if not exists daily_hours double precision not null default 4;
alter table public.user_devices add column if not exists modes jsonb default '[]'::jsonb;

-- 2. Fix non-immutable partial index on device_owners & add active user lookup index
update public.device_owners
set paired = false
where paired = true and active_until <= now();

drop index if exists public.idx_unique_active_device_owner;
create unique index if not exists idx_unique_active_device_owner
  on public.device_owners (device_id)
  where (paired = true);

create index if not exists idx_device_owners_user_active
  on public.device_owners (user_id, paired, active_until desc);

-- 3. Create downsampled historical telemetry samples table (10s or >=3W delta)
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

alter table public.device_telemetry_samples enable row level security;

-- 4. Evolve user_sessions for Active Appliance Session Tracker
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

-- 5. Tighten RLS on devices, device_telemetry_samples & device_owners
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

drop policy if exists "Users manage own device leases" on public.device_owners;
drop policy if exists "Verified users can view device leases" on public.device_owners;
drop policy if exists "Users view own device leases" on public.device_owners;
create policy "Users view own device leases"
  on public.device_owners
  for select
  using (public.is_verified_user() and auth.uid() = user_id);

-- 6. Replace / create hardened SECURITY DEFINER RPCs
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

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now() + interval '1 minute'
  ) then
    raise exception 'WattWatch is currently in use by another active session. Please wait for that user to unpair before requesting a new code.';
  end if;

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
  v_requested_at timestamptz;
  v_failed_attempts integer;
  v_raw_energy double precision;
  v_updated_at timestamptz;
  v_age_ms bigint;
  v_existing_accumulated double precision;
begin
  if not public.is_verified_user() then
    raise exception 'Sign in with an email and password account before pairing.';
  end if;

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now() + interval '1 minute'
  ) then
    raise exception 'This device is currently paired and in use by another account. Please unpair it from the original account before connecting.';
  end if;

  select pairing_code, pairing_requested_at, pairing_failed_attempts, energy, updated_at
  into v_actual_code, v_requested_at, v_failed_attempts, v_raw_energy, v_updated_at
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

  if v_requested_at is not null and v_requested_at < now() - interval '5 minutes' then
    raise exception 'That pairing code is invalid or expired.';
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

  select accumulated_kwh into v_existing_accumulated
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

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

  insert into public.user_settings (user_id, setting_key, setting_value, updated_at)
  values (auth.uid(), 'initial_energy', to_jsonb(coalesce(v_raw_energy, 0)), now())
  on conflict (user_id, setting_key) do update
  set setting_value = excluded.setting_value,
      updated_at = now();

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

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  if exists (
    select 1 from public.device_owners
    where device_id = p_device_id
      and user_id != auth.uid()
      and paired = true
      and active_until > now() + interval '1 minute'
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
  if auth.uid() is null then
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

  delete from public.user_settings
  where user_id = auth.uid() and setting_key = 'initial_energy';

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
    and active_until > now() + interval '1 minute'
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
    and active_until > now() + interval '1 minute'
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
begin
  v_key_hash := encode(digest(p_device_key, 'sha256'), 'hex');

  update public.device_owners
  set paired = false
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  update public.devices
  set voltage = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_voltage, 0))
        else voltage
      end,
      current = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_current, 0))
        else current
      end,
      power = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_power, 0))
        else power
      end,
      energy = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_energy, 0))
        else energy
      end,
      frequency = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_frequency, 60))
        else frequency
      end,
      pf = case
        when coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or coalesce(p_updated_at_ms, 0) = 0
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        then greatest(0, coalesce(p_pf, 0))
        else pf
      end,
      pairing_code = coalesce(p_pairing_code, pairing_code),
      pairing_requested = case
        when pairing_requested and pairing_requested_at < now() - interval '5 minutes' then false
        else pairing_requested
      end,
      updated_at_ms = case
        when coalesce(p_updated_at_ms, 0) > 0 and (
          coalesce(p_timestamp_source, 'ntp') <> 'ntp'
          or updated_at_ms = 0
          or timestamp_source <> 'ntp'
          or p_updated_at_ms >= updated_at_ms
        )
        then p_updated_at_ms
        else updated_at_ms
      end,
      timestamp_source = coalesce(p_timestamp_source, timestamp_source, 'ntp'),
      updated_at = now()
  where device_id = p_device_id
    and device_key_hash = v_key_hash
  returning voltage, current, power, energy, frequency, pf, pairing_requested, pairing_code
  into v_voltage, v_current, v_power, v_energy, v_frequency, v_pf, v_pairing_requested, v_active_code;

  if not found then
    raise exception 'Unauthorized device key for %', p_device_id;
  end if;

  select exists (
    select 1 from public.device_owners o
    where o.device_id = p_device_id
      and o.paired = true
      and o.active_until > now() + interval '1 minute'
  ) into v_has_paired_user;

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

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_sessions'
  ) then
    alter publication supabase_realtime add table public.user_sessions;
  end if;
end $$;

grant select on public.device_telemetry_samples to authenticated;
