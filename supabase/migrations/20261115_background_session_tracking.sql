-- ============================================================================
-- WattWatch Background & Outage-Resilient Tracking Migration (2026-11-15)
-- 1. Persists Manual Target Lock state & energy cursor on public.device_owners
-- 2. Adds SECURITY DEFINER RPC set_manual_tracking_lock() + Realtime sync
-- 3. Runs 24/7 server-side Manual Lock accumulation + PZEM Δenergy outage catch-up
--    & live AC-verified Auto-Resume inside ingest_device_telemetry()
-- ============================================================================

-- 1. Persist Manual Tracking Lock & Outage Recovery Cursor on device_owners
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

-- 2. Enable Realtime on public.device_owners so auto-resume pushes live to open tabs
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'device_owners'
  ) then
    alter publication supabase_realtime add table public.device_owners;
  end if;
end $$;

-- 3. Internal helper to finalize/prune an active manual_lock session cleanly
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

revoke all on function public._finalize_manual_lock_session(uuid, text, timestamptz) from public, anon, authenticated;

-- 4. RPC to Set or Clear Manual Tracking Lock (persists across refreshes, app switches, closures)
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

  -- Finalize any previous locked session if clearing or switching to a different appliance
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

  -- Updating metadata only when re-confirming the exact same locked appliance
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

  -- Locking a newly selected appliance: adopt any currently open session for that appliance so runtime/kWh continues seamlessly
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

revoke all on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) to authenticated;

-- 5. Update unpair_device so unpairing finalizes any server lock session cleanly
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
  v_lock_session_id text;
  v_session_kwh double precision;
begin
  if not public.is_verified_user() then
    raise exception 'Authentication required to unpair device.';
  end if;

  select energy into v_raw_energy
  from public.devices
  where device_id = p_device_id;

  select initial_energy, accumulated_kwh, paired, manual_lock_session_id
  into v_initial_energy, v_prev_accumulated, v_was_paired, v_lock_session_id
  from public.device_owners
  where device_id = p_device_id and user_id = auth.uid();

  if not found then
    return jsonb_build_object('unpaired', false, 'deviceId', p_device_id);
  end if;

  if v_lock_session_id is not null then
    perform public._finalize_manual_lock_session(auth.uid(), v_lock_session_id, now());
  end if;

  if v_initial_energy is not null and v_raw_energy is not null then
    v_session_kwh := greatest(0, v_raw_energy - v_initial_energy);
    update public.device_owners
    set paired = false,
        accumulated_kwh = coalesce(v_prev_accumulated, 0) + coalesce(v_session_kwh, 0),
        active_until = now(),
        manual_lock_appliance_id = null,
        manual_lock_appliance_name = null,
        manual_lock_started_at = null,
        manual_lock_session_id = null,
        manual_lock_last_energy_kwh = null,
        manual_lock_last_power_w = null,
        manual_lock_last_sample_at = null,
        manual_lock_idle_since = null,
        manual_lock_sample_count = 0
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

-- 6. Expose cloud manualLock metadata inside check_device_lease()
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

-- 7. Upgrade ingest_device_telemetry for 24/7 background Manual Lock tracking & PZEM outage catch-up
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

  -- Finalize any open lock session before expiring stale leases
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

  v_preserve_energy :=
    coalesce(p_voltage, 0) < 10
    and coalesce(p_energy, 0) = 0
    and coalesce(v_prev.energy, 0) > 0;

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

  -- Fetch confirmed active leaseholder (includes Manual Lock tracking configuration)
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
      -- Use NTP historical timestamp ONLY if packet is an older buffered replay (>15s behind server clock)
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

      -- 1) Compute incremental kWh delta (smooth 1s trapezoidal online OR exact PZEM Δenergy across >30s Wi-Fi outages)
      if coalesce(v_voltage, 0) < 10 or v_preserve_energy then
        v_delta_kwh := 0;
      elsif v_dt_sec <= 30.0 then
        if v_net_w >= 2.0 or v_prev_net_w >= 2.0 then
          v_delta_kwh := (((v_prev_net_w + v_net_w) / 2.0) * (v_dt_sec / 3600.0)) / 1000.0;
        else
          v_delta_kwh := 0;
        end if;
      else
        -- Extended Wi-Fi/cloud gap while AC mains remained on: bridge via PZEM EEPROM cumulative energy minus baseline
        v_pzem_delta := greatest(0, coalesce(v_energy, 0) - coalesce(v_owner.manual_lock_last_energy_kwh, v_energy));
        v_base_kwh := (coalesce(v_owner.manual_lock_baseline_w, 0) * (least(v_dt_sec, 86400.0) / 3600.0)) / 1000.0;
        v_delta_kwh := greatest(0, v_pzem_delta - v_base_kwh);
      end if;

      -- 2) Update session & unplug auto-resume state
      if coalesce(v_voltage, 0) < 10 or v_preserve_energy then
        -- True blackout / unplugged smart plug: pause cleanly without charging phantom energy or clearing Manual Lock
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
        -- Online with live AC mains (>=10V) and idle (<2W): count unplug confirmation ONLY after a locked session ran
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
    'pairingCode', coalesce(v_active_code, 100000),
    'updatedAt', now()
  );
end;
$$;

revoke all on function public.ingest_device_telemetry(text, text, double precision, double precision, double precision, double precision, integer, double precision, double precision, bigint, text) from public;
grant execute on function public.ingest_device_telemetry(text, text, double precision, double precision, double precision, double precision, integer, double precision, double precision, bigint, text) to anon, authenticated;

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
