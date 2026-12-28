do $patch$
declare source text;
begin
 source:=pg_get_functiondef('optivio_control_private.dispatch(uuid,text,jsonb)'::regprocedure);
 if (length(source)-length(replace(source,$old$i.provider='gmail'$old$,'')))/length($old$i.provider='gmail'$old$)<>2 then raise exception 'Unexpected control dispatch version';end if;
 execute replace(source,$old$i.provider='gmail'$old$,$new$i.provider in ('google','gmail')$new$);
end $patch$;
