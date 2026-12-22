alter table public.kupa_activation add column if not exists enabled boolean not null default true;
alter table public.kupa_activation add column if not exists sudo boolean not null default false;
update public.kupa_activation set sudo=true where username='יעקב';
create or replace function public.kupa_users_admin(p_operation text,p_user jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.kupa_activation%rowtype; n text; d text; cr text; wr text; code text; pw text; onoff boolean; clrole text; h text;
begin
 if not exists(select 1 from public.kupa_activation k join auth.users u on u.email=k.login_id::text||'@kupa.invalid' where u.id=auth.uid() and k.sudo and k.enabled and u.deleted_at is null and u.email_confirmed_at is not null) then raise exception 'אין הרשאת מנהל־על'; end if;
 if p_operation='list' then return (select coalesce(jsonb_agg(jsonb_build_object('username',username,'user_code',user_code,'default_access',default_access,'clothing_role',clothing_role,'wine_role',wine_role,'enabled',enabled,'sudo',sudo) order by username),'[]'::jsonb) from public.kupa_activation where username<>'ברטלר'); end if;
 if p_operation<>'save' then raise exception 'פעולה לא מוכרת'; end if;
 n:=replace(trim(coalesce(p_user->>'username','')),' ','_'); d:=p_user->>'default_access'; cr:=nullif(p_user->>'clothing_role',''); wr:=nullif(p_user->>'wine_role',''); code:=p_user->>'user_code';pw:=nullif(p_user->>'password','');onoff:=coalesce((p_user->>'enabled')::boolean,true);
 if n='' or length(n)>80 or n='ברטלר' or d not in ('none','guest','office') or code is null or code !~ '^[0-9]{1,12}$' or (cr is not null and cr not in ('worker','manager','super_admin')) or (wr is not null and wr not in ('seller','office')) then raise exception 'פרטי משתמש לא תקינים';end if;
 if n in ('יעקב','פרוש') and (not onoff or d<>'office' or (cr is not null and cr<>'super_admin')) then raise exception 'משתמש מנהל מוגן'; end if;
 select * into a from public.kupa_activation where username=n;
 if pw is not null then if length(pw)<8 or length(pw)>128 then raise exception 'סיסמה צריכה להכיל לפחות 8 תווים';end if;h:=extensions.crypt(pw,extensions.gen_salt('bf',10));else h:=a.password_hash;end if;
 if onoff and (d='office' or cr is not null or wr is not null) and h is null then raise exception 'נדרשת סיסמה';end if;
 insert into public.kupa_activation(username,user_code,default_access,clothing_role,wine_role,wine_access,enabled,password_hash)
 values(n,code,d,cr,wr,onoff and (wr='office' or (d='office' and wr is distinct from 'seller')),onoff,h)
 on conflict(username) do update set user_code=excluded.user_code,default_access=excluded.default_access,clothing_role=excluded.clothing_role,wine_role=excluded.wine_role,wine_access=excluded.wine_access,enabled=excluded.enabled,password_hash=excluded.password_hash;
 if onoff and (d='office' or cr is not null) then
  clrole:=case when n in ('יעקב','פרוש') then 'super_admin' else coalesce(cr,'manager') end;
  insert into public.clothes_users(username,display_name,role,active,password_hash) values(n,replace(n,'_',' '),clrole,true,h) on conflict(username) do update set role=excluded.role,active=true,password_hash=excluded.password_hash;
 else update public.clothes_users set active=false where username=n;end if;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.kupa_users_admin(text,jsonb) from public,anon,authenticated;
grant execute on function public.kupa_users_admin(text,jsonb) to authenticated;
-- Central disable checked before credential validation, preserving prior logic.
do $$ declare definition text; begin
 select pg_get_functiondef('public.kupa_check_central_login(text,text,text)'::regprocedure) into definition;
 definition:=replace(definition,'if p_app not in','if not a.enabled then return jsonb_build_object(''managed'',true,''ok'',false); end if; if p_app not in');
 execute definition;
end $$;
-- Central office users are provisioned from their assigned role without a separate invite.
do $$ declare definition text; begin
 select pg_get_functiondef('public.kupa_access()'::regprocedure) into definition;
 definition:=replace(definition,' if exists(select 1 from public.kupa_activation where login_id::text||''@kupa.invalid''=addr) then',' if exists(select 1 from public.kupa_activation where login_id::text||''@kupa.invalid''=addr and password_hash is not null and enabled and default_access=''office'') then insert into public."foodSupport_users"(id,role,email) values(usr,''office'',addr) on conflict(id) do update set role=''office''; end if; if exists(select 1 from public.kupa_activation where login_id::text||''@kupa.invalid''=addr) then');
 execute definition;
end $$;
do $$ declare definition text; begin
 select pg_get_functiondef('public."foodSupport_api"(text,text,integer,jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'if r is null then raise exception','if exists(select 1 from public.kupa_activation k join auth.users u on u.email=k.login_id::text||''@kupa.invalid'' where u.id=auth.uid() and k.password_hash is not null and (not k.enabled or k.default_access<>''office'')) then raise exception ''אין הרשאה''; end if; if r is null then raise exception');
 execute definition;
end $$;