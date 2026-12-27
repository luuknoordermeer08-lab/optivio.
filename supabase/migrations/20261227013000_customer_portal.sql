-- Optivio customer portal v1. Run in the EXISTING business Supabase project.
-- Existing staff tables/policies are not widened. No anonymous grants.
begin;

create schema if not exists optivio_portal_private;
revoke all on schema optivio_portal_private from public, anon, authenticated;
grant usage on schema optivio_portal_private to authenticated;

create table if not exists public.portal_company_access (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null default false
);
create table if not exists public.portal_customer_accounts (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null check (char_length(display_name) between 1 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (company_id,user_id)
);
alter table public.portal_company_access enable row level security;
alter table public.portal_customer_accounts enable row level security;
revoke all on public.portal_company_access, public.portal_customer_accounts from public, anon, authenticated;
alter table public.company_tasks add column if not exists portal_customer_id uuid references auth.users(id) on delete set null;
create index if not exists portal_task_customer_idx on public.company_tasks(company_id,portal_customer_id);

-- Helpers are called only by the portal's security-definer functions.
create or replace function optivio_portal_private.optivio_portal_staff(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.company_members m
    join public.portal_company_access a on a.company_id=m.company_id and a.enabled
    where m.company_id=p_company and m.user_id=auth.uid() and m.role in ('owner','admin')
  );
$$;

create or replace function optivio_portal_private.optivio_portal_customer(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.portal_customer_accounts c
    join public.portal_company_access a on a.company_id=c.company_id and a.enabled
    join auth.users u on u.id=c.user_id
    where c.company_id=p_company and c.user_id=auth.uid() and c.active
      and u.email_confirmed_at is not null and lower(u.email)=lower(c.email)
  );
$$;

create or replace function optivio_portal_private.optivio_portal_companies()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',c.id,'name',c.name,'logo_url',s.logo_url,'primary_color',s.primary_color,
    'accent_color',s.accent_color,'welcome_message',s.welcome_message
  ) order by c.name),'[]'::jsonb)
  from public.companies c
  left join public.company_settings s on s.company_id=c.id
  where optivio_portal_private.optivio_portal_customer(c.id);
$$;

create or replace function optivio_portal_private.optivio_portal_home(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb; customer_email text;
begin
  if not optivio_portal_private.optivio_portal_customer(p_company) then raise exception 'Geen toegang tot dit bedrijf' using errcode='42501'; end if;
  select a.email into customer_email from public.portal_customer_accounts a
    where a.company_id=p_company and a.user_id=auth.uid();
  select jsonb_build_object(
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,
        'workflow_status',t.workflow_status,'planned_start',t.planned_start,
        'planned_end',t.planned_end,'location',t.location,'created_at',t.created_at) order by t.created_at desc)
      from (select * from public.company_tasks where company_id=p_company and portal_customer_id=auth.uid()
        order by created_at desc limit 200) t
    ),'[]'::jsonb),
    'documents',coalesce((
      select jsonb_agg(jsonb_build_object('id',d.id,'type',d.data->>'type','number',d.data->>'number',
        'subject',d.data->>'subject','date',d.data->>'date','due_date',d.data->>'due_date',
        'status',d.data->>'status','total',d.data->'total','subtotal',d.data->'subtotal',
        'vat_amount',d.data->'vat_amount','discount',d.data->'discount','notes',d.data->>'notes',
        'items',coalesce((select jsonb_agg(jsonb_build_object('description',item->>'description','quantity',item->'quantity','unit',item->>'unit','unit_price',item->'unit_price') order by ord) from jsonb_array_elements(case when jsonb_typeof(d.data->'items')='array' then d.data->'items' else '[]'::jsonb end) with ordinality as i(item,ord)),'[]'::jsonb)) order by d.data->>'created_at' desc)
      from (select id,data from public.company_data
        where company_id=p_company and lower(btrim(data->>'email'))=lower(customer_email)
        and ((data->>'type'='quote' and data->>'status' in ('sent','accepted','rejected'))
          or (data->>'type'='invoice' and data->>'status' in ('sent','open','paid','overdue')))
        order by data->>'created_at' desc limit 200) d
    ),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function optivio_portal_private.optivio_portal_request(p_company uuid,p_title text,p_description text,p_location text,p_preferred_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare customer_name text;
begin
  if not optivio_portal_private.optivio_portal_customer(p_company) then raise exception 'Geen toegang tot dit bedrijf' using errcode='42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 120
    or p_description is null or char_length(btrim(p_description)) not between 3 and 2000
    or char_length(coalesce(p_location,''))>300
    or (p_preferred_date is not null and p_preferred_date<current_date)
    then raise exception 'Controleer je aanvraag'; end if;
  select display_name into customer_name from public.portal_customer_accounts
    where company_id=p_company and user_id=auth.uid();
  insert into public.company_tasks(company_id,title,description,supplier,task_type,status,workflow_status,location,due_date,portal_customer_id)
    values(p_company,btrim(p_title),btrim(p_description),customer_name,'job','open','incoming',
      nullif(btrim(p_location),''),p_preferred_date,auth.uid());
end;
$$;

create or replace function optivio_portal_private.optivio_portal_accept_quote(p_company uuid,p_document text)
returns void language plpgsql security definer set search_path = '' as $$
declare customer_email text;
begin
  if not optivio_portal_private.optivio_portal_customer(p_company) then raise exception 'Geen toegang tot dit bedrijf' using errcode='42501'; end if;
  select email into customer_email from public.portal_customer_accounts where company_id=p_company and user_id=auth.uid();
  update public.company_data d
  set data=d.data::jsonb || jsonb_build_object('status','accepted','updated_at',now(),'accepted_at',now())
  where d.company_id=p_company and d.id::text=p_document
    and lower(btrim(d.data->>'email'))=lower(customer_email)
    and d.data->>'type'='quote' and d.data->>'status'='sent'
    and (d.data->>'due_date') ~ '^\d{4}-\d{2}-\d{2}$'
    and d.data->>'due_date' >= current_date::text;
  if not found then raise exception 'Offerte niet beschikbaar of verlopen'; end if;
end;
$$;

create or replace function optivio_portal_private.optivio_portal_staff_companies()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'enabled',coalesce(a.enabled,false)) order by c.name),'[]'::jsonb)
  from public.companies c join public.company_members m on m.company_id=c.id
  left join public.portal_company_access a on a.company_id=c.id
  where m.user_id=auth.uid() and m.role in ('owner','admin');
$$;

create or replace function optivio_portal_private.optivio_portal_staff_home(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not optivio_portal_private.optivio_portal_staff(p_company) then raise exception 'Klantportaal niet actief of geen beheerrechten' using errcode='42501'; end if;
  return jsonb_build_object(
    'customers',coalesce((select jsonb_agg(jsonb_build_object('user_id',c.user_id,'email',c.email,
      'display_name',c.display_name,'active',c.active) order by c.display_name)
      from public.portal_customer_accounts c where c.company_id=p_company),'[]'::jsonb),
    'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'supplier',t.supplier,
      'workflow_status',t.workflow_status,'portal_customer_id',t.portal_customer_id) order by t.created_at desc)
      from (select * from public.company_tasks where company_id=p_company order by created_at desc limit 200) t),'[]'::jsonb)
  );
end;
$$;

create or replace function optivio_portal_private.optivio_portal_staff_link(p_company uuid,p_email text,p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare customer_id uuid; verified_email text;
begin
  if not optivio_portal_private.optivio_portal_staff(p_company) then raise exception 'Geen beheerrechten' using errcode='42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 or p_email is null
    or char_length(p_email)>254 then raise exception 'Vul een naam en e-mailadres in'; end if;
  select id,email into customer_id,verified_email from auth.users
    where lower(email)=lower(btrim(p_email)) and email_confirmed_at is not null;
  if customer_id is null then raise exception 'De klant moet eerst een account aanmaken en het e-mailadres bevestigen'; end if;
  if exists(select 1 from public.company_members where user_id=customer_id and company_id=p_company)
    then raise exception 'Dit is al een bedrijfsaccount; gebruik een apart klantaccount'; end if;
  insert into public.portal_customer_accounts(company_id,user_id,email,display_name,active)
    values(p_company,customer_id,verified_email,btrim(p_name),true)
    on conflict(company_id,user_id) do update set email=excluded.email,display_name=excluded.display_name,active=true;
end;
$$;

create or replace function optivio_portal_private.optivio_portal_staff_disable(p_company uuid,p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not optivio_portal_private.optivio_portal_staff(p_company) then raise exception 'Geen beheerrechten' using errcode='42501'; end if;
  update public.portal_customer_accounts set active=false where company_id=p_company and user_id=p_user;
end;
$$;

create or replace function optivio_portal_private.optivio_portal_staff_assign(p_company uuid,p_task text,p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not optivio_portal_private.optivio_portal_staff(p_company) then raise exception 'Geen beheerrechten' using errcode='42501'; end if;
  if p_user is not null and not exists(select 1 from public.portal_customer_accounts
    where company_id=p_company and user_id=p_user and active) then raise exception 'Klant niet actief'; end if;
  update public.company_tasks set portal_customer_id=p_user
    where company_id=p_company and id::text=p_task;
  if not found then raise exception 'Klus niet gevonden'; end if;
end;
$$;

-- No default public execute, including on helper functions.
revoke all on function optivio_portal_private.optivio_portal_staff(uuid), optivio_portal_private.optivio_portal_customer(uuid),
  optivio_portal_private.optivio_portal_companies(), optivio_portal_private.optivio_portal_home(uuid),
  optivio_portal_private.optivio_portal_request(uuid,text,text,text,date), optivio_portal_private.optivio_portal_accept_quote(uuid,text),
  optivio_portal_private.optivio_portal_staff_companies(), optivio_portal_private.optivio_portal_staff_home(uuid),
  optivio_portal_private.optivio_portal_staff_link(uuid,text,text), optivio_portal_private.optivio_portal_staff_disable(uuid,uuid),
  optivio_portal_private.optivio_portal_staff_assign(uuid,text,uuid) from public, anon, authenticated;
grant execute on function optivio_portal_private.optivio_portal_companies(), optivio_portal_private.optivio_portal_home(uuid),
  optivio_portal_private.optivio_portal_request(uuid,text,text,text,date), optivio_portal_private.optivio_portal_accept_quote(uuid,text),
  optivio_portal_private.optivio_portal_staff_companies(), optivio_portal_private.optivio_portal_staff_home(uuid),
  optivio_portal_private.optivio_portal_staff_link(uuid,text,text), optivio_portal_private.optivio_portal_staff_disable(uuid,uuid),
  optivio_portal_private.optivio_portal_staff_assign(uuid,text,uuid) to authenticated;


-- Public RPC entrypoints are SECURITY INVOKER. Privileged implementations live in a non-exposed schema and validate auth.uid() and company membership.
create or replace function public.optivio_portal_companies()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_companies();
$$;
revoke all on function public.optivio_portal_companies() from public, anon, authenticated;
grant execute on function public.optivio_portal_companies() to authenticated;

create or replace function public.optivio_portal_home(p_company uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_home(p_company);
$$;
revoke all on function public.optivio_portal_home(uuid) from public, anon, authenticated;
grant execute on function public.optivio_portal_home(uuid) to authenticated;

create or replace function public.optivio_portal_request(p_company uuid, p_title text, p_description text, p_location text, p_preferred_date date)
returns void language sql volatile security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_request(p_company, p_title, p_description, p_location, p_preferred_date);
$$;
revoke all on function public.optivio_portal_request(uuid,text,text,text,date) from public, anon, authenticated;
grant execute on function public.optivio_portal_request(uuid,text,text,text,date) to authenticated;

create or replace function public.optivio_portal_accept_quote(p_company uuid, p_document text)
returns void language sql volatile security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_accept_quote(p_company, p_document);
$$;
revoke all on function public.optivio_portal_accept_quote(uuid,text) from public, anon, authenticated;
grant execute on function public.optivio_portal_accept_quote(uuid,text) to authenticated;

create or replace function public.optivio_portal_staff_companies()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_staff_companies();
$$;
revoke all on function public.optivio_portal_staff_companies() from public, anon, authenticated;
grant execute on function public.optivio_portal_staff_companies() to authenticated;

create or replace function public.optivio_portal_staff_home(p_company uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_staff_home(p_company);
$$;
revoke all on function public.optivio_portal_staff_home(uuid) from public, anon, authenticated;
grant execute on function public.optivio_portal_staff_home(uuid) to authenticated;

create or replace function public.optivio_portal_staff_link(p_company uuid, p_email text, p_name text)
returns void language sql volatile security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_staff_link(p_company, p_email, p_name);
$$;
revoke all on function public.optivio_portal_staff_link(uuid,text,text) from public, anon, authenticated;
grant execute on function public.optivio_portal_staff_link(uuid,text,text) to authenticated;

create or replace function public.optivio_portal_staff_disable(p_company uuid, p_user uuid)
returns void language sql volatile security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_staff_disable(p_company, p_user);
$$;
revoke all on function public.optivio_portal_staff_disable(uuid,uuid) from public, anon, authenticated;
grant execute on function public.optivio_portal_staff_disable(uuid,uuid) to authenticated;

create or replace function public.optivio_portal_staff_assign(p_company uuid, p_task text, p_user uuid)
returns void language sql volatile security invoker set search_path = '' as $$
  select optivio_portal_private.optivio_portal_staff_assign(p_company, p_task, p_user);
$$;
revoke all on function public.optivio_portal_staff_assign(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.optivio_portal_staff_assign(uuid,text,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
