-- Enable full row replica identity so Realtime DELETE/UPDATE payloads always include user_id, appliance_id, session_id, and device_id
alter table public.user_devices replica identity full;
alter table public.user_settings replica identity full;
alter table public.device_owners replica identity full;
alter table public.user_sessions replica identity full;

-- Add public.user_settings to the supabase_realtime publication if not already published
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_settings'
  ) then
    alter publication supabase_realtime add table public.user_settings;
  end if;
end
$$;
