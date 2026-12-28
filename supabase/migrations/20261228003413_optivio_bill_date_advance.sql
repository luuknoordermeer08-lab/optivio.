-- A billing draft is an internal reminder, not an invoice or payment.
create function optivio_control_private.advance_bill_date()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state='handled' and old.state='draft' then
   update optivio_control_private.accounts a
   set next_bill_on=(a.next_bill_on+interval '1 month')::date,updated_at=now()
   where a.company_id=new.company_id and a.status='active' and a.next_bill_on=new.bill_on;
 end if;
 return new;
end
$$;
revoke all on function optivio_control_private.advance_bill_date() from public,anon,authenticated;
create trigger optivio_bill_advance after update of state on public.optivio_bill_drafts
 for each row execute function optivio_control_private.advance_bill_date();
