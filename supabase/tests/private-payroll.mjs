import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const admin = '00000000-0000-0000-0000-000000000001'
const worker = '00000000-0000-0000-0000-000000000002'
const other = '00000000-0000-0000-0000-000000000003'
const doc = '00000000-0000-0000-0000-000000000004'
const doc2 = '00000000-0000-0000-0000-000000000005'
const path = `${worker}/${doc}.pdf`
const migration = await readFile(
  new URL('../migrations/20261221234359_private_payroll.sql', import.meta.url),
  'utf8',
)
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
    create table public.team_members(id uuid primary key, role text, deleted_at timestamptz);
    create function public.is_team_member() returns boolean language sql stable security definer as $$ select exists(select 1 from public.team_members where id=auth.uid() and deleted_at is null) $$;
    create function public.can_use_mcp_full_catalog() returns boolean language sql stable security definer as $$ select exists(select 1 from public.team_members where id=auth.uid() and deleted_at is null and role in ('owner','admin')) and current_setting('app.aal',true)='aal2' $$;
    create function public.has_permission(p text) returns boolean language sql stable security definer as $$ select exists(select 1 from public.team_members where id=auth.uid() and deleted_at is null and role in ('owner','admin','accountant')) and p='finance.read' $$;
    create table public.expenses(id uuid primary key default gen_random_uuid(), vendor text, description text, category text, status text, recurrence text, expense_date date, due_date date, currency text, subtotal numeric, tax_rate numeric, tax_amount numeric, total numeric, payment_source text, created_by uuid, deleted_at timestamptz, project_id uuid);
    create table public.notifications(id uuid primary key default gen_random_uuid(),recipient_id uuid, actor_id uuid,event_type text,entity_type text,entity_id uuid,body text,link text);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema auth,storage to authenticated,anon;
    grant select,insert,delete on storage.objects to authenticated;
    insert into public.team_members values ('${admin}','owner',null),('${worker}','member',null),('${other}','member',null);
  `)
  await db.exec(migration)
  await db.exec(
    await readFile(
      new URL('../migrations/20261222002005_payroll_bank_self_service.sql', import.meta.url),
      'utf8',
    ),
  )
  const login = async (id, aal = 'aal2') =>
    db.exec(`reset role; set app.uid='${id}'; set app.aal='${aal}'; set role authenticated`)
  await login(admin)
  await db.exec(
    `insert into public.payroll_terms(member_id,effective_month,gross_monthly,net_monthly,employer_cost_monthly,changed_by) values ('${worker}','2026-12-01',1000,800,null,'${admin}'),('${other}','2026-12-01',1000,800,null,'${admin}'),('${worker}','2027-02-01',1200,1000,1400,'${admin}')`,
  )
  const projection = () => db.query("select * from public.payroll_financial_months('2026-12-01',3)")
  let rows = (await projection()).rows
  assert.equal(Number(rows[0].planned_gross), 2000)
  assert.equal(Number(rows[0].planned_net), 1600)
  assert.equal(Number(rows[0].pending_cost_floor), 2000)
  assert.equal(Number(rows[2].planned_cost_floor), 2400)
  await db.exec(
    `insert into storage.objects(bucket_id,name) values ('private-payroll','${path}'),('private-payroll','${worker}/${doc2}.pdf')`,
  )
  await db.query("select public.publish_payroll_document($1,$2,'2026-12-01',1000,800,1250,null)", [
    doc,
    worker,
  ])
  rows = (await projection()).rows
  assert.equal(Number(rows[0].recorded_cost), 1250)
  assert.equal(Number(rows[0].pending_cost_floor), 1000)
  await assert.rejects(
    db.query("select public.publish_payroll_document($1,$2,'2026-12-01',1000,800,1250,null)", [
      doc2,
      worker,
    ]),
  )
  await db.exec('reset role')
  assert.equal((await db.query('select * from public.expenses')).rows.length, 1)
  assert.equal((await db.query('select * from public.notifications')).rows.length, 1)
  await login(worker, 'aal1')
  assert.equal((await db.query('select * from public.payroll_terms')).rows.length, 2)
  assert.equal((await db.query('select * from public.payroll_documents')).rows.length, 1)
  assert.deepEqual((await db.query('select name from storage.objects')).rows, [{ name: path }])
  await assert.rejects(projection())
  await assert.rejects(
    db.exec(
      `insert into public.payroll_terms(member_id,effective_month,gross_monthly,changed_by) values ('${worker}','2028-01-01',9999,'${worker}')`,
    ),
  )
  // Self-service is limited to the caller's own account and records the real actor.
  const bank = (member, iban, actor) =>
    db.query(
      'insert into public.payroll_bank_accounts(member_id,iban,changed_by) values ($1,$2,$3) on conflict (member_id) do update set iban=excluded.iban,changed_by=excluded.changed_by returning iban',
      [member, iban, actor],
    )
  const iban1 = 'ES9121000418450200051332'
  const iban2 = 'GB82WEST12345698765432'
  assert.equal((await bank(worker, iban1, worker)).rows[0].iban, iban1)
  assert.equal((await bank(worker, iban2, worker)).rows[0].iban, iban2)
  await assert.rejects(bank(other, iban1, worker))
  await assert.rejects(bank(worker, iban1, admin))
  await assert.rejects(
    db.query('update public.payroll_bank_accounts set member_id=$1 where member_id=$2', [
      other,
      worker,
    ]),
  )
  await login(other)
  assert.deepEqual((await db.query('select iban from public.payroll_bank_accounts')).rows, [])
  assert.equal(
    (
      await db.query(
        'update public.payroll_bank_accounts set iban=$1 where member_id=$2 returning iban',
        [iban1, worker],
      )
    ).rows.length,
    0,
  )
  await login(admin, 'aal1')
  await assert.rejects(bank(worker, iban1, admin))
  await login(admin)
  assert.equal((await bank(worker, iban1, admin)).rows[0].iban, iban1)
  assert.equal(
    (
      await db.query('select changed_by from public.payroll_bank_accounts where member_id=$1', [
        worker,
      ])
    ).rows[0].changed_by,
    admin,
  )
  await login(other)
  assert.equal((await db.query('select * from public.payroll_documents')).rows.length, 0)
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
  await login(admin, 'aal1')
  assert.equal((await db.query('select * from public.payroll_documents')).rows.length, 0)
  await assert.rejects(
    db.query("select public.publish_payroll_document($1,$2,'2027-01-01',1000,800,1250,null)", [
      doc2,
      worker,
    ]),
  )
  await login(admin)
  const deleted = await db.query('delete from storage.objects where name=$1 returning name', [path])
  assert.equal(deleted.rows.length, 0)
  console.log(
    'Payroll SQL: access isolation, monthly plans, expense de-duplication, notifications and immutable published files verified.',
  )
} finally {
  await db.close()
}
