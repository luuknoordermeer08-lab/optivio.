-- Platform administration, separate from tenant data.
create schema if not exists optivio_control_private;
revoke all on schema optivio_control_private from public, anon, authenticated;
grant usage on schema optivio_control_private to service_role;
create table optivio_control_private.admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table optivio_control_private.accounts (
 company_id uuid primary key references public.companies(id) on delete cascade,
 contact_email text not null default '',
 phone text not null default '',
 website text not null default '',
 plan text not null default 'Optivio Bouw',
 status text not null default 'unconfigured' check(status in ('unconfigured','trial','active','paused','cancelled')),
 monthly_cents bigint not null default 0 check(monthly_cents between 0 and 100000000),
 setup_cents bigint not null default 0 check(setup_cents between 0 and 100000000),
 starts_on date, next_bill_on date,
 notes text not null default '',
 updated_at timestamptz not null default now()
);
create table optivio_control_private.payments (
 id uuid primary key,
 company_id uuid not null references public.companies(id) on delete restrict,
 amount_cents bigint not null check(amount_cents between 1 and 100000000),
 paid_on date not null, reference text not null default '',
 status text not null default 'received' check(status in ('received','void')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index optivio_control_payment_company_date on optivio_control_private.payments(company_id,paid_on desc);
create index optivio_control_payment_date on optivio_control_private.payments(paid_on desc);
create table optivio_control_private.activity (
 id bigint generated always as identity primary key,
 actor_id uuid references auth.users(id) on delete set null,
 company_id uuid references public.companies(id) on delete set null,
 company_name text not null default '',
 action text not null,
 detail text not null default '',
 created_at timestamptz not null default now()
);
create index optivio_control_activity_date on optivio_control_private.activity(created_at desc);
alter table optivio_control_private.admins enable row level security;
alter table optivio_control_private.accounts enable row level security;
alter table optivio_control_private.payments enable row level security;
alter table optivio_control_private.activity enable row level security;
revoke all on all tables in schema optivio_control_private from public, anon, authenticated;
-- The account already authorized by the existing optivio-admin function.
do $$
begin
 if (select count(*) from auth.users where lower(email)='luuknoordermeer08@gmail.com' and email_confirmed_at is not null) <> 1 then
   raise exception 'Expected exactly one verified platform owner; no admin grants applied';
 end if;
 insert into optivio_control_private.admins(user_id)
 select id from auth.users where lower(email)='luuknoordermeer08@gmail.com' and email_confirmed_at is not null;
end $$;
insert into optivio_control_private.accounts(company_id) select id from public.companies on conflict do nothing;

create function optivio_control_private.dispatch(p_actor uuid,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 cid uuid; uid uuid; rid uuid; nm text; em text; rr text; oldrole text;
 a optivio_control_private.accounts%rowtype;
 c public.companies%rowtype;
 matched auth.users%rowtype;
 flags jsonb; rc bigint; sc bigint; st text; dt date; result jsonb;
 event_action text; event_detail text; existing_name text;
begin
 if p_actor is null or not exists(select 1 from optivio_control_private.admins ad
  join auth.users u on u.id=ad.user_id where ad.user_id=p_actor and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<now())) then
  raise exception 'Geen toegang tot Optivio-beheer.' using errcode='42501';
 end if;
 if jsonb_typeof(p_payload)<>'object' then raise exception 'Ongeldige aanvraag'; end if;
 if p_action='dashboard' then
  return jsonb_build_object(
   'companies',coalesce((select jsonb_agg(x order by x.name) from (
      select c0.id,c0.name,c0.created_at,coalesce(a0.status,'unconfigured') as status,
      coalesce(a0.plan,'Optivio Bouw') as plan,coalesce(a0.monthly_cents,0) as monthly_cents,
      coalesce(a0.setup_cents,0) as setup_cents,a0.next_bill_on,coalesce(a0.contact_email,'') as contact_email,
      (select count(*) from public.company_members m where m.company_id=c0.id) as members,
      (select count(*) from public.company_members m where m.company_id=c0.id and m.role='owner') as owners,
      exists(select 1 from public.company_integrations i where i.company_id=c0.id and i.provider='gmail' and i.refresh_token_encrypted is not null) as gmail_connected
      from public.companies c0 left join optivio_control_private.accounts a0 on a0.company_id=c0.id
   ) x),'[]'::jsonb),
   'payments',coalesce((select jsonb_agg(x order by x.paid_on desc,x.created_at desc) from (
      select p.id,p.company_id,c0.name as company_name,p.amount_cents,p.paid_on,p.reference,p.status,p.created_at
      from optivio_control_private.payments p join public.companies c0 on c0.id=p.company_id order by p.paid_on desc,p.created_at desc limit 250
   ) x),'[]'::jsonb),
   'activity',coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select id,company_name,action,detail,created_at from optivio_control_private.activity order by created_at desc limit 150
   ) x),'[]'::jsonb),
   'summary',jsonb_build_object(
     'company_count',(select count(*) from public.companies),
     'active_count',(select count(*) from optivio_control_private.accounts where status='active'),
     'monthly_cents',(select coalesce(sum(monthly_cents),0) from optivio_control_private.accounts where status='active'),
     'received_cents',(select coalesce(sum(amount_cents),0) from optivio_control_private.payments where status='received'),
     'received_month_cents',(select coalesce(sum(amount_cents),0) from optivio_control_private.payments where status='received' and paid_on>=date_trunc('month',now() at time zone 'Europe/Amsterdam')::date and paid_on<(date_trunc('month',now() at time zone 'Europe/Amsterdam')+interval '1 month')::date)
   ));
 end if;
 if p_action='create_company' then
   nm:=btrim(coalesce(p_payload->>'name',''));
   if length(nm) not between 2 and 120 then raise exception 'Vul een bedrijfsnaam van 2–120 tekens in.'; end if;
   perform pg_advisory_xact_lock(hashtext(lower(nm)));
   if exists(select 1 from public.companies where lower(btrim(name))=lower(nm)) then raise exception 'Dit bedrijf bestaat al.'; end if;
   em:=lower(btrim(coalesce(p_payload->>'contact_email','')));
   if length(em)>254 or (em<>'' and em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Ongeldig contactadres.'; end if;
   rc:=coalesce((p_payload->>'monthly_cents')::bigint,0);
   if rc not between 0 and 100000000 then raise exception 'Ongeldige maandprijs.'; end if;
   insert into public.companies(name) values(nm) returning id into cid;
   insert into optivio_control_private.accounts(company_id,contact_email,monthly_cents,status) values(cid,em,rc,'unconfigured');
   event_action:='company_created';event_detail:='Bedrijf aangemaakt; nog geen abonnement geactiveerd';
   result:=jsonb_build_object('company_id',cid);
 else
   cid:=(p_payload->>'company_id')::uuid;
   select * into c from public.companies where id=cid for update;
   if not found then raise exception 'Bedrijf niet gevonden.'; end if;
   nm:=c.name;
   if p_action='company_detail' then
    select * into a from optivio_control_private.accounts where company_id=cid;
    return jsonb_build_object('company',jsonb_build_object('id',c.id,'name',c.name,'created_at',c.created_at),
     'account',case when a.company_id is null then jsonb_build_object('status','unconfigured','plan','Optivio Bouw','monthly_cents',0,'setup_cents',0) else to_jsonb(a) end,
     'settings',(select jsonb_build_object('logo_url',s.logo_url,'primary_color',s.primary_color,'accent_color',s.accent_color,'welcome_message',s.welcome_message,'feature_flags',s.feature_flags) from public.company_settings s where s.company_id=cid),
     'members',coalesce((select jsonb_agg(x order by x.role,x.email) from (
      select m.user_id,m.role,u.email,u.email_confirmed_at is not null as verified,u.invited_at is not null as invited
      from public.company_members m join auth.users u on u.id=m.user_id where m.company_id=cid
     ) x),'[]'::jsonb),
     'health',jsonb_build_object('gmail_connected',exists(select 1 from public.company_integrations i where i.company_id=cid and i.provider='gmail' and i.refresh_token_encrypted is not null),
      'projects',(select count(*) from public.company_tasks t where t.company_id=cid),
      'documents',(select count(*) from public.company_documents d where d.company_id=cid),
      'review',(select count(*) from public.company_documents d where d.company_id=cid and d.processing_status<>'processed')));
   elsif p_action='save_company' then
    nm:=btrim(coalesce(p_payload->>'name','')); em:=lower(btrim(coalesce(p_payload->>'contact_email','')));
    if length(nm) not between 2 and 120 or length(em)>254 or (em<>'' and em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Controleer bedrijfsnaam en e-mailadres.'; end if;
    if nm<>c.name then
     perform pg_advisory_xact_lock(hashtext(lower(nm)));
     if exists(select 1 from public.companies where id<>cid and lower(btrim(name))=lower(nm)) then raise exception 'Deze bedrijfsnaam bestaat al.'; end if;
    end if;
    st:=coalesce(p_payload->>'status','unconfigured');rc:=coalesce((p_payload->>'monthly_cents')::bigint,0);sc:=coalesce((p_payload->>'setup_cents')::bigint,0);
    if st not in ('unconfigured','trial','active','paused','cancelled') or rc not between 0 and 100000000 or sc not between 0 and 100000000 then raise exception 'Controleer abonnement en bedragen.'; end if;
    if length(coalesce(p_payload->>'plan','')) not between 1 and 80 or length(coalesce(p_payload->>'phone',''))>80 or length(coalesce(p_payload->>'notes',''))>3000 or length(coalesce(p_payload->>'website',''))>500 or (coalesce(p_payload->>'website','')<>'' and p_payload->>'website' !~ '^https://[^[:space:]]+$') then raise exception 'Controleer pakket, website en contactgegevens.'; end if;
    update public.companies set name=nm where id=cid;
    insert into optivio_control_private.accounts(company_id,contact_email,phone,website,plan,status,monthly_cents,setup_cents,starts_on,next_bill_on,notes)
    values(cid,em,coalesce(p_payload->>'phone',''),coalesce(p_payload->>'website',''),p_payload->>'plan',st,rc,sc,
      nullif(p_payload->>'starts_on','')::date,nullif(p_payload->>'next_bill_on','')::date,coalesce(p_payload->>'notes',''))
    on conflict(company_id) do update set contact_email=excluded.contact_email,phone=excluded.phone,website=excluded.website,plan=excluded.plan,status=excluded.status,monthly_cents=excluded.monthly_cents,setup_cents=excluded.setup_cents,starts_on=excluded.starts_on,next_bill_on=excluded.next_bill_on,notes=excluded.notes,updated_at=now();
    event_action:='company_updated';event_detail:='Bedrijfsgegevens en abonnement bijgewerkt ('||st||')';
   elsif p_action='save_settings' then
    flags:=p_payload->'feature_flags';
    if jsonb_typeof(flags) is distinct from 'object' or exists(select 1 from jsonb_each(flags) as x(k,v) where k not in ('tasks','emails','finance','invoices','documents','reports','ai_assistant','materials') or jsonb_typeof(v)<>'boolean') then raise exception 'Ongeldige schermfuncties.'; end if;
    if coalesce(p_payload->>'primary_color','') !~ '^#[0-9A-Fa-f]{6}$' or coalesce(p_payload->>'accent_color','') !~ '^#[0-9A-Fa-f]{6}$' or length(coalesce(p_payload->>'welcome_message',''))>500 or length(coalesce(p_payload->>'logo_url',''))>1000 or (coalesce(p_payload->>'logo_url','')<>'' and p_payload->>'logo_url' !~ '^https://[^[:space:]]+$') then raise exception 'Controleer de huisstijl.'; end if;
    insert into public.company_settings(company_id,primary_color,accent_color,logo_url,welcome_message,feature_flags)
    values(cid,p_payload->>'primary_color',p_payload->>'accent_color',nullif(p_payload->>'logo_url',''),coalesce(p_payload->>'welcome_message',''),flags)
    on conflict(company_id) do update set primary_color=excluded.primary_color,accent_color=excluded.accent_color,logo_url=excluded.logo_url,welcome_message=excluded.welcome_message,feature_flags=public.company_settings.feature_flags||excluded.feature_flags,updated_at=now();
    event_action:='settings_updated';event_detail:='Huisstijl en schermfuncties gewijzigd';
   elsif p_action in ('prepare_member','add_member') then
    em:=lower(btrim(coalesce(p_payload->>'email','')));rr:=p_payload->>'role';
    if length(em)>254 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or rr is null or rr not in ('owner','admin','member') then raise exception 'Controleer e-mailadres en rol.'; end if;
    select * into matched from auth.users where lower(email)=em order by created_at limit 1;
    if found then
     if exists(select 1 from public.portal_customer_accounts pc where pc.company_id=cid and pc.user_id=matched.id and pc.active) then raise exception 'Dit account is al klant van dit bedrijf. Gebruik een apart bedrijfsaccount.'; end if;
     if exists(select 1 from public.company_members m where m.company_id=cid and m.user_id=matched.id) then raise exception 'Dit account is al gekoppeld; wijzig de rol in de gebruikerslijst.'; end if;
     if matched.email_confirmed_at is null and matched.invited_at is null then raise exception 'Dit e-mailadres is nog niet bevestigd. Laat de gebruiker de bevestiging afronden.'; end if;
    end if;
    if p_action='prepare_member' then
      return jsonb_build_object('user_id',matched.id,'verified',matched.email_confirmed_at is not null,'invited',matched.invited_at is not null);
    end if;
    uid:=(p_payload->>'user_id')::uuid;
    if matched.id is null or matched.id is distinct from uid then raise exception 'Account ontbreekt of komt niet overeen.'; end if;
    insert into public.company_members(company_id,user_id,role) values(cid,uid,rr);
    event_action:='member_added';event_detail:='Account gekoppeld als '||rr;result:=jsonb_build_object('user_id',uid,'verified',matched.email_confirmed_at is not null);
   elsif p_action in ('member_role','member_remove') then
    uid:=(p_payload->>'user_id')::uuid;rr:=p_payload->>'role';
    select role into oldrole from public.company_members where company_id=cid and user_id=uid;
    if not found then raise exception 'Gebruiker niet gevonden.'; end if;
    if p_action='member_role' and (rr is null or rr not in ('owner','admin','member')) then raise exception 'Ongeldige rol.'; end if;
    if oldrole='owner' and (p_action='member_remove' or rr<>'owner') and (select count(*) from public.company_members where company_id=cid and role='owner')<=1 then raise exception 'Het bedrijf moet minimaal één eigenaar behouden.'; end if;
    if p_action='member_role' then
      update public.company_members set role=rr where company_id=cid and user_id=uid;
      event_action:='member_role';event_detail:='Rol gewijzigd: '||oldrole||' → '||rr;
    else
      delete from public.company_members where company_id=cid and user_id=uid;
      event_action:='member_removed';event_detail:='Bedrijfstoegang ingetrokken; account behouden';
    end if;
   elsif p_action='record_payment' then
    rid:=(p_payload->>'payment_id')::uuid;rc:=(p_payload->>'amount_cents')::bigint;dt:=(p_payload->>'paid_on')::date;
    if rid is null or rc is null or rc not between 1 and 100000000 or dt is null or dt>(now() at time zone 'Europe/Amsterdam')::date or length(coalesce(p_payload->>'reference',''))>200 then raise exception 'Controleer betalingsgegevens.'; end if;
    insert into optivio_control_private.payments(id,company_id,amount_cents,paid_on,reference,created_by) values(rid,cid,rc,dt,coalesce(p_payload->>'reference',''),p_actor) on conflict(id) do nothing;
    if not found then
      if exists(select 1 from optivio_control_private.payments where id=rid and company_id=cid and amount_cents=rc and paid_on=dt and reference=coalesce(p_payload->>'reference','')) then return jsonb_build_object('ok',true,'duplicate',true); else raise exception 'Betalings-ID bestaat al.'; end if;
    end if;
    event_action:='payment_recorded';event_detail:='Ontvangst geregistreerd: € '||to_char(rc::numeric/100,'FM999999990.00');
   elsif p_action='void_payment' then
    rid:=(p_payload->>'payment_id')::uuid;
    update optivio_control_private.payments set status='void' where id=rid and company_id=cid and status='received';
    if not found then raise exception 'Betaling niet gevonden of al gecorrigeerd.'; end if;
    event_action:='payment_void';event_detail:='Ontvangstregistratie gecorrigeerd (geen banktransactie)';
   else raise exception 'Onbekende actie.'; end if;
 end if;
 insert into optivio_control_private.activity(actor_id,company_id,company_name,action,detail) values(p_actor,cid,nm,event_action,event_detail);
 return coalesce(result,jsonb_build_object('ok',true));
end $$;
revoke all on function optivio_control_private.dispatch(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function optivio_control_private.dispatch(uuid,text,jsonb) to service_role;
create function public.optivio_control(p_actor uuid,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select optivio_control_private.dispatch(p_actor,p_action,p_payload)
$$;
revoke all on function public.optivio_control(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.optivio_control(uuid,text,jsonb) to service_role;
