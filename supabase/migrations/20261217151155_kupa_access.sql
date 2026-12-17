create table bartler.invites(
 email text primary key check(email=lower(email)),
 staff_role text not null check(staff_role in ('manager','office'))
);
alter table bartler.invites enable row level security;
revoke all on bartler.invites from public, anon, authenticated;
create function public.kupa_access() returns text language plpgsql security definer set search_path='' as $$
declare addr text; usr uuid:=auth.uid();
begin
 select lower(email) into strict addr from auth.users where id=usr and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false);
 insert into public."foodSupport_users"(id,role,email)
 select usr,staff_role,email from bartler.invites where email=addr on conflict do nothing;
 delete from bartler.invites where email=addr and exists(select 1 from public."foodSupport_users" where id=usr and email=addr);
 return public."foodSupport_api"('role') #>> '{}';
end $$;
revoke all on function public.kupa_access() from public,anon;
grant execute on function public.kupa_access() to authenticated;
