import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const db = new PGlite();
const uid = "10000000-0000-4000-8000-000000000001";
await db.exec(`create schema auth; create schema storage; create role anon; create role authenticated;
create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;
create table auth.users(id uuid,email text,email_confirmed_at timestamptz,deleted_at timestamptz,raw_user_meta_data jsonb);
insert into auth.users values('${uid}','test',now(),null,'{}');
create table public."foodSupport_users"(id uuid,role text,email text);
insert into "foodSupport_users" values('${uid}','office','test');
create table "foodSupport_months"(id text primary key, rev int,data jsonb,editor uuid);
insert into "foodSupport_months" values('5787-05',1,'{}',null);
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(name text primary key,bucket_id text,created_at timestamptz default now(),owner_id text default '${uid}',metadata jsonb default '{"size":55}');
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant all on storage.objects to authenticated;`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261217145945_bartler_receipts.sql",
    "utf8",
  ),
);
const role = (r) =>
  db.exec(
    `reset role; update "foodSupport_users" set role='${r}';set role authenticated`,
  );
await role("office");
const call = async (op = "read", seq = null, path = null, why = null) =>
  (
    await db.query(
      "select bartler_month('5787-05',$1,$2,1,$3,'test.xlsx',$4) result",
      [op, seq, path, why],
    )
  ).rows[0].result;
const edit = () =>
  db.exec(
    `reset role;update "foodSupport_months" set data='{"approved":true}'`,
  );
assert.equal((await call()).status, "preparing");
await assert.rejects(call("loaded", 0));
await edit();
await role("office");
assert.equal((await call()).status, "ready");
await call("loaded", 0);
await assert.rejects(call("close", 1));
const put = async (seq) => {
  const path = "5787-05/" + uid + "/" + crypto.randomUUID() + ".xlsx";
  await db.query(
    "insert into storage.objects(name,bucket_id) values($1,'bartler-receipts')",
    [path],
  );
  await call("upload", seq, path);
  return path;
};
const a = await put(1),
  b = await put(2);
await assert.rejects(call("close", 2, a));
await assert.rejects(call("close", 3, a));
await call("close", 3, b);
assert.equal((await call()).status, "closed");
await assert.rejects(edit(), /החודש סגור/);
await role("office");
await assert.rejects(call("reopen", 4, null, "test"));
await role("supplier");
await assert.rejects(call());
assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
await role("manager");
assert.equal((await db.query("select * from storage.objects")).rows.length, 2);
assert.equal((await db.query("delete from storage.objects")).affectedRows, 0);
await assert.rejects(call("reopen", 4, null, "  "));
await call("reopen", 4, null, "תיקון");
assert.equal((await call()).events[0].reason, "תיקון");
await assert.rejects(call("close", 5, b));
await call("loaded", 5);
await edit();
assert.equal((await call()).status, "ready");
console.log("PostgreSQL workflow and RLS passed");
await db.close();
