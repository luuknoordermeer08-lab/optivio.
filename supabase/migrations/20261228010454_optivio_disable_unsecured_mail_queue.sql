select cron.unschedule('optivio-auto-gmail');
create or replace function optivio_control_private.queue_scheduled_mail()
returns integer language sql security definer set search_path='' as $$select 0$$;
delete from optivio_control_private.mail_jobs;
