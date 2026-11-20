-- Align remaining 30s presence cutoffs in RPCs with the 45s window, harden is_verified_user() search_path,
-- and optimize RLS policies to wrap auth.uid() / is_verified_user() in subselects (auth_rls_initplan).

create or replace function public.is_verified_user()
 returns boolean
 language sql
 stable
 set search_path to 'public', 'extensions'
as $function$
  select auth.uid() is not null
    and coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false;
$function$;

create or replace function public.claim_device_lease(p_device_id text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare
  v_raw_energy double precision;
  v_updated_at timestamptz;
  v_age_ms bigint;
  v_existing_accumulated double precision;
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

  if v_age_ms is null or abs(v_age_ms) > 45000 then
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
$function$;

create or replace function public.pair_device(p_device_id text, p_pairing_code integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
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

  if v_age_ms is null or abs(v_age_ms) > 45000 then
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
          when coalesce(pairing_failed_attempts, 0) + 1 >= 5 then public.generate_secure_pairing_code()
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
$function$;

create or replace function public.configure_manual_tracking_lock(
  p_device_id text,
  p_appliance_id text,
  p_appliance_name text default null::text,
  p_category text default 'Other'::text,
  p_baseline_w double precision default 0,
  p_tariff_rate double precision default 14.83,
  p_duration_seconds integer default '-1'::integer
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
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
  v_next_dur_sec integer := null;
  v_next_expires_at timestamptz := null;
  v_next_active_until timestamptz;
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
    and v_dev.updated_at >= now() - interval '45 seconds'
    and coalesce(v_dev.voltage, 0) >= 10;
  v_curr_net_w := greatest(0, coalesce(v_dev.power, 0) - v_safe_baseline);

  if v_owner.manual_lock_session_id is not null
     and (p_appliance_id is null or length(trim(p_appliance_id)) = 0 or v_owner.manual_lock_appliance_id is distinct from p_appliance_id) then
    perform public._finalize_manual_lock_with_reason(v_uid, v_owner.manual_lock_session_id, now(), 'manual_unlock', false);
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
        manual_lock_duration_sec = null,
        manual_lock_expires_at = null,
        manual_lock_last_energy_kwh = null,
        manual_lock_last_power_w = null,
        manual_lock_last_sample_at = null,
        manual_lock_idle_since = null,
        manual_lock_sample_count = 0
    where device_id = p_device_id
      and user_id = v_uid;

    return jsonb_build_object('ok', true, 'manualLock', null);
  end if;

  if p_duration_seconds is not null and p_duration_seconds > 0 then
    v_next_dur_sec := greatest(60, least(259200, p_duration_seconds));
    v_next_expires_at := v_started_at + make_interval(secs => v_next_dur_sec);
  elsif p_duration_seconds is null or p_duration_seconds = 0 then
    v_next_dur_sec := null;
    v_next_expires_at := null;
  else
    if v_owner.manual_lock_appliance_id = p_appliance_id then
      v_next_dur_sec := v_owner.manual_lock_duration_sec;
      v_next_expires_at := v_owner.manual_lock_expires_at;
    else
      v_next_dur_sec := null;
      v_next_expires_at := null;
    end if;
  end if;

  v_next_active_until := greatest(
    coalesce(v_owner.active_until, v_started_at + interval '24 hours'),
    v_started_at + interval '24 hours',
    coalesce(v_next_expires_at + interval '2 hours', v_started_at + interval '24 hours')
  );

  if v_owner.manual_lock_appliance_id = p_appliance_id then
    update public.device_owners
    set manual_lock_appliance_name = coalesce(nullif(trim(p_appliance_name), ''), v_owner.manual_lock_appliance_name),
        manual_lock_category = coalesce(nullif(trim(p_category), ''), v_owner.manual_lock_category, 'Other'),
        manual_lock_baseline_w = v_safe_baseline,
        manual_lock_tariff_rate = v_safe_rate,
        manual_lock_duration_sec = v_next_dur_sec,
        manual_lock_expires_at = v_next_expires_at,
        active_until = v_next_active_until
    where device_id = p_device_id
      and user_id = v_uid;

    if v_owner.manual_lock_session_id is not null then
      update public.user_sessions
      set appliance_name = coalesce(nullif(trim(p_appliance_name), ''), appliance_name),
          category = coalesce(nullif(trim(p_category), ''), category),
          tariff_rate = v_safe_rate,
          target_duration_sec = v_next_dur_sec,
          updated_at = now()
      where user_id = v_uid
        and session_id = v_owner.manual_lock_session_id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'activeUntil', v_next_active_until,
      'manualLock', jsonb_build_object(
        'applianceId', p_appliance_id,
        'applianceName', coalesce(nullif(trim(p_appliance_name), ''), v_owner.manual_lock_appliance_name),
        'category', coalesce(nullif(trim(p_category), ''), v_owner.manual_lock_category, 'Other'),
        'baselineWatts', v_safe_baseline,
        'tariffRate', v_safe_rate,
        'startedAt', v_owner.manual_lock_started_at,
        'sessionId', v_owner.manual_lock_session_id,
        'durationSec', v_next_dur_sec,
        'expiresAt', v_next_expires_at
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
        target_duration_sec = v_next_dur_sec,
        last_seen_at = case when v_dev_live and v_curr_net_w >= 2.0 then v_started_at else last_seen_at end,
        updated_at = now()
    where user_id = v_uid
      and session_id = v_new_session_id;
  elsif v_dev_live and v_curr_net_w >= 2.0 then
    v_new_session_id := 'mlock_' || round(extract(epoch from v_started_at) * 1000)::bigint::text;
    insert into public.user_sessions (
      user_id, session_id, device_id, appliance_id, appliance_name, category,
      status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method,
      target_duration_sec, usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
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
      v_next_dur_sec,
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
      manual_lock_duration_sec = v_next_dur_sec,
      manual_lock_expires_at = v_next_expires_at,
      active_until = v_next_active_until,
      manual_lock_last_energy_kwh = greatest(0, coalesce(v_dev.energy, 0)),
      manual_lock_last_power_w = case when v_dev_live then v_curr_net_w else 0 end,
      manual_lock_last_sample_at = coalesce(v_dev.updated_at, v_started_at),
      manual_lock_idle_since = null,
      manual_lock_sample_count = case when v_new_session_id is not null then 1 else 0 end
  where device_id = p_device_id
    and user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'activeUntil', v_next_active_until,
    'manualLock', jsonb_build_object(
      'applianceId', p_appliance_id,
      'applianceName', coalesce(nullif(trim(p_appliance_name), ''), 'Locked Appliance'),
      'category', coalesce(nullif(trim(p_category), ''), 'Other'),
      'baselineWatts', v_safe_baseline,
      'tariffRate', v_safe_rate,
      'startedAt', v_started_at,
      'sessionId', v_new_session_id,
      'durationSec', v_next_dur_sec,
      'expiresAt', v_next_expires_at
    )
  );
end;
$function$;

-- Optimize RLS policies (auth_rls_initplan) without changing semantics
alter policy "Paired users can read live device telemetry"
  on public.devices
  using (
    (select public.is_verified_user())
    and exists (
      select 1
      from public.device_owners o
      where o.device_id = devices.device_id
        and o.user_id = (select auth.uid())
        and o.paired = true
        and o.active_until > now()
    )
  );

alter policy "Paired users can read telemetry samples"
  on public.device_telemetry_samples
  using (
    (select public.is_verified_user())
    and exists (
      select 1
      from public.device_owners o
      where o.device_id = device_telemetry_samples.device_id
        and o.user_id = (select auth.uid())
        and o.paired = true
        and o.active_until > now()
    )
  );

alter policy "Users manage own device leases"
  on public.device_owners
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));

alter policy "Users manage own appliances"
  on public.user_devices
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));

alter policy "Users manage own calibrations"
  on public.user_calibrations
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));

alter policy "Users manage own history"
  on public.user_history
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));

alter policy "Users manage own sessions"
  on public.user_sessions
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));

alter policy "Users manage own settings"
  on public.user_settings
  using ((select public.is_verified_user()) and user_id = (select auth.uid()))
  with check ((select public.is_verified_user()) and user_id = (select auth.uid()));
