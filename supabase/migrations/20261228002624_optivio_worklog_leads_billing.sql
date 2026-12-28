-- Additive release. Existing data and access rules are not changed.
create table public.optivio_worklog (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id) on delete cascade,
 project_id uuid not null references public.company_tasks(id) on delete restrict,
 kind text not null check (kind in ('hours','order')),
 work_date date not null,
 employee text not null check (length(employee) between 1 and 120),
 minutes integer not null default 0 check (minutes between 0 and 1440),
 description text not null check (length(description) between 1 and 3000),
 materials text not null default '' check (length(materials)<=2000),
 state text not null default 'open' check (state in ('open','completed')),
 created_by uuid default auth.uid() references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 check ((kind='hours' and minutes>0) or (kind='order' and minutes=0))
);
create index optivio_worklog_company_date on public.optivio_worklog(company_id,work_date desc);
alter table public.optivio_worklog enable row level security;
revoke all on public.optivio_worklog from public,anon,authenticated;
grant select,insert,update on public.optivio_worklog to authenticated;
create policy worklog_staff_read on public.optivio_worklog for select to authenticated using (
 exists(select 1 from public.company_members m where m.company_id=optivio_worklog.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
);
create policy worklog_staff_add on public.optivio_worklog for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.company_members m where m.company_id=optivio_worklog.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
 and exists(select 1 from public.company_tasks t where t.id=optivio_worklog.project_id and t.company_id=optivio_worklog.company_id)
);
create policy worklog_staff_edit on public.optivio_worklog for update to authenticated using (
 exists(select 1 from public.company_members m where m.company_id=optivio_worklog.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
) with check (
 exists(select 1 from public.company_members m where m.company_id=optivio_worklog.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
 and exists(select 1 from public.company_tasks t where t.id=optivio_worklog.project_id and t.company_id=optivio_worklog.company_id)
);
-- Narrow updates: immutable company, project, creator and record type.
revoke update on public.optivio_worklog from authenticated;
grant update(work_date,employee,minutes,description,materials,state) on public.optivio_worklog to authenticated;
create function optivio_control_private.is_platform_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from optivio_control_private.admins a join auth.users u on u.id=a.user_id
 where a.user_id=(select auth.uid()) and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<now()))
$$;
revoke all on function optivio_control_private.is_platform_admin() from public,anon,authenticated;
grant execute on function optivio_control_private.is_platform_admin() to authenticated;
create table public.optivio_sales_leads (
 id uuid primary key default gen_random_uuid(), company_name text not null check(length(company_name) between 1 and 160),
 contact_name text not null default '' check(length(contact_name)<=120), email text not null default '' check(length(email)<=250),
 phone text not null default '' check(length(phone)<=80), status text not null default 'new' check(status in ('new','contacted','replied','demo','proposal','won','lost')),
 follow_up date, notes text not null default '' check(length(notes)<=4000),
 created_at timestamptz not null default now()
);
create index optivio_sales_leads_follow_up on public.optivio_sales_leads(follow_up);
alter table public.optivio_sales_leads enable row level security;
revoke all on public.optivio_sales_leads from public,anon,authenticated;
grant select,insert,update,delete on public.optivio_sales_leads to authenticated;
create policy leads_platform_only on public.optivio_sales_leads for all to authenticated
 using ((select optivio_control_private.is_platform_admin())) with check ((select optivio_control_private.is_platform_admin()));
create table public.optivio_bill_drafts (
 id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete restrict,
 bill_on date not null, amount_cents bigint not null check(amount_cents between 1 and 100000000),
 state text not null default 'draft' check(state in ('draft','handled','void')), created_at timestamptz not null default now(),
 unique(company_id,bill_on)
);
alter table public.optivio_bill_drafts enable row level security;
revoke all on public.optivio_bill_drafts from public,anon,authenticated;
grant select,insert on public.optivio_bill_drafts to authenticated;
grant update(state) on public.optivio_bill_drafts to authenticated;
create policy bills_platform_only on public.optivio_bill_drafts for all to authenticated
 using ((select optivio_control_private.is_platform_admin())) with check ((select optivio_control_private.is_platform_admin()));
