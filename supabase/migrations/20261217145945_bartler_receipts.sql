insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('bartler-receipts','bartler-receipts',false,10485760,array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

create schema bartler;
revoke all on schema bartler from public, anon, authenticated;
create table bartler.events(
 seq bigint generated always as identity primary key,
 period text not null references public."foodSupport_months"(id),
 action text not null check(action in ('loaded','upload','close','reopen','reset')),
 actor uuid not null, username text not null, happened timestamptz not null default clock_timestamp(),
 filename text, path text, reason text, revision integer not null
);
create unique index receipt_path on bartler.events(path) where action='upload';
create index receipt_month on bartler.events(period,seq desc);
alter table bartler.events enable row level security;

create function bartler.staff() returns text language sql stable security definer set search_path='' as $$
 select a.role from public."foodSupport_users" a join auth.users u on u.id=a.id
 where a.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null
 and (a.email is null or a.email=lower(u.email)) and a.role in ('office','manager')
$$;
create function bartler.allowed(object_name text, writing boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select bartler.staff() is not null and case when writing then
 object_name ~ ('^[0-9]{4}-(0[1-9]|1[0-3])/'||auth.uid()::text||'/[0-9a-f-]{36}[.]xlsx$')
 and (select action from bartler.events where period=split_part(object_name,'/',1) order by seq desc limit 1) in ('loaded','upload')
 else split_part(object_name,'/',2)=auth.uid()::text or exists(select from bartler.events where path=object_name and action='upload') end
$$;
revoke all on function bartler.allowed(text,boolean) from public;
grant execute on function bartler.allowed(text,boolean) to authenticated;
create policy bartler_insert on storage.objects for insert to authenticated
 with check(bucket_id='bartler-receipts' and bartler.allowed(name,true));
create policy bartler_read on storage.objects for select to authenticated
 using(bucket_id='bartler-receipts' and bartler.allowed(name,false));

create function bartler.guard() returns trigger language plpgsql security definer set search_path='' as $$
declare last_action text;
begin
 select action into last_action from bartler.events where period=old.id order by seq desc limit 1;
 if last_action='close' then raise exception 'החודש סגור'; end if;
 if tg_op='DELETE' then return old; end if;
 if last_action in ('loaded','upload') then
  insert into bartler.events(period,action,actor,username,revision)
  values(old.id,'reset',coalesce(auth.uid(),new.editor),coalesce((select email from auth.users where id=auth.uid()),'system'),new.rev);
 end if;
 return new;
end $$;
create trigger protect_bartler_month before update or delete on public."foodSupport_months"
 for each row execute function bartler.guard();

create function public.bartler_month(k text, op text default 'read', expected bigint default null,
 version integer default null, file_path text default null, original text default null, why text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 staff_role text := bartler.staff(); who text; m public."foodSupport_months"%rowtype;
 e bartler.events%rowtype; uploaded timestamptz; state text;
begin
 if staff_role is null then raise exception 'אין הרשאה'; end if;
 select coalesce(nullif(trim(raw_user_meta_data->>'full_name'),''),email,id::text)
 into who from auth.users where id=auth.uid();
 select * into strict m from public."foodSupport_months" where id=k for update;
 select * into e from bartler.events where period=k order by seq desc limit 1;
 state:=case when e.action='close' then 'closed' when e.action in ('loaded','upload') then 'waiting'
 when m.data->>'approved'='true' then 'ready' else 'preparing' end;
 if op='read' then
  return jsonb_build_object('status',state,'version',m.rev,'expected',coalesce(e.seq,0),'role',staff_role,
   'events',coalesce((select jsonb_agg(to_jsonb(t) order by seq desc) from bartler.events t where period=k),'[]'));
 end if;
 if expected is distinct from coalesce(e.seq,0) or version is distinct from m.rev then raise exception 'יש לרענן את החודש'; end if;
 if op='loaded' and state='ready' then file_path:=null;
 elsif op='upload' and state='waiting' then
  if original is null or length(original)>255 or original !~* '^.+[.]xlsx$' or original ~ '[[:cntrl:]/\\]' or
     bartler.allowed(file_path,true) is not true then raise exception 'קובץ לא תקין'; end if;
  select created_at into strict uploaded from storage.objects where bucket_id='bartler-receipts'
   and name=file_path and owner_id=auth.uid()::text and (metadata->>'size')::bigint between 1 and 10485760
   and created_at >= (select max(happened) from bartler.events where period=k and action='loaded');
 elsif op='close' and e.action='upload' and file_path=e.path and exists(
  select from storage.objects where bucket_id='bartler-receipts' and name=e.path) then null;
 elsif op='reopen' and state='closed' and staff_role='manager' and length(trim(why)) between 1 and 500 and why ~ '[^[:space:]]' then file_path:=null;
 else raise exception 'הפעולה אינה מותרת'; end if;
 insert into bartler.events(period,action,actor,username,revision,filename,path,reason,happened)
 values(k,op,auth.uid(),who,m.rev,case when op='upload' then original end,file_path,
 case when op='reopen' then trim(why) end,coalesce(uploaded,clock_timestamp()));
 return 'true'::jsonb;
end $$;
revoke all on function public.bartler_month(text,text,bigint,integer,text,text,text) from public,anon;
grant execute on function public.bartler_month(text,text,bigint,integer,text,text,text) to authenticated;
