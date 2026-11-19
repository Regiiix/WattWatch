-- ============================================================================
-- WattWatch Real-Time Sanitized Device Presence & Cross-User Sync (2026-11-18)
-- Enables sub-second Supabase Realtime push for:
--   1. Device online / offline transitions (even before pairing)
--   2. "In Use by Another Account" lock notifications
--   3. "Available to Pair" release notifications on unpair / sign-out / expiry
-- Exposes ZERO private telemetry (no power, current, energy, pf, pairing_code,
-- or raw user UUIDs) while maintaining strict tenant privacy.
-- ============================================================================

create table if not exists public.device_presence (
  device_id text primary key references public.devices(device_id) on delete cascade,
  is_paired boolean not null default false,
  owner_token text,
  voltage_v double precision not null default 0,
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.device_presence set (fillfactor = 70);
alter table public.device_presence enable row level security;

drop policy if exists "Verified users read sanitized device presence" on public.device_presence;
create policy "Verified users read sanitized device presence"
  on public.device_presence
  for select
  to authenticated
  using ((select public.is_verified_user()));

grant select on public.device_presence to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'device_presence'
  ) then
    alter publication supabase_realtime add table public.device_presence;
  end if;
end $$;

create or replace function public.sync_device_presence(p_device_id text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_dev record;
  v_owner_uid uuid;
  v_owner_token text := null;
  v_is_paired boolean := false;
  v_voltage double precision := 0;
  v_last_seen timestamptz := now();
begin
  if p_device_id is null or length(trim(p_device_id)) = 0 then
    return;
  end if;

  select updated_at, voltage
  into v_dev
  from public.devices
  where device_id = p_device_id;

  if not found then
    return;
  end if;

  v_voltage := greatest(0, coalesce(v_dev.voltage, 0));
  v_last_seen := coalesce(v_dev.updated_at, now());

  select o.user_id
  into v_owner_uid
  from public.device_owners o
  where o.device_id = p_device_id
    and o.paired = true
    and o.active_until > now()
  order by o.paired_at desc
  limit 1;

  if v_owner_uid is not null then
    v_is_paired := true;
    v_owner_token := encode(digest(v_owner_uid::text || ':' || p_device_id, 'sha256'), 'hex');
  end if;

  insert into public.device_presence (
    device_id, is_paired, owner_token, voltage_v, last_seen_at, updated_at
  )
  values (
    p_device_id, v_is_paired, v_owner_token, v_voltage, v_last_seen, now()
  )
  on conflict (device_id) do update
  set is_paired = excluded.is_paired,
      owner_token = excluded.owner_token,
      voltage_v = excluded.voltage_v,
      last_seen_at = excluded.last_seen_at,
      updated_at = now()
  where public.device_presence.is_paired is distinct from excluded.is_paired
     or public.device_presence.owner_token is distinct from excluded.owner_token
     or public.device_presence.voltage_v is distinct from excluded.voltage_v
     or public.device_presence.last_seen_at is distinct from excluded.last_seen_at;
end;
$$;

revoke execute on function public.sync_device_presence(text) from public, anon, authenticated;

create or replace function public._trg_devices_sync_presence()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.sync_device_presence(NEW.device_id);
  return NEW;
end;
$$;

revoke execute on function public._trg_devices_sync_presence() from public, anon, authenticated;

drop trigger if exists trg_devices_sync_presence on public.devices;
create trigger trg_devices_sync_presence
  after insert or update of updated_at, voltage
  on public.devices
  for each row
  execute function public._trg_devices_sync_presence();

create or replace function public._trg_device_owners_sync_presence()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.sync_device_presence(coalesce(NEW.device_id, OLD.device_id));
  return coalesce(NEW, OLD);
end;
$$;

revoke execute on function public._trg_device_owners_sync_presence() from public, anon, authenticated;

drop trigger if exists trg_device_owners_sync_presence on public.device_owners;
create trigger trg_device_owners_sync_presence
  after insert or update of paired, active_until, user_id or delete
  on public.device_owners
  for each row
  execute function public._trg_device_owners_sync_presence();

-- Backfill existing device rows immediately
do $$
declare
  v_row record;
begin
  for v_row in select device_id from public.devices loop
    perform public.sync_device_presence(v_row.device_id);
  end loop;
end $$;
