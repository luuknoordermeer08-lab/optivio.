create extension if not exists pg_cron;
create function optivio_control_private.prepare_due_bills() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 insert into public.optivio_bill_drafts(company_id,bill_on,amount_cents)
 select a.company_id,a.next_bill_on,a.monthly_cents from optivio_control_private.accounts a
 where a.status='active' and a.monthly_cents>0 and a.next_bill_on<=(now() at time zone 'Europe/Amsterdam')::date
 on conflict(company_id,bill_on) do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function optivio_control_private.prepare_due_bills() from public,anon,authenticated;
select cron.schedule('optivio-prepare-due-drafts','15 6 * * *','select optivio_control_private.prepare_due_bills()');

