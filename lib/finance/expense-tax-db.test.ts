// @vitest-environment node
import { readFileSync } from 'node:fs'

import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table expenses (
      id uuid default gen_random_uuid(), version int default 1, created_at timestamptz default now(), deleted_at timestamptz,
      vendor text, vendor_nif text, description text, category text, status text, recurrence text, expense_date date, due_date date,
      subtotal numeric(12,2) not null, tax_rate numeric(5,2) not null, tax_amount numeric(12,2) not null, total numeric(12,2) not null,
      currency text, invoice_reference text, notes text, project_id uuid, payment_source text, paid_by_member_id uuid, created_by uuid
    );
    create table attachments(id uuid, name text, mime_type text, size_bytes int, storage_path text, uploaded_by uuid, expense_id uuid);
    create table activity_log(entity_type text, entity_id uuid, action text, actor_id uuid, details jsonb);
  `)
  for (const migration of [
    '20261220214540_mcp_expense_invoice_import',
    '20261223170649_expense_vat_breakdown',
    '20261223174710_mcp_expense_tax_lines',
    '20261228092138_expense_declared_vat_rounding',
  ]) {
    await db.exec(readFileSync(`supabase/migrations/${migration}.sql`, 'utf8'))
  }
}, 20_000)

beforeEach(async () => {
  // Share the PostgreSQL engine/schema, never invoice, attachment or audit rows.
  await db.exec('truncate expenses, attachments, activity_log')
})

afterAll(async () => {
  await db?.close()
})

it('validates the persisted breakdown and keeps legacy expenses compatible', async () => {
  await db.exec(`insert into expenses (subtotal, tax_rate, tax_amount, total, tax_breakdown, vat_deductible_percent)
    values (100, 21, 21, 121, null, 100)`)
  await db.exec(`insert into expenses (subtotal, tax_rate, tax_amount, total, tax_breakdown, vat_deductible_percent)
    values (125, 0, 15.25, 140.25, '[{"base":100,"rate":10},{"base":25,"rate":21}]', 0)`)
  await expect(
    db.exec('update expenses set total=0 where tax_breakdown is not null'),
  ).rejects.toMatchObject({ code: '23514' })
  await expect(
    db.exec("update expenses set tax_breakdown='{}' where tax_breakdown is not null"),
  ).rejects.toMatchObject({ code: '23514' })
  expect((await db.query('select count(*)::int as count from expenses')).rows).toEqual([
    { count: 2 },
  ])
})

it('imports invoice and attachment atomically with non-deductible VAT lines', async () => {
  const fields = {
    vendor: 'Synthetic',
    subtotal: 125,
    tax_rate: 0,
    tax_amount: 23.5,
    total: 148.5,
    tax_breakdown: [
      { description: 'Material', base: 100, rate: 21 },
      { base: 25, rate: 10 },
    ],
    vat_deductible_percent: 0,
  }
  const actor = '00000000-0000-4000-8000-000000000001'
  const attachment = { id: '00000000-0000-4000-8000-000000000002', name: 'synthetic.pdf' }
  const query = 'select mcp_import_expense_invoice($1::uuid, $2, $3::jsonb, $4::jsonb) as result'
  const args = [actor, 'a'.repeat(64), JSON.stringify(fields), JSON.stringify(attachment)]
  const result = await db.query(query, args)
  expect(result.rows).toMatchObject([{ result: { status: 'created_pending_review' } }])
  expect(
    (
      await db.query(
        'select tax_breakdown, vat_deductible_percent::int as deductible from expenses',
      )
    ).rows,
  ).toEqual([{ tax_breakdown: fields.tax_breakdown, deductible: 0 }])
  expect((await db.query(query, args)).rows).toMatchObject([{ result: { status: 'duplicate' } }])
  expect((await db.query('select count(*)::int as count from attachments')).rows).toEqual([
    { count: 1 },
  ])
})

it('keeps printed VAT totals exact while enforcing the one-cent bound', async () => {
  await db.exec(`insert into expenses (subtotal,tax_rate,tax_amount,total,tax_breakdown)
    values (8.26,21,1.74,10,'[{"base":8.26,"rate":21,"tax_amount":1.74}]')`)
  expect(
    (await db.query('select subtotal::float, tax_amount::float, total::float from expenses')).rows,
  ).toEqual([{ subtotal: 8.26, tax_amount: 1.74, total: 10 }])
  for (const q of [
    `update expenses set tax_amount=1.75,total=10.01,tax_breakdown='[{"base":8.26,"rate":21,"tax_amount":1.75}]'`,
    `update expenses set tax_amount=0.01,total=8.27,tax_rate=0,tax_breakdown='[{"base":8.26,"rate":0,"tax_amount":0.01}]'`,
    `update expenses set tax_breakdown='[{"base":8.26,"rate":21,"tax_amount":"1.74"}]'`,
    `update expenses set total=9.99`,
  ]) {
    await expect(db.exec(q)).rejects.toMatchObject({ code: '23514' })
  }
})
