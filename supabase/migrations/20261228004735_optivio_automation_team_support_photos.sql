-- Additive Optivio automation: no external messages, charges or access grants on migration.
create table public.optivio_automation_settings (
 company_id uuid primary key references public.companies(id) on delete cascade,
 auto_mail boolean not null default false,
 labor_cost numeric(10,2) check(labor_cost between 0 and 10000),
 margin_pct numeric(5,2) check(margin_pct between 0 and 99),
 last_auto_import timestamptz,
 created_at timestamptz not null default now()
);
alter table public.optivio_automation_settings enable row level security;
revoke all on public.optivio_automation_settings from public,anon,authenticated;
grant select,insert,update on public.optivio_automation_settings to authenticated;
create policy automation_managers on public.optivio_automation_settings for all to authenticated
 using (exists(select 1 from public.company_members m where m.company_id=optivio_automation_settings.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')))
 with check (exists(select 1 from public.company_members m where m.company_id=optivio_automation_settings.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')));
-- Deal with automatic Gmail attempts from multiple devices: claim one attempt per hour.
create function public.optivio_claim_mail_import(p_company uuid)
returns boolean language sql security invoker set search_path='' as $$
 with updated as (update public.optivio_automation_settings set last_auto_import=now()
 where company_id=p_company and auto_mail and (last_auto_import is null or last_auto_import < now()-interval '1 hour') returning company_id)
 select exists(select 1 from updated)
$$;
revoke all on function public.optivio_claim_mail_import(uuid) from public,anon,authenticated;
grant execute on function public.optivio_claim_mail_import(uuid) to authenticated;
-- One prepared sales document per project and kind, regardless of tab or device.
create unique index optivio_auto_project_document on public.company_data(company_id,(data->>'optivio_project_id'),(data->>'type'))
 where data ? 'optivio_project_id' and data->>'type' in ('quote','invoice');
-- Worker access does not add a company_members role or expose financial records.
create table public.optivio_field_workers(
 company_id uuid not null references public.companies(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 display_name text not null check(length(display_name) between 1 and 120),
 email text not null check(length(email) between 3 and 254),
 enabled boolean not null default true,
 created_at timestamptz not null default now(),
 primary key(company_id,user_id)
);
alter table public.optivio_field_workers enable row level security;
revoke all on public.optivio_field_workers from public,anon,authenticated;
grant select on public.optivio_field_workers to authenticated;
grant update(enabled) on public.optivio_field_workers to authenticated;
create policy workers_read on public.optivio_field_workers for select to authenticated using (
 (user_id=(select auth.uid()) and enabled) or (select optivio_control_private.is_platform_admin()) or
 exists(select 1 from public.company_members m where m.company_id=optivio_field_workers.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy workers_platform_toggle on public.optivio_field_workers for update to authenticated
 using ((select optivio_control_private.is_platform_admin()))
 with check ((select optivio_control_private.is_platform_admin()));
create table public.optivio_field_jobs(
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
 project_id uuid not null references public.company_tasks(id) on delete cascade,
 worker_id uuid not null, title text not null default '', location text, planned_start timestamptz, planned_end timestamptz,
 workflow_status text not null default 'incoming', company_name text not null default '',
 created_at timestamptz not null default now(),
 foreign key(company_id,worker_id) references public.optivio_field_workers(company_id,user_id) on delete cascade,
 unique(company_id,project_id,worker_id)
);
create index optivio_field_jobs_worker on public.optivio_field_jobs(worker_id,planned_start);
alter table public.optivio_field_jobs enable row level security;
revoke all on public.optivio_field_jobs from public,anon,authenticated;
grant select,delete on public.optivio_field_jobs to authenticated;
grant insert(company_id,project_id,worker_id) on public.optivio_field_jobs to authenticated;
create policy field_jobs_read on public.optivio_field_jobs for select to authenticated using (
 exists(select 1 from public.company_members m where m.company_id=optivio_field_jobs.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
 or (worker_id=(select auth.uid()) and exists(select 1 from public.optivio_field_workers w where w.company_id=optivio_field_jobs.company_id and w.user_id=optivio_field_jobs.worker_id and w.enabled))
);
create policy field_jobs_insert on public.optivio_field_jobs for insert to authenticated with check (
 exists(select 1 from public.company_members m where m.company_id=optivio_field_jobs.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
 and exists(select 1 from public.company_tasks t where t.id=optivio_field_jobs.project_id and t.company_id=optivio_field_jobs.company_id)
 and exists(select 1 from public.optivio_field_workers w where w.company_id=optivio_field_jobs.company_id and w.user_id=optivio_field_jobs.worker_id and w.enabled)
);
create policy field_jobs_delete on public.optivio_field_jobs for delete to authenticated using (
 exists(select 1 from public.company_members m where m.company_id=optivio_field_jobs.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create function optivio_control_private.field_job_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select t.title,t.location,t.planned_start,t.planned_end,t.workflow_status,c.name
 into new.title,new.location,new.planned_start,new.planned_end,new.workflow_status,new.company_name
 from public.company_tasks t join public.companies c on c.id=t.company_id
 where t.id=new.project_id and t.company_id=new.company_id;
 if not found then raise exception 'Onbekend project' using errcode='42501';end if;
 return new;
end $$;
revoke all on function optivio_control_private.field_job_snapshot() from public,anon,authenticated;
create trigger field_job_snapshot before insert on public.optivio_field_jobs for each row execute function optivio_control_private.field_job_snapshot();
create function optivio_control_private.sync_field_job() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.optivio_field_jobs j set title=new.title,location=new.location,planned_start=new.planned_start,planned_end=new.planned_end,workflow_status=new.workflow_status
 where j.project_id=new.id and j.company_id=new.company_id;
 return new;
end $$;
revoke all on function optivio_control_private.sync_field_job() from public,anon,authenticated;
create trigger sync_field_job after update of title,location,planned_start,planned_end,workflow_status on public.company_tasks for each row execute function optivio_control_private.sync_field_job();
create policy worklog_field_own_read on public.optivio_worklog for select to authenticated using (
 created_by=(select auth.uid()) and exists(select 1 from public.optivio_field_workers w where w.company_id=optivio_worklog.company_id and w.user_id=(select auth.uid()) and w.enabled)
);
create policy worklog_field_add on public.optivio_worklog for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.optivio_field_workers w where w.company_id=optivio_worklog.company_id and w.user_id=(select auth.uid()) and w.enabled and w.display_name=optivio_worklog.employee)
 and exists(select 1 from public.optivio_field_jobs j where j.company_id=optivio_worklog.company_id and j.project_id=optivio_worklog.project_id and j.worker_id=(select auth.uid()) and j.workflow_status not in ('rejected','completed'))
);
-- Only the platform edge function (service role) can resolve/invite and create field-worker access.
create function optivio_control_private.field_invite(p_actor uuid,p_company uuid,p_email text,p_name text,p_user uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare matched auth.users%rowtype;
begin
 if not exists(select 1 from optivio_control_private.admins a join auth.users u on u.id=a.user_id where a.user_id=p_actor and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now())) then raise exception 'Geen platformtoegang' using errcode='42501';end if;
 if not exists(select 1 from public.companies c where c.id=p_company) or length(p_name) not between 1 and 120 or length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Controleer bedrijf, naam en e-mailadres'; end if;
 select * into matched from auth.users u where lower(u.email)=lower(p_email);
 if p_user is null then return jsonb_build_object('user_id',matched.id,'verified',matched.email_confirmed_at is not null);end if;
 if matched.id is distinct from p_user then raise exception 'Account komt niet overeen';end if;
 insert into public.optivio_field_workers(company_id,user_id,display_name,email) values(p_company,p_user,p_name,lower(p_email))
 on conflict(company_id,user_id) do update set display_name=excluded.display_name,email=excluded.email,enabled=true;
 return jsonb_build_object('linked',true);
end $$;
revoke all on function optivio_control_private.field_invite(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function optivio_control_private.field_invite(uuid,uuid,text,text,uuid) to service_role;
create function public.optivio_field_invite(p_actor uuid,p_company uuid,p_email text,p_name text,p_user uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 select optivio_control_private.field_invite(p_actor,p_company,p_email,p_name,p_user)
$$;
revoke all on function public.optivio_field_invite(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.optivio_field_invite(uuid,uuid,text,text,uuid) to service_role;

create table public.optivio_support(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id) on delete cascade,
 subject text not null check(length(subject) between 1 and 160), description text not null check(length(description) between 1 and 3000),
 state text not null default 'open' check(state in ('open','in_progress','resolved')),
 answer text not null default '' check(length(answer)<=3000), created_by uuid default auth.uid() references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.optivio_support enable row level security;
revoke all on public.optivio_support from public,anon,authenticated;
grant select,insert on public.optivio_support to authenticated; grant update(state,answer,updated_at) on public.optivio_support to authenticated;
create policy support_read on public.optivio_support for select to authenticated using (
 (select optivio_control_private.is_platform_admin()) or exists(select 1 from public.company_members m where m.company_id=optivio_support.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy support_create on public.optivio_support for insert to authenticated with check (
 created_by=(select auth.uid()) and state='open' and answer='' and exists(select 1 from public.company_members m where m.company_id=optivio_support.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy support_reply on public.optivio_support for update to authenticated using ((select optivio_control_private.is_platform_admin())) with check ((select optivio_control_private.is_platform_admin()));

-- Immutable on-site approval: snapshot the completed work order at recording time.
create table public.optivio_work_acceptances(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id) on delete cascade,
 worklog_id uuid not null references public.optivio_worklog(id) on delete restrict unique,
 signer_name text not null check(length(signer_name) between 1 and 120),
 statement text not null check(statement='Ik bevestig dat ik deze werkbon heb gezien en akkoord ben met de beschreven werkzaamheden.'),
 snapshot jsonb not null default '{}'::jsonb, recorded_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.optivio_work_acceptances enable row level security;
revoke all on public.optivio_work_acceptances from public,anon,authenticated;
grant select on public.optivio_work_acceptances to authenticated;
grant insert(company_id,worklog_id,signer_name,statement) on public.optivio_work_acceptances to authenticated;
create policy work_acceptance_read on public.optivio_work_acceptances for select to authenticated using (
 exists(select 1 from public.company_members m where m.company_id=optivio_work_acceptances.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy work_acceptance_insert on public.optivio_work_acceptances for insert to authenticated with check (
 recorded_by=(select auth.uid()) and exists(select 1 from public.company_members m where m.company_id=optivio_work_acceptances.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
 and exists(select 1 from public.optivio_worklog w where w.id=optivio_work_acceptances.worklog_id and w.company_id=optivio_work_acceptances.company_id and w.kind='order' and w.state='completed')
);
create function optivio_control_private.snapshot_work_acceptance() returns trigger language plpgsql security definer set search_path='' as $$
begin
 select jsonb_build_object('project_id',w.project_id,'project',t.title,'date',w.work_date,'employee',w.employee,'description',w.description,'materials',w.materials) into new.snapshot
 from public.optivio_worklog w join public.company_tasks t on t.id=w.project_id and t.company_id=w.company_id
 where w.id=new.worklog_id and w.company_id=new.company_id and w.kind='order' and w.state='completed';
 if not found then raise exception 'Alleen afgeronde werkbonnen kunnen worden bevestigd';end if;
 return new;
end $$;
revoke all on function optivio_control_private.snapshot_work_acceptance() from public,anon,authenticated;
create trigger snapshot_work_acceptance before insert on public.optivio_work_acceptances for each row execute function optivio_control_private.snapshot_work_acceptance();
-- Private photos, scoped to existing tenant and project. Only managers can upload/view/delete.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('optivio-project-photos','optivio-project-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy optivio_photos_read on storage.objects for select to authenticated using (
 bucket_id='optivio-project-photos' and exists(select 1 from public.company_members m where m.company_id::text=split_part(name,'/',1) and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy optivio_photos_create on storage.objects for insert to authenticated with check (
 bucket_id='optivio-project-photos' and exists(select 1 from public.company_members m join public.company_tasks t on t.company_id=m.company_id
 where m.company_id::text=split_part(name,'/',1) and t.id::text=split_part(name,'/',2) and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy optivio_photos_delete on storage.objects for delete to authenticated using (
 bucket_id='optivio-project-photos' and exists(select 1 from public.company_members m where m.company_id::text=split_part(name,'/',1) and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
