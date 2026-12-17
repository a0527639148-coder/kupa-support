create table public.kupa_activation(
 username text primary key,
 activation_code text unique default left(replace(gen_random_uuid()::text,'-',''),16),
 login_id uuid unique not null default gen_random_uuid(),
 activated_at timestamptz
);
alter table public.kupa_activation enable row level security;
revoke all on public.kupa_activation from public,anon,authenticated;
grant select,update on public.kupa_activation to service_role;
create or replace function public.kupa_access() returns text language plpgsql security definer set search_path='' as $$
declare addr text; usr uuid:=auth.uid();
begin
 select lower(email) into strict addr from auth.users where id=usr and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false);
 if exists(select 1 from public.kupa_activation where login_id::text||'@kupa.invalid'=addr) then
 insert into public."foodSupport_users"(id,role,email)
 select usr,staff_role,email from bartler.invites where email=addr on conflict do nothing;
 update bartler.elevated set user_id=usr where email=addr and user_id is null and exists(select from public."foodSupport_users" where id=usr and email=addr and role='office');
 delete from bartler.invites where email=addr and exists(select from public."foodSupport_users" where id=usr and email=addr);
 update public.kupa_activation set activation_code=null,activated_at=now() where login_id::text||'@kupa.invalid'=addr and activation_code is not null;
 end if;
 return public."foodSupport_api"('role') #>> '{}';
end $$;
