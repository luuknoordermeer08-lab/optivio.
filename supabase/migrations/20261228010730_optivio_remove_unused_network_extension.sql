do $$ begin
 if exists(select 1 from net.http_request_queue) or exists(select 1 from net._http_response) or exists(select 1 from cron.job where jobname='optivio-auto-gmail') then raise exception 'Network extension in use; leave intact';end if;
end $$;
drop extension pg_net;
