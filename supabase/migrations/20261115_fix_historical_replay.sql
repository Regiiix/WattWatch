-- Tighten historical replay guard in ingest_device_telemetry when older buffered packets arrive after live sync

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
    if v_hist_ts <= now() - interval '15 seconds'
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
