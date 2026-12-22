-- Additive master beneficiary associations; no historical rows are auto-associated.
create table public."foodSupport_beneficiaries" (
 resident text primary key references public."foodSupport_residents"(id) on delete restrict,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid not null
);
create table public."foodSupport_beneficiary_events" (
 id bigint generated always as identity primary key,
 resident text not null references public."foodSupport_beneficiaries"(resident) on delete restrict,
 active boolean not null,
 happened_at timestamptz not null default now(),
 actor uuid not null
);
alter table public."foodSupport_beneficiaries" enable row level security;
alter table public."foodSupport_beneficiary_events" enable row level security;
revoke all on public."foodSupport_beneficiaries",public."foodSupport_beneficiary_events" from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public."foodSupport_api"(op text, k text DEFAULT ''::text, v integer DEFAULT 0, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text; d jsonb; n int; a jsonb; x jsonb; z text; s int; i int; b int;
begin
select a.role into r from public."foodSupport_users" a join auth.users u on u.id=a.id
where a.id=auth.uid() and u.email_confirmed_at is not null and u.deleted_at is null and (a.email is null or a.email=lower(u.email));
if r is null then raise exception 'אין הרשאה'; end if;
if op='role' then return to_jsonb(r); end if;
if op='history' then return (select coalesce(jsonb_agg(id order by id desc),'[]') from public."foodSupport_months" where r='office' or data->>'approved'='true'); end if;
if r='supplier' then raise exception 'פעולה אסורה'; end if;
if r='office' then
if op='beneficiary_status' then
 return jsonb_build_object('active',coalesce((select active from public."foodSupport_beneficiaries" where resident=k),false));
elsif op='beneficiary_list' then
 return (select coalesce(jsonb_agg(q.data),'[]') from (
   select d.data||jsonb_build_object('beneficiary_active',b.active) as data
   from public."foodSupport_beneficiaries" b join public."foodSupport_directory" d on d.id=b.resident
   where (b.active or p->>'include_inactive'='true') and position(lower(k) in lower(d.data::text))>0
   order by d.data->>'full',d.id limit 80
 ) q);
elsif op='beneficiary_set' then
 if jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'מצב שיוך לא תקין'; end if;
 perform id from public."foodSupport_residents" where id=k for update;
 if not found then raise exception 'תושב לא נמצא'; end if;
 if p->>'active'='false' and not exists(select 1 from public."foodSupport_beneficiaries" where resident=k) then return 'true'; end if;
 insert into public."foodSupport_beneficiaries"(resident,active,updated_by)
 values(k,(p->>'active')::boolean,auth.uid())
 on conflict(resident) do update set active=excluded.active,updated_by=excluded.updated_by,updated_at=now()
 where public."foodSupport_beneficiaries".active is distinct from excluded.active;
 if found then
   insert into public."foodSupport_beneficiary_events"(resident,active,actor)
   values(k,(p->>'active')::boolean,auth.uid());
 end if;
 return 'true';
end if;
end if;
if r='office' then
if op='search' then return (select coalesce(jsonb_agg(q.data),'[]') from (select data from public."foodSupport_directory" where position(lower(k) in lower(data::text))>0 order by data->>'full' limit 80) q); end if;
if op='import' then
for x in select value from jsonb_array_elements(p) loop
perform public."foodSupport_resident"(x);
end loop; return 'true'; end if;
end if;
if k !~ '^[0-9]{4}-(0[1-9]|1[0-3])$' then raise exception 'חודש שגוי'; end if;
select data,rev into d,n from public."foodSupport_months" where id=k for update;
if op='read' then
if d is null or (r<>'office' and d->>'approved' is distinct from 'true') then return null; end if;
if r='supplier' then
select coalesce(jsonb_agg(jsonb_build_object('last',j->'last','first',j->'first','id',j->'id','amount',j->'amount','type','D','club','yes','uid',j->'uid')),'[]') into a from jsonb_array_elements(d->'rows') j where j->>'type'='D';
d=jsonb_build_object('rows',a,'approved',true,'extra',d->'extra','holiday',d->'holiday','credit',d->'credit','cards',d->'cards','delivered',d->'delivered');
elsif r='manager' then
select coalesce(jsonb_agg(jsonb_build_object('uid',j->'uid','last',j->'last','first',j->'first','phone',j->'phone','type',j->'type','done',j->'done','sent',j->'sent','amount',j->'amount')),'[]') into a from jsonb_array_elements(d->'rows') j;
d=jsonb_build_object('rows',a,'approved',true,'received',d->'received','messages',d->'messages','extra',d->'extra','holiday',d->'holiday','credit',d->'credit','cards',d->'cards');
end if;
return d||jsonb_build_object('rev',n);
end if;
if coalesce(n,0) is distinct from v then raise exception 'הנתונים השתנו. יש לרענן'; end if;
if op='save' and r='office' then
if d->>'approved'='true' and p->>'approved'='true' and
((select jsonb_agg(j-'sent'-'done'-'distributed') from jsonb_array_elements(d->'rows') j) is distinct from (select jsonb_agg(j-'sent'-'done'-'distributed') from jsonb_array_elements(p->'rows') j) or d->'extra' is distinct from p->'extra' or d->'holiday' is distinct from p->'holiday' or d->'credit' is distinct from p->'credit' or d->'cards' is distinct from p->'cards') then raise exception 'נדרש אישור מחדש'; end if;
if p->>'approved'='true' then
if jsonb_array_length(p->'rows')=0 or exists(select 1 from jsonb_array_elements(p->'rows') j where j->>'id'<>'' group by j->>'id' having count(*)>1) then raise exception 'הזמנה ריקה או כפולה'; end if;
for x in select value from jsonb_array_elements(p->'rows') loop
if coalesce((x->>'amount')::numeric,0)<=0 or coalesce(trim(x->>'last'),'')='' or coalesce(trim(x->>'first'),'')='' then raise exception 'פרטים חסרים'; end if;
if x->>'type'='D' then
z=x->>'id';
if x->>'club' is distinct from 'yes' or coalesce(z,'') !~ '^[0-9]{9}$' or z='000000000' then raise exception 'חסר אימות יש או זיהוי'; end if;
s=0; for i in 1..9 loop b=substr(z,i,1)::int*(2-i%2); s=s+b/10+b%10; end loop;
if s%10<>0 then raise exception 'תעודת זהות שגויה'; end if;
end if; end loop;
end if;
d=p-'rev';
elsif d->>'approved'='true' and op='deliver' and r='supplier' then d=d||'{"delivered":true}';
elsif d->>'approved'='true' and op='message' and r in ('office','manager') and p->>'type' in ('D','P') then
a='[]';
for x in select value from jsonb_array_elements(d->'rows') loop
if x->>'type'=p->>'type' and p->'ids' ? (x->>'uid') and coalesce(x->>'phone','')<>'' and
(case when x->>'type'='D' then x->>'done' else d->>'received' end)='true' then x=x||'{"sent":true}'; end if;
a=a||jsonb_build_array(x); end loop;
d=d||jsonb_build_object('rows',a,'messages',coalesce(d->'messages','{}')||jsonb_build_object(p->>'type',p->>'body'));
elsif d->>'approved'='true' and op='confirm' and r in ('supplier','office') then
a='[]';
for x in select value from jsonb_array_elements(d->'rows') loop
z=p->(x->>'uid')->>'code';
if x->>'type'='D' and length(trim(z))>0 and coalesce((p->(x->>'uid')->>'amount')::numeric,(x->>'amount')::numeric)=(x->>'amount')::numeric then
insert into public."foodSupport_codes" values(k,x->>'uid',z) on conflict(period,person) do update set secret=excluded.secret;
x=x||'{"done":true}'; end if;
a=a||jsonb_build_array(x); end loop;
d=d||jsonb_build_object('rows',a);
elsif op='code' and r='office' then return (select to_jsonb(secret) from public."foodSupport_codes" where period=k and person=p->>'uid');
else raise exception 'פעולה אסורה'; end if;
if n is null then insert into public."foodSupport_months" values(k,1,d,auth.uid(),now());
else update public."foodSupport_months" set data=d,rev=n+1,editor=auth.uid(),updated=now() where id=k; end if;
return 'true'; end $function$;
