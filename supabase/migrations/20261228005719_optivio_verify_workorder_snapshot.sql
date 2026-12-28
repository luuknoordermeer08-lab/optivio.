grant insert(snapshot) on public.optivio_work_acceptances to authenticated;
create or replace function optivio_control_private.snapshot_work_acceptance() returns trigger language plpgsql security definer set search_path='' as $$
declare actual jsonb;
begin
 select jsonb_build_object('project_id',w.project_id,'project',t.title,'date',w.work_date,'employee',w.employee,'description',w.description,'materials',w.materials) into actual
 from public.optivio_worklog w join public.company_tasks t on t.id=w.project_id and t.company_id=w.company_id
 where w.id=new.worklog_id and w.company_id=new.company_id and w.kind='order' and w.state='completed' for share of w,t;
 if not found or new.snapshot is distinct from actual then raise exception 'Werkbon is gewijzigd. Sluit het akkoordvenster en controleer de werkbon opnieuw.';end if;
 new.snapshot:=actual;return new;
end $$;
