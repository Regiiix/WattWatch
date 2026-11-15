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

revoke all on function public.renew_device_lease(text) from public, anon;
grant execute on function public.renew_device_lease(text) to authenticated;

notify pgrst, 'reload schema';
