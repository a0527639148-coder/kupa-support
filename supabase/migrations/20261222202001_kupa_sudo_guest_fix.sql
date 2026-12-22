do $$ declare definition text; begin
select pg_get_functiondef('public.kupa_users_admin(text,jsonb)'::regprocedure) into definition;
definition:=replace(definition,'onoff and (wr=''office'' or (d=''office'' and wr is distinct from ''seller''))','onoff and (coalesce(wr=''office'',false) or (d=''office'' and wr is distinct from ''seller''))');
definition:=replace(definition,'or d not in (','or d is null or d not in (');
execute definition;
end $$;