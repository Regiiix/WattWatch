-- ============================================================================
-- WattWatch Timed Manual Lock Mode & Closed-App Completion Notifications
-- 1. Enables pg_net & pg_cron and adds private webhook/VAPID config store
-- 2. Adds manual_lock_duration_sec / manual_lock_expires_at on device_owners
--    and target_duration_sec / completion_reason / completion_notified_at on user_sessions
-- 3. Adds strict user-scoped public.push_subscriptions + async Edge Function push dispatch
-- 4. Adds configure_manual_tracking_lock() + exact timer proration in ingest_device_telemetry()
-- 5. Schedules 1-minute pg_cron sweep so offline devices still finalize & notify
-- ============================================================================

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.device_owners add column if not exists manual_lock_duration_sec integer;
alter table public.device_owners add column if not exists manual_lock_expires_at timestamptz;

alter table public.user_sessions add column if not exists target_duration_sec integer;
alter table public.user_sessions add column if not exists completion_reason text;
alter table public.user_sessions add column if not exists completion_notified_at timestamptz;

-- Private internal config schema (never exposed via PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.webhook_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
revoke all on table private.webhook_config from public, anon, authenticated;

insert into private.webhook_config (key, value)
values
  ('push_webhook_secret', encode(extensions.gen_random_bytes(32), 'hex')),
  ('push_function_url', 'https://owpthganawwyywasxddv.supabase.co/functions/v1/send-lock-notification')
on conflict (key) do nothing;

create or replace function public._service_verify_webhook_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = public, private, extensions
as $$
  select exists (
    select 1
    from private.webhook_config
    where key = 'push_webhook_secret'
      and value = p_secret
  );
$$;

revoke all on function public._service_verify_webhook_secret(text) from public, anon, authenticated;
grant execute on function public._service_verify_webhook_secret(text) to service_role;

create or replace function public._service_get_or_init_vapid_keys(
  p_public_key text default null,
  p_private_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, extensions
as $$
declare
  v_pub text;
  v_priv text;
begin
  select value into v_pub from private.webhook_config where key = 'vapid_public_key';
  select value into v_priv from private.webhook_config where key = 'vapid_private_key';

  if (v_pub is null or v_priv is null)
     and nullif(trim(p_public_key), '') is not null
     and nullif(trim(p_private_key), '') is not null then
    insert into private.webhook_config (key, value)
    values ('vapid_public_key', trim(p_public_key))
    on conflict (key) do nothing;

    insert into private.webhook_config (key, value)
    values ('vapid_private_key', trim(p_private_key))
    on conflict (key) do nothing;

    select value into v_pub from private.webhook_config where key = 'vapid_public_key';
    select value into v_priv from private.webhook_config where key = 'vapid_private_key';
  end if;

  return jsonb_build_object(
    'publicKey', v_pub,
    'privateKey', v_priv
  );
end;
$$;

revoke all on function public._service_get_or_init_vapid_keys(text, text) from public, anon, authenticated;
grant execute on function public._service_get_or_init_vapid_keys(text, text) to service_role;

create index if not exists idx_device_owners_manual_lock_expires_at
  on public.device_owners (manual_lock_expires_at)
  where paired = true
    and manual_lock_appliance_id is not null
    and manual_lock_expires_at is not null;

create index if not exists idx_user_sessions_user_status_ended
  on public.user_sessions (user_id, status, ended_at desc);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_select_own'
  ) then
    create policy "push_subscriptions_select_own"
      on public.push_subscriptions
      for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_insert_own'
  ) then
    create policy "push_subscriptions_insert_own"
      on public.push_subscriptions
      for insert
      to authenticated
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_update_own'
  ) then
    create policy "push_subscriptions_update_own"
      on public.push_subscriptions
      for update
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_delete_own'
  ) then
    create policy "push_subscriptions_delete_own"
      on public.push_subscriptions
      for delete
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end $$;

create or replace function public._dispatch_manual_lock_completion_push(
  p_user_id uuid,
  p_session_id text
)
returns void
language plpgsql
security definer
set search_path = public, private, net, extensions
as $$
declare
  v_sess record;
  v_url text;
  v_secret text;
  v_has_sub boolean := false;
begin
  if p_user_id is null or p_session_id is null then
    return;
  end if;

  update public.user_sessions
  set completion_notified_at = coalesce(completion_notified_at, now()),
      updated_at = now()
  where user_id = p_user_id
    and session_id = p_session_id
    and status = 'completed'
    and completion_notified_at is null
  returning session_id, appliance_name, usage_kwh, cost, avg_w, peak_w,
            target_duration_sec, completion_reason, started_at, ended_at
  into v_sess;

  if not found then
    return;
  end if;

  if coalesce(v_sess.completion_reason, '') not in ('timer_completed', 'unplugged') then
    return;
  end if;

  select exists (
    select 1 from public.push_subscriptions ps where ps.user_id = p_user_id
  ) into v_has_sub;

  if not coalesce(v_has_sub, false) then
    return;
  end if;

  select value into v_url from private.webhook_config where key = 'push_function_url';
  select value into v_secret from private.webhook_config where key = 'push_webhook_secret';

  if v_url is null or v_secret is null then
    return;
  end if;

  begin
    perform net.http_post(
      url := v_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-wattwatch-webhook-secret', v_secret
      ),
      body := jsonb_build_object(
        'userId', p_user_id,
        'sessionId', v_sess.session_id,
        'applianceName', coalesce(v_sess.appliance_name, 'Locked Appliance'),
        'usageKwh', coalesce(v_sess.usage_kwh, 0),
        'cost', coalesce(v_sess.cost, 0),
        'avgW', coalesce(v_sess.avg_w, 0),
        'peakW', coalesce(v_sess.peak_w, 0),
        'targetDurationSec', v_sess.target_duration_sec,
        'completionReason', v_sess.completion_reason,
        'startedAt', v_sess.started_at,
        'endedAt', v_sess.ended_at
      )
    );
  exception when others then
    null;
  end;
end;
$$;

revoke all on function public._dispatch_manual_lock_completion_push(uuid, text) from public, anon, authenticated;

create or replace function public._finalize_manual_lock_with_reason(
  p_user_id uuid,
  p_session_id text,
  p_end_at timestamptz default now(),
  p_completion_reason text default 'manual_unlock',
  p_preserve_short boolean default false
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
  v_reason text := coalesce(nullif(trim(p_completion_reason), ''), 'manual_unlock');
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

  v_final_end := coalesce(p_end_at, v_sess.last_seen_at, now());
  if v_sess.started_at is not null and v_final_end < v_sess.started_at then
    v_final_end := v_sess.started_at;
  end if;

  v_dur_sec := greatest(0, extract(epoch from (v_final_end - coalesce(v_sess.started_at, v_final_end))));

  if not coalesce(p_preserve_short, false)
     and v_dur_sec < 45.0
     and coalesce(v_sess.usage_kwh, 0) < 0.0005 then
    delete from public.user_sessions
    where user_id = p_user_id
      and session_id = p_session_id;
  else
    update public.user_sessions
    set status = 'completed',
        ended_at = v_final_end,
        completion_reason = v_reason,
        updated_at = now()
    where user_id = p_user_id
      and session_id = p_session_id
      and status in ('active', 'grace_hold');

    if v_reason in ('timer_completed', 'unplugged') then
      perform public._dispatch_manual_lock_completion_push(p_user_id, p_session_id);
    end if;
  end if;
end;
$$;

revoke all on function public._finalize_manual_lock_with_reason(uuid, text, timestamptz, text, boolean) from public, anon, authenticated;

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
begin
  perform public._finalize_manual_lock_with_reason(p_user_id, p_session_id, p_end_at, 'manual_unlock', false);
end;
$$;

revoke all on function public._finalize_manual_lock_session(uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public._finalize_expired_manual_locks(
  p_device_id text default null
)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row record;
  v_sess_id text;
  v_count integer := 0;
begin
  for v_row in
    select *
    from public.device_owners o
    where (p_device_id is null or o.device_id = p_device_id)
      and o.paired = true
      and o.active_until > now()
      and o.manual_lock_appliance_id is not null
      and o.manual_lock_expires_at is not null
      and o.manual_lock_expires_at <= now()
    for update skip locked
  loop
    v_sess_id := v_row.manual_lock_session_id;

    if v_sess_id is not null then
      perform public._finalize_manual_lock_with_reason(
        v_row.user_id,
        v_sess_id,
        v_row.manual_lock_expires_at,
        'timer_completed',
        true
      );
    else
      v_sess_id := 'mlock_' || round(extract(epoch from v_row.manual_lock_expires_at) * 1000)::bigint::text;
      insert into public.user_sessions (
        user_id, session_id, device_id, appliance_id, appliance_name, category,
        status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method,
        target_duration_sec, completion_reason,
        usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
      )
      values (
        v_row.user_id,
        v_sess_id,
        v_row.device_id,
        v_row.manual_lock_appliance_id,
        coalesce(v_row.manual_lock_appliance_name, 'Locked Appliance'),
        coalesce(v_row.manual_lock_category, 'Other'),
        'completed',
        0,
        0,
        100,
        coalesce(v_row.manual_lock_tariff_rate, 14.83),
        'manual_lock',
        v_row.manual_lock_duration_sec,
        'timer_completed',
        0,
        0,
        coalesce(v_row.manual_lock_started_at, v_row.manual_lock_expires_at),
        v_row.manual_lock_expires_at,
        v_row.manual_lock_expires_at,
        now()
      )
      on conflict (user_id, session_id) do nothing;

      perform public._dispatch_manual_lock_completion_push(v_row.user_id, v_sess_id);
    end if;

    update public.device_owners
    set manual_lock_appliance_id = null,
        manual_lock_appliance_name = null,
        manual_lock_started_at = null,
        manual_lock_session_id = null,
        manual_lock_duration_sec = null,
        manual_lock_expires_at = null,
        manual_lock_idle_since = null,
        manual_lock_sample_count = 0
    where device_id = v_row.device_id
      and user_id = v_row.user_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public._finalize_expired_manual_locks(text) from public, anon, authenticated;

create or replace function public.configure_manual_tracking_lock(
  p_device_id text,
  p_appliance_id text,
  p_appliance_name text default null,
  p_category text default 'Other',
  p_baseline_w double precision default 0,
  p_tariff_rate double precision default 14.83,
  p_duration_seconds integer default -1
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
    and v_dev.updated_at >= now() - interval '30 seconds'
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
$$;

revoke all on function public.configure_manual_tracking_lock(text, text, text, text, double precision, double precision, integer) from public, anon;
grant execute on function public.configure_manual_tracking_lock(text, text, text, text, double precision, double precision, integer) to authenticated;

create or replace function public.set_manual_tracking_lock(
  p_device_id text,
  p_appliance_id text,
  p_appliance_name text default null,
  p_category text default 'Other',
  p_baseline_w double precision default 0,
  p_tariff_rate double precision default 14.83
)
returns jsonb
language sql
security definer
set search_path = public, extensions
as $$
  select public.configure_manual_tracking_lock(
    p_device_id,
    p_appliance_id,
    p_appliance_name,
    p_category,
    p_baseline_w,
    p_tariff_rate,
    -1
  );
$$;

revoke all on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) from public, anon;
grant execute on function public.set_manual_tracking_lock(text, text, text, text, double precision, double precision) to authenticated;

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
  v_effective_until timestamptz;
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
  set active_until = greatest(
        v_active_until,
        coalesce(active_until, v_active_until),
        coalesce(manual_lock_expires_at + interval '2 hours', v_active_until)
      ),
      paired = true
  where device_id = p_device_id
    and user_id = auth.uid()
    and paired = true
    and active_until > now()
  returning active_until into v_effective_until;

  if not found then
    return jsonb_build_object('renewed', false, 'deviceId', p_device_id);
  end if;

  return jsonb_build_object(
    'renewed', true,
    'deviceId', p_device_id,
    'activeUntil', v_effective_until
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
    v_is_online := (abs(v_age_ms) <= 30000);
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
$$;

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
  v_prev_sample_ts timestamptz;
  v_cutoff_ts timestamptz;
  v_dt_sec double precision := 0;
  v_frac double precision := 1.0;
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
  v_timer_expired boolean := false;
begin
  v_key_hash := encode(digest(p_device_key, 'sha256'), 'hex');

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

  select *
  into v_owner
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until > now()
  order by o.paired_at desc
  limit 1;

  v_has_paired_user := (v_owner.user_id is not null);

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

    if v_has_paired_user and v_owner.manual_lock_appliance_id is not null then
      v_raw_ts := now();
      if coalesce(p_timestamp_source, 'ntp') = 'ntp'
         and coalesce(p_updated_at_ms, 0) > 1000000000000 then
        v_hist_ts := to_timestamp(p_updated_at_ms / 1000.0);
        if v_hist_ts < now() - interval '15 seconds' and v_hist_ts >= now() - interval '7 days' then
          v_raw_ts := v_hist_ts;
        end if;
      end if;

      v_prev_sample_ts := coalesce(v_owner.manual_lock_last_sample_at, v_raw_ts);
      v_eff_ts := greatest(v_prev_sample_ts, v_raw_ts);
      v_dt_sec := greatest(0, extract(epoch from (v_eff_ts - v_prev_sample_ts)));
      v_net_w := greatest(0, coalesce(v_power, 0) - coalesce(v_owner.manual_lock_baseline_w, 0));
      v_prev_net_w := greatest(0, coalesce(v_owner.manual_lock_last_power_w, v_net_w));
      v_rate := case when coalesce(v_owner.manual_lock_tariff_rate, 0) > 0 then v_owner.manual_lock_tariff_rate else 14.83 end;
      v_sess_id := v_owner.manual_lock_session_id;
      v_next_idle_since := v_owner.manual_lock_idle_since;
      v_next_count := coalesce(v_owner.manual_lock_sample_count, 0);

      v_timer_expired := v_owner.manual_lock_expires_at is not null
        and v_eff_ts >= v_owner.manual_lock_expires_at;
      v_cutoff_ts := case
        when v_timer_expired then v_owner.manual_lock_expires_at
        else v_eff_ts
      end;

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

      if v_timer_expired then
        if v_prev_sample_ts >= v_owner.manual_lock_expires_at then
          v_delta_kwh := 0;
        elsif v_dt_sec > 0 then
          v_frac := greatest(0.0, least(1.0, extract(epoch from (v_owner.manual_lock_expires_at - v_prev_sample_ts)) / v_dt_sec));
          v_delta_kwh := v_delta_kwh * v_frac;
        end if;
      end if;

      if coalesce(v_voltage, 0) < 10 or v_preserve_energy then
        v_next_idle_since := null;
        if v_sess_id is not null and not v_timer_expired then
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
          v_next_idle_since := v_cutoff_ts;
        end if;

        if v_sess_id is null then
          v_sess_id := 'mlock_' || round(extract(epoch from v_cutoff_ts) * 1000)::bigint::text;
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
            target_duration_sec, usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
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
            v_owner.manual_lock_duration_sec,
            v_next_usage,
            v_next_cost,
            case
              when v_net_w < 2.0 and v_owner.manual_lock_last_sample_at is not null then least(v_cutoff_ts, v_owner.manual_lock_last_sample_at)
              else v_cutoff_ts
            end,
            v_cutoff_ts,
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
            if v_net_w >= 2.0 and not (v_timer_expired and v_delta_kwh = 0) then
              v_next_count := greatest(1, v_next_count) + 1;
              v_next_avg_w := round(((coalesce(v_sess.avg_w, v_net_w) * greatest(1, v_next_count - 1) + v_net_w) / v_next_count)::numeric, 1)::double precision;
            else
              v_next_avg_w := coalesce(v_sess.avg_w, 0);
            end if;
            v_next_peak_w := round(greatest(coalesce(v_sess.peak_w, 0), case when v_delta_kwh > 0 or not v_timer_expired then v_net_w else 0 end)::numeric, 1)::double precision;

            update public.user_sessions
            set status = case when v_net_w >= 2.0 then 'active' else 'grace_hold' end,
                usage_kwh = v_next_usage,
                cost = v_next_cost,
                avg_w = v_next_avg_w,
                peak_w = v_next_peak_w,
                confidence = 100,
                tariff_rate = v_rate,
                disaggregation_method = 'manual_lock',
                target_duration_sec = v_owner.manual_lock_duration_sec,
                last_seen_at = greatest(coalesce(last_seen_at, v_cutoff_ts), v_cutoff_ts),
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

          if v_idle_sec >= 120.0 and v_owner.manual_lock_expires_at is null and not v_timer_expired then
            perform public._finalize_manual_lock_with_reason(v_owner.user_id, v_sess_id, v_eff_ts, 'unplugged', false);
            update public.device_owners
            set manual_lock_appliance_id = null,
                manual_lock_appliance_name = null,
                manual_lock_started_at = null,
                manual_lock_session_id = null,
                manual_lock_duration_sec = null,
                manual_lock_expires_at = null,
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
          elsif v_idle_sec >= 10.0 and not v_timer_expired then
            update public.user_sessions
            set status = 'grace_hold',
                updated_at = now()
            where user_id = v_owner.user_id
              and session_id = v_sess_id
              and status = 'active';
          end if;
        end if;
      end if;

      if v_timer_expired and not v_auto_unlocked then
        if v_sess_id is not null then
          perform public._finalize_manual_lock_with_reason(
            v_owner.user_id,
            v_sess_id,
            v_owner.manual_lock_expires_at,
            'timer_completed',
            true
          );
        else
          v_sess_id := 'mlock_' || round(extract(epoch from v_owner.manual_lock_expires_at) * 1000)::bigint::text;
          insert into public.user_sessions (
            user_id, session_id, device_id, appliance_id, appliance_name, category,
            status, avg_w, peak_w, confidence, tariff_rate, disaggregation_method,
            target_duration_sec, completion_reason,
            usage_kwh, cost, started_at, last_seen_at, ended_at, updated_at
          )
          values (
            v_owner.user_id,
            v_sess_id,
            p_device_id,
            v_owner.manual_lock_appliance_id,
            coalesce(v_owner.manual_lock_appliance_name, 'Locked Appliance'),
            coalesce(v_owner.manual_lock_category, 'Other'),
            'completed',
            0,
            0,
            100,
            v_rate,
            'manual_lock',
            v_owner.manual_lock_duration_sec,
            'timer_completed',
            0,
            0,
            coalesce(v_owner.manual_lock_started_at, v_owner.manual_lock_expires_at),
            v_owner.manual_lock_expires_at,
            v_owner.manual_lock_expires_at,
            now()
          )
          on conflict (user_id, session_id) do nothing;

          perform public._dispatch_manual_lock_completion_push(v_owner.user_id, v_sess_id);
        end if;

        update public.device_owners
        set manual_lock_appliance_id = null,
            manual_lock_appliance_name = null,
            manual_lock_started_at = null,
            manual_lock_session_id = null,
            manual_lock_duration_sec = null,
            manual_lock_expires_at = null,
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

create or replace function public.trg_device_owners_manual_lock_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if tg_op = 'UPDATE' and old.paired = true and new.paired = false then
    if old.manual_lock_session_id is not null then
      perform public._finalize_manual_lock_with_reason(old.user_id, old.manual_lock_session_id, now(), 'lease_expired', false);
    end if;
    new.manual_lock_appliance_id := null;
    new.manual_lock_appliance_name := null;
    new.manual_lock_started_at := null;
    new.manual_lock_session_id := null;
    new.manual_lock_duration_sec := null;
    new.manual_lock_expires_at := null;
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
    new.manual_lock_duration_sec := null;
    new.manual_lock_expires_at := null;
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
  if not exists (select 1 from cron.job where jobname = 'wattwatch-finalize-expired-locks') then
    perform cron.schedule(
      'wattwatch-finalize-expired-locks',
      '* * * * *',
      'select public._finalize_expired_manual_locks(null);'
    );
  end if;
end $$;
