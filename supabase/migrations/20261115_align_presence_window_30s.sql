-- ============================================================================
-- Align Hardware Presence & Pairing Window to 30 Seconds (2026-11-15)
-- Matches frontend OFFLINE_TIMEOUT_MS (30000ms) across claim/pair/check/lock RPCs
-- so transient Wi-Fi/TLS jitter never triggers false Offline / Needs Pairing loops.
-- ============================================================================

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

  if v_age_ms is null or abs(v_age_ms) > 30000 then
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

  if v_age_ms is null or abs(v_age_ms) > 30000 then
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

  perform public._finalize_manual_lock_session(o.user_id, o.manual_lock_session_id, coalesce(o.active_until, now()))
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until <= now()
    and o.manual_lock_session_id is not null;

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
    v_is_online := (abs(v_age_ms) <= 30000);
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
    v_is_online := (abs(v_age_ms) <= 30000);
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

notify pgrst, 'reload schema';
