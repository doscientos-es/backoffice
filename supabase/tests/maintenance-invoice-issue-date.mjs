// Local PGlite test: synthetic invoices, no fiscal service or customer data.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { PGlite } = await import(process.env.PGLITE_MODULE_PATH)
const db = new PGlite()
await db.exec(`
  create table public.invoices (
    id uuid primary key default gen_random_uuid(), subscription_id uuid,
    issue_date date not null default current_date, operation_date date,
    subscription_period_start date,
    number int, status text not null default 'draft', issued_at timestamptz
  );
  create table public.verifactu_ledger (
    id uuid primary key default gen_random_uuid(), invoice_id uuid references public.invoices,
    issue_date date, generated_local text, payload jsonb
  );
  create function public.issue_invoice_with_verifactu_outbox_base(p_invoice_id uuid, p_software jsonb)
  returns table(ledger_id uuid, outbox_id uuid) language plpgsql as $$
  declare
    v_generated_at timestamptz := clock_timestamp();
    v_generated_at_local text;
    v_invoice public.invoices%rowtype;
  begin
    select l.id into ledger_id from public.verifactu_ledger l where l.invoice_id=p_invoice_id;
    if found then return next; return; end if;
    select * into strict v_invoice from public.invoices where id=p_invoice_id for update;
    if v_invoice.status <> 'draft' then raise exception 'not a draft'; end if;
    if coalesce(p_software->>'reject', '') = 'yes' then raise exception 'preflight rejected'; end if;
    perform set_config('TimeZone', 'Europe/Madrid', true);
    v_generated_at_local := to_char(v_generated_at, 'YYYY-MM-DD"T"HH24:MI:SSTZH:TZM');
    update public.invoices set status = 'issued', issued_at = v_generated_at,
      number = 40 where id = p_invoice_id;
    insert into public.verifactu_ledger(invoice_id, issue_date, generated_local, payload)
    values (p_invoice_id, v_invoice.issue_date, v_generated_at_local, jsonb_build_object(
      'operationDate', v_invoice.issue_date, 'issueDate', v_invoice.issue_date))
    returning id into ledger_id;
    return next;
  end;
  $$;
`)

const sub = '00000000-0000-4000-8000-000000000001'
const insert = async (subscription, status = 'draft', number = null) =>
  (
    await db.query(
      `insert into public.invoices(subscription_id, status, number, issue_date,
      subscription_period_start, operation_date)
     values ($1,$2,$3,'2025-11-02','2025-11-01','2025-11-30') returning id`,
      [subscription, status, number],
    )
  ).rows[0].id
const issued = await insert(sub, 'issued', 39)
const pending = await insert(sub)
const manual = await insert(null)
const ledger = await db.query(
  "insert into public.verifactu_ledger(invoice_id,issue_date) values ($1,'2025-11-02') returning id",
  [issued],
)
await db.exec(
  await readFile(
    new URL('../migrations/20261209142000_maintenance_invoice_issue_date.sql', import.meta.url),
    'utf8',
  ),
)
const get = async (id) =>
  (
    await db.query(
      `select issue_date::text, operation_date::text, subscription_period_start::text,
    status, number, (issued_at at time zone 'Europe/Madrid')::date::text as madrid_day
   from public.invoices where id=$1`,
      [id],
    )
  ).rows[0]

assert.equal((await get(pending)).issue_date, null)
assert.equal((await get(issued)).issue_date, '2025-11-02')
assert.equal((await get(manual)).issue_date, '2025-11-02')

const future = await insert(sub)
assert.equal((await get(future)).issue_date, null)
await db.query("update public.invoices set issue_date='2025-10-10' where id=$1", [future])
assert.equal((await get(future)).issue_date, null)
await assert.rejects(
  db.query(
    'select * from public.issue_invoice_with_verifactu_outbox_base($1, \'{"reject":"yes"}\')',
    [future],
  ),
  /preflight rejected/,
)
assert.equal((await get(future)).status, 'draft')
assert.equal((await get(future)).number, null)

const issue = (id) =>
  db.query("select * from public.issue_invoice_with_verifactu_outbox_base($1, '{}')", [id])
const first = await issue(pending)
const row = await get(pending)
assert.equal(row.issue_date, row.madrid_day)
assert.equal(row.subscription_period_start, '2025-11-01')
assert.equal(row.operation_date, '2025-11-30')
const snapshot = (
  await db.query(
    'select issue_date::text, generated_local, payload from public.verifactu_ledger where invoice_id=$1',
    [pending],
  )
).rows[0]
assert.equal(snapshot.issue_date, row.issue_date)
assert.equal(snapshot.generated_local.slice(0, 10), row.issue_date)
assert.equal(snapshot.payload.issueDate, row.issue_date)
assert.equal(snapshot.payload.operationDate, '2025-11-30')
assert.deepEqual((await issue(pending)).rows, first.rows)
assert.equal((await issue(issued)).rows[0].ledger_id, ledger.rows[0].id)
assert.equal((await get(issued)).issue_date, '2025-11-02')
await issue(manual)
assert.equal((await get(manual)).issue_date, '2025-11-02')
await db.close()
console.log('Maintenance drafts, fiscal date, operation date and idempotent retries verified')
