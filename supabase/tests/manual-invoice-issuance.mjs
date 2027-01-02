import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { PGlite } from '@electric-sql/pglite'

test('ordinary drafts can be issued once, with consecutive numbers and no VERI*FACTU records', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create type public.invoice_status as enum ('draft','issued','paid','overdue','cancelled','rectified');
      create table public.clients (id uuid primary key, deleted_at timestamptz, name text, nif text,
        billing_address_street text, billing_address_zip text, billing_address_city text,
        billing_address_province text, billing_address_country text);
      create table public.settings (id int, company_name text, company_nif text, company_address text);
      create table public.invoices (id uuid primary key, client_id uuid, series text, number int,
        status public.invoice_status default 'draft', invoice_type text default 'F1',
        is_rectification boolean default false, deleted_at timestamptz, issued_at timestamptz,
        issue_date date, operation_date date, updated_at timestamptz, paid_at timestamptz,
        total numeric default 121, verifactu_status text default 'pending', client_name text,
        client_nif text, client_address_street text, client_address_zip text, client_address_city text,
        client_address_province text, client_address_country text, unique (series,number));
      create table public.invoice_items (invoice_id uuid, description text);
      create table public.invoice_payments (invoice_id uuid, amount numeric, status text, confirmed_at timestamptz);
      create table public.verifactu_ledger (invoice_id uuid);
      create table public.verifactu_outbox (invoice_id uuid);
      create function public.guard_internal_invoice_draft() returns trigger
        language plpgsql as $$begin return new; end$$;
      create trigger zz_guard_internal_invoice_draft before insert or update on public.invoices
        for each row execute function public.guard_internal_invoice_draft();
      grant all on all tables in schema public to service_role, authenticated;
      insert into public.settings values (1,'Empresa de prueba','B00000000','Calle de prueba');
      insert into public.clients (id,name,nif,billing_address_street)
        values ('00000000-0000-0000-0000-000000000001','Cliente de prueba','B00000001','Calle de prueba');
      insert into public.invoices (id,client_id,series,number,status) values
        ('00000000-0000-0000-0000-000000000010',null,'A',9,'issued');
    `)
    const migrations = new URL('../migrations/', import.meta.url)
    const migration = new URL('20270102120436_transitional_manual_invoice_issuance.sql', migrations)
    await db.exec(await readFile(migration, 'utf8'))

    const id = (n) => '00000000-0000-0000-0000-0000000000' + n
    const issue = (n) => db.query('select public.issue_invoice_without_verifactu($1)', [id(n)])
    for (const n of [11, 12, 13]) {
      await db.query("insert into public.invoices (id,client_id,series) values ($1,$2,'A')", [
        id(n),
        id('01'),
      ])
    }
    for (const n of [11, 12]) {
      await db.query("insert into public.invoice_items values ($1,'Servicio')", [id(n)])
    }
    await db.query("insert into public.invoice_payments values ($1,121,'confirmed',now())", [
      id(12),
    ])
    await db.exec('set role authenticated')
    await assert.rejects(issue(11), /permission denied/)
    await assert.rejects(
      db.query("update public.invoices set status = 'issued' where id = $1", [id(11)]),
      /Usa la acción Emitir/,
    )
    await db.exec('set role service_role')
    await assert.rejects(issue(13), /Añade al menos una línea/)
    await issue(11)
    await issue(11)
    await issue(12)
    const { rows } = await db.query(`
      select status, number, verifactu_status, issue_date is not null as dated from public.invoices
      order by id
    `)
    assert.deepEqual(rows.slice(1), [
      { status: 'issued', number: 10, verifactu_status: 'excluded', dated: true },
      { status: 'paid', number: 11, verifactu_status: 'excluded', dated: true },
      { status: 'draft', number: null, verifactu_status: 'pending', dated: false },
    ])
    await assert.rejects(
      db.query("update public.invoice_items set description = 'Cambio' where invoice_id = $1", [
        id(11),
      ]),
      /inmutables/,
    )
    const { rows: fiscal } = await db.query(`
      select exists(select 1 from public.verifactu_ledger) as ledger,
        exists(select 1 from public.verifactu_outbox) as outbox
    `)
    assert.deepEqual(fiscal, [{ ledger: false, outbox: false }])
  } finally {
    await db.close()
  }
})
