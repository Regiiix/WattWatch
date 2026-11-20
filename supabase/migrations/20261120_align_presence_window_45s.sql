-- Widen backend device presence tolerance from 30s to 45s to absorb routine ESP32 TLS reconnects / mobile jitter
create or replace function public.check_device_lease(p_device_id text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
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

  perform public._finalize_expired_manual_locks(p_device_id);

  perform public._finalize_manual_lock_with_reason(o.user_id, o.manual_lock_session_id, coalesce(o.active_until, now()), 'lease_expired', false)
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
      manual_lock_duration_sec = null,
      manual_lock_expires_at = null,
      manual_lock_idle_since = null
  where device_id = p_device_id
    and paired = true
    and active_until <= now();

  select updated_at into v_dev
  from public.devices
  where device_id = p_device_id;

  if v_dev.updated_at is not null then
    v_age_ms := round(extract(epoch from (now() - v_dev.updated_at)) * 1000)::bigint;
    v_is_online := (abs(v_age_ms) <= 45000);
  end if;

  select
    user_id, paired, active_until, initial_energy, accumulated_kwh,
    manual_lock_appliance_id, manual_lock_appliance_name, manual_lock_category,
    manual_lock_baseline_w, manual_lock_tariff_rate, manual_lock_started_at, manual_lock_session_id,
    manual_lock_duration_sec, manual_lock_expires_at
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
          'sessionId', v_lease.manual_lock_session_id,
          'durationSec', v_lease.manual_lock_duration_sec,
          'expiresAt', v_lease.manual_lock_expires_at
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
$function$;

create or replace function public.get_device_pairing_status(p_device_id text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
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
    v_is_online := (abs(v_age_ms) <= 45000);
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
$function$;
