begin;
alter table public.company_documents add column if not exists import_key text, add column if not exists project_task_id uuid references public.company_tasks(id) on delete set null;
create unique index if not exists company_documents_import_key on public.company_documents(company_id,import_key);
create index if not exists company_documents_project_idx on public.company_documents(company_id,project_task_id);
create policy "Contractor managers can create tasks" on public.company_tasks for insert to authenticated
with check (exists(select 1 from public.company_members m where m.company_id=company_tasks.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')) and portal_customer_id is null and source_email_id is null);
grant insert(company_id,title,description,supplier,task_type,status,workflow_status,location,planned_start,planned_end,priority,estimated_hours,price_amount,due_date) on public.company_tasks to authenticated;
create policy "Contractor managers can review documents" on public.company_documents for update to authenticated
using (exists(select 1 from public.company_members m where m.company_id=company_documents.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')))
with check (exists(select 1 from public.company_members m where m.company_id=company_documents.company_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))
and (project_task_id is null or exists(select 1 from public.company_tasks t where t.id=company_documents.project_task_id and t.company_id=company_documents.company_id)));
grant update(supplier,invoice_number,document_date,due_date,amount_ex_vat,vat_amount,total_amount,currency,processing_status,project_task_id,updated_at,document_type) on public.company_documents to authenticated;
notify pgrst,'reload schema';
commit;
