
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); ta uuid; tb uuid:=gen_random_uuid(); da uuid:=gen_random_uuid(); dbb uuid:=gen_random_uuid(); blocked boolean; n integer;
begin
  begin
    insert into auth.users(id,email,email_confirmed_at) values(u,u::text||'@example.invalid',now()),(v,v::text||'@example.invalid',now());
    insert into public.companies(id,name) values(a,'Temporary contractor test A'),(b,'Temporary contractor test B');
    insert into public.company_members(company_id,user_id,role) values(a,u,'admin');
    insert into public.company_tasks(id,company_id,title) values(tb,b,'Test B');
    insert into public.company_documents(id,company_id,document_type,processing_status) values(da,a,'invoice','review'),(dbb,b,'offer','review');
    perform set_config('request.jwt.claim.sub',u::text,true);
    execute 'set local role authenticated';
    insert into public.company_tasks(company_id,title,task_type,workflow_status,status) values(a,'Test project','job','incoming','open') returning id into ta;
    update public.company_documents set total_amount=100,processing_status='processed',project_task_id=ta where id=da;
    get diagnostics n = row_count; if n<>1 then raise exception 'Own document update failed'; end if;
    update public.company_documents set total_amount=100 where id=dbb;
    get diagnostics n = row_count; if n<>0 then raise exception 'Foreign document changed'; end if;
    blocked:=false;
    begin update public.company_documents set project_task_id=tb where id=da; exception when insufficient_privilege then blocked:=true; end;
    if not blocked then raise exception 'Foreign project permitted'; end if;
    blocked:=false;
    begin insert into public.company_tasks(company_id,title) values(b,'Foreign project'); exception when insufficient_privilege then blocked:=true; end;
    if not blocked then raise exception 'Foreign task permitted'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claim.sub',v::text,true);
    execute 'set local role authenticated';
    blocked:=false;begin insert into public.company_tasks(company_id,title) values(a,'Unauthorized');exception when insufficient_privilege then blocked:=true;end;
    if not blocked then raise exception 'Customer can create internal task';end if;
    update public.company_documents set processing_status='processed' where id=da;
    get diagnostics n = row_count; if n<>0 then raise exception 'Customer can modify supplier document';end if;
    execute 'reset role';
    raise exception using errcode='Z0001',message='Rollback test';
  exception when sqlstate 'Z0001' then null;
  end;
end;$test$;
select 'PASS: owner/admin project create and review, cross-company blocks, customer denied, rollback' as result;
