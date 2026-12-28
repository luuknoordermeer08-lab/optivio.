create function optivio_control_private.lock_accepted_work() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.optivio_work_acceptances a where a.worklog_id=old.id) then
   raise exception 'Werkbon heeft een vastgelegd akkoord. Maak een aparte correctie.' using errcode='P0001';
 end if;
 return new;
end $$;
revoke all on function optivio_control_private.lock_accepted_work() from public,anon,authenticated;
create trigger lock_accepted_work before update on public.optivio_worklog for each row execute function optivio_control_private.lock_accepted_work();

