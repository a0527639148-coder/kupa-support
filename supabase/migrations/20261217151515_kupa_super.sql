create table bartler.elevated(
 email text primary key, level text not null check(level in ('sudo','super')), user_id uuid unique references auth.users(id) on delete cascade
);
alter table bartler.elevated enable row level security;
revoke all on bartler.elevated from public,anon,authenticated;
create or replace function bartler.staff() returns text language sql stable security definer set search_path='' as $$
 select case when a.role='office' and exists(select from bartler.elevated e where e.user_id=u.id and e.email=lower(u.email))
 then 'manager' else a.role end from public."foodSupport_users" a join auth.users u on u.id=a.id
 where a.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
 and (a.email is null or a.email=lower(u.email)) and a.role in ('office','manager')
$$;
create or replace function public.kupa_access() returns text language plpgsql security definer set search_path='' as $$
declare addr text; usr uuid:=auth.uid();
begin
 select lower(email) into strict addr from auth.users where id=usr and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false);
 insert into public."foodSupport_users"(id,role,email)
 select usr,staff_role,email from bartler.invites where email=addr on conflict do nothing;
 update bartler.elevated set user_id=usr where email=addr and user_id is null
 and exists(select from bartler.invites where email=addr and staff_role='office')
 and exists(select from public."foodSupport_users" where id=usr and email=addr and role='office');
 delete from bartler.invites where email=addr and exists(select 1 from public."foodSupport_users" where id=usr and email=addr);
 return public."foodSupport_api"('role') #>> '{}';
end $$;
revoke all on function public.kupa_access() from public,anon;
grant execute on function public.kupa_access() to authenticated;
