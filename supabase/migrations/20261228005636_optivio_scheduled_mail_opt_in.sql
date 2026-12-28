-- Only companies whose manager explicitly enabled automatic Gmail import can be queued.
create extension if not exists pg_net;
revoke all on schema net from public,anon,authenticated;
revoke all on all tables in schema net from public,anon,authenticated;
alter table public.optivio_automation_settings add column last_auto_success timestamptz,add column last_auto_result text;
create table optivio_control_private.mail_jobs (
 company_id uuid primary key references public.companies(id) on delete cascade,
 token_hash bytea not null, expires_at timestamptz not null
);
alter table optivio_control_private.mail_jobs enable row level security;
revoke all on optivio_control_private.mail_jobs from public,anon,authenticated;
create function optivio_control_private.consume_mail_job(p_company uuid,p_token text)
returns boolean language sql security definer set search_path='' as $$
 with consumed as (
 delete from optivio_control_private.mail_jobs j using public.optivio_automation_settings s
 where j.company_id=p_company and s.company_id=j.company_id and s.auto_mail
 and j.expires_at>now() and length(p_token)=72 and j.token_hash=sha256(convert_to(p_token,'UTF8'))
 returning j.company_id
 ) select exists(select 1 from consumed)
$$;
revoke all on function optivio_control_private.consume_mail_job(uuid,text) from public,anon,authenticated;
grant execute on function optivio_control_private.consume_mail_job(uuid,text) to service_role;
create function public.optivio_consume_mail_job(p_company uuid,p_token text)
returns boolean language sql security invoker set search_path='' as $$
 select optivio_control_private.consume_mail_job(p_company,p_token)
$$;
revoke all on function public.optivio_consume_mail_job(uuid,text) from public,anon,authenticated;
grant execute on function public.optivio_consume_mail_job(uuid,text) to service_role;
create function optivio_control_private.queue_scheduled_mail()
returns integer language plpgsql security definer set search_path='' as $$
declare c uuid; tok text; n integer:=0;
begin
 delete from optivio_control_private.mail_jobs where expires_at<=now();
 for c in
 select a.company_id from public.optivio_automation_settings a
 where a.auto_mail and (a.last_auto_import is null or a.last_auto_import<now()-interval '1 hour')
 and exists(select 1 from public.company_integrations i where i.company_id=a.company_id and i.provider='google' and i.refresh_token_encrypted is not null)
 and exists(select 1 from public.company_members m join auth.users u on u.id=m.user_id where m.company_id=a.company_id and m.role in ('owner','admin') and u.email_confirmed_at is not null)
 and not exists(select 1 from public.company_settings s where s.company_id=a.company_id and (s.feature_flags->'emails'='false'::jsonb or s.feature_flags->'documents'='false'::jsonb))
 order by a.last_auto_import nulls first limit 10 for update of a skip locked
 loop
   tok:=gen_random_uuid()::text||gen_random_uuid()::text;
   update public.optivio_automation_settings set last_auto_import=now(),last_auto_result='Wacht op geplande import' where company_id=c;
   insert into optivio_control_private.mail_jobs(company_id,token_hash,expires_at) values(c,sha256(convert_to(tok,'UTF8')),now()+interval '10 minutes')
   on conflict(company_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
   perform net.http_post(url:='https://vcgcowklqvfektlyzmia.supabase.co/functions/v1/optivio-auto-mail',
      body:=jsonb_build_object('company_id',c,'job_token',tok),headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=120000);
   n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function optivio_control_private.queue_scheduled_mail() from public,anon,authenticated;
select cron.schedule('optivio-auto-gmail','*/15 * * * *','select optivio_control_private.queue_scheduled_mail()');
