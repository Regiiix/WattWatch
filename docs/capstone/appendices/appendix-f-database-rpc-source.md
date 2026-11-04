# Appendix F – Database RPC and Serverless Ingestion Scripts

**Project Title:** WattWatch: An IoT-Based Electrical Energy Monitoring and Appliance-Level Consumption Awareness System  
**Institution:** Saint Joseph College | College of Computer Studies (BSIT)  
**Database System:** Supabase Cloud PostgreSQL 15  

---

## Listing F1. Device Telemetry Ingestion RPC (`public.ingest_device_telemetry`)

```sql
create or replace function public.ingest_device_telemetry(
  device_id text,
  device_key text,
  pair_pin integer,
  voltage double precision,
  current double precision,
  power double precision,
  energy double precision,
  frequency double precision default 60,
  power_factor double precision default 1
)
returns json
language plpgsql
security definer
as $$
declare
  stored_hash text;
  incoming_hash text;
  owner_record record;
  has_active_owner boolean := false;
begin
  -- 1. Fetch registered device key hash
  select device_key_hash into stored_hash
  from public.devices
  where public.devices.device_id = ingest_device_telemetry.device_id;

  if stored_hash is null then
    raise exception 'Device not registered' using errcode = 'P0002';
  end if;

  -- 2. Verify SHA-256 Digest
  incoming_hash := encode(digest(device_key, 'sha256'), 'hex');
  if incoming_hash != stored_hash then
    raise exception 'Unauthorized device credentials' using errcode = '42501';
  end if;

  -- 3. Update device telemetry record
  update public.devices
  set
    voltage = ingest_device_telemetry.voltage,
    current = ingest_device_telemetry.current,
    power = ingest_device_telemetry.power,
    energy = ingest_device_telemetry.energy,
    frequency = ingest_device_telemetry.frequency,
    pf = ingest_device_telemetry.power_factor,
    pairing_code = ingest_device_telemetry.pair_pin,
    updated_at_ms = (extract(epoch from now()) * 1000)::bigint,
    updated_at = now()
  where public.devices.device_id = ingest_device_telemetry.device_id;

  -- 4. Check for active ownership lease
  select * into owner_record
  from public.device_owners
  where public.device_owners.device_id = ingest_device_telemetry.device_id
    and active_until > now()
  limit 1;

  if found then
    has_active_owner := true;
  end if;

  return json_build_object(
    'success', true,
    'device_id', device_id,
    'has_owner', has_active_owner
  );
end;
$$;
```

---

## Listing F2. Device Pairing & 24-Hour Renewable Lease RPC (`public.pair_device`)

```sql
create or replace function public.pair_device(
  target_device_id text,
  input_code integer
)
returns json
language plpgsql
security definer
as $$
declare
  current_pin integer;
  current_energy double precision;
  calling_user_id uuid := auth.uid();
begin
  if calling_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Verify active pairing code on physical device
  select pairing_code, energy into current_pin, current_energy
  from public.devices
  where device_id = target_device_id;

  if current_pin is null or current_pin != input_code then
    return json_build_object('success', false, 'error', 'Invalid pairing PIN code');
  end if;

  -- Grant renewable 24-hour lease
  insert into public.device_owners (
    device_id,
    user_id,
    paired,
    pairing_code,
    initial_energy,
    accumulated_kwh,
    paired_at,
    active_until
  )
  values (
    target_device_id,
    calling_user_id,
    true,
    input_code,
    current_energy,
    0,
    now(),
    now() + interval '24 hours'
  )
  on conflict (device_id, user_id) do update
  set
    paired = true,
    active_until = now() + interval '24 hours',
    paired_at = now();

  return json_build_object(
    'success', true,
    'device_id', target_device_id,
    'lease_expires', now() + interval '24 hours'
  );
end;
$$;
```

---

## Listing F3. Row-Level Security (RLS) Policy Example (`user_devices`)

```sql
-- Restrict access so users can only view and manage their own calibrated appliances
alter table public.user_devices enable row level security;

create policy "Users can only access their own appliances"
  on public.user_devices
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```
