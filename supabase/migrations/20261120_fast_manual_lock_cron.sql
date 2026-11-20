-- Run expired Manual Lock finalization every 15 seconds so completion push notifications
-- never wait up to a full minute when ESP32 telemetry pauses around timer expiry.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'wattwatch-finalize-expired-locks';

  if v_job_id is not null then
    perform cron.alter_job(job_id := v_job_id, schedule := '15 seconds');
  else
    perform cron.schedule(
      'wattwatch-finalize-expired-locks',
      '15 seconds',
      'select public._finalize_expired_manual_locks(null);'
    );
  end if;
end $$;
