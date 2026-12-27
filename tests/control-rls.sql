begin;
set local role service_role;
do $$
declare
 actor uuid:='6b7954da-dde6-44db-8cf4-3a78268b0694';
 new_id uuid; pay_id uuid:=gen_random_uuid(); result jsonb;
 can_call boolean;
begin
 result:=public.optivio_control(actor,'dashboard','{}');
 if jsonb_typeof(result->'companies')<>'array' then raise exception 'Missing dashboard'; end if;
 begin
  perform public.optivio_control(gen_random_uuid(),'dashboard','{}');
  raise exception 'Unexpected access for non-admin' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
 result:=public.optivio_control(actor,'create_company',jsonb_build_object('name','Optivio rollback test '||gen_random_uuid()::text,'monthly_cents',25000));
 new_id:=(result->>'company_id')::uuid;
 perform public.optivio_control(actor,'save_company',jsonb_build_object('company_id',new_id,'name','Optivio rollback test updated '||new_id::text,'plan','Bouw','status','active','monthly_cents',25000,'setup_cents',0));
 perform public.optivio_control(actor,'save_settings',jsonb_build_object('company_id',new_id,'primary_color','#123456','accent_color','#123abc','feature_flags',jsonb_build_object('tasks',false,'bouw_branding',true)));
 result:=public.optivio_control(actor,'company_detail',jsonb_build_object('company_id',new_id));
 if result->'settings'->'feature_flags'->>'tasks'<>'false' or result->'settings'->'feature_flags'->>'bouw_branding'<>'true' or result->'account'->>'status'<>'active' then raise exception 'Settings failed'; end if;
 perform public.optivio_control(actor,'prepare_member',jsonb_build_object('company_id',new_id,'email','luuknoordermeer08@gmail.com','role','owner'));
 perform public.optivio_control(actor,'add_member',jsonb_build_object('company_id',new_id,'email','luuknoordermeer08@gmail.com','role','owner','user_id',actor));
 begin
  perform public.optivio_control(actor,'member_remove',jsonb_build_object('company_id',new_id,'user_id',actor));
  raise exception 'Last owner removal not blocked' using errcode='XX000';
 exception when raise_exception then null;
 end;
 perform public.optivio_control(actor,'record_payment',jsonb_build_object('company_id',new_id,'payment_id',pay_id,'amount_cents',25000,'paid_on',current_date,'reference','rollback test'));
 result:=public.optivio_control(actor,'record_payment',jsonb_build_object('company_id',new_id,'payment_id',pay_id,'amount_cents',25000,'paid_on',current_date,'reference','rollback test'));
 if result->>'duplicate'<>'true' then raise exception 'Duplicate payment not prevented'; end if;
 perform public.optivio_control(actor,'void_payment',jsonb_build_object('company_id',new_id,'payment_id',pay_id));
end $$;
reset role;
set local role authenticated;
do $$
begin
 begin
  perform public.optivio_control('6b7954da-dde6-44db-8cf4-3a78268b0694','dashboard','{}');
  raise exception 'Authenticated role can call private endpoint' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
select 'PASS: admin-only service endpoint, company onboarding, branding, member protection, duplicate payment and correction; rolled back' as result;
