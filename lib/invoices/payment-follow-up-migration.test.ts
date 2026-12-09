// @vitest-environment node
import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

const id = (number: number) => `10000000-0000-4000-8000-00000000000${number}`

it('cancels reminders atomically, retaining delivery history and preventing paid reminders from reactivating', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$
        select current_setting('request.jwt.claim.sub', true)::uuid
      $$;
      create function public.has_permission(permission text) returns boolean language sql stable as $$
        select permission = 'finance.read' or current_setting('test.finance') = 'write'
      $$;
      create type public.invoice_status as enum ('draft', 'issued', 'overdue', 'paid', 'cancelled');
      create table public.invoices (
        id uuid primary key, status public.invoice_status, deleted_at timestamptz
      );
      create table public.invoice_automations (
        invoice_id uuid references public.invoices (id),
        kind text not null,
        status text not null,
        run_at timestamptz not null default now(),
        recipient text,
        subject text,
        message text,
        created_by uuid,
        cancelled_at timestamptz,
        updated_at timestamptz,
        provider_message_id text,
        last_error text,
        unique(invoice_id, kind)
      );
      grant select, update on public.invoices to authenticated;
      alter table public.invoices enable row level security;
      create policy invoices_select on public.invoices for select
        using (public.has_permission('finance.read'));
      create policy invoices_update on public.invoices for update
        using (public.has_permission('finance.write'));
      alter table public.invoice_automations enable row level security;
      insert into public.invoices (id, status) values
        ('${id(1)}', 'issued'), ('${id(2)}', 'overdue'), ('${id(3)}', 'issued'),
        ('${id(4)}', 'paid'), ('${id(5)}', 'issued'), ('${id(6)}', 'overdue'),
        ('${id(7)}', 'paid'), ('${id(8)}', 'issued');
      insert into public.invoice_automations (invoice_id, kind, status, provider_message_id, last_error) values
        ('${id(1)}', 'payment_follow_up', 'pending', null, null),
        ('${id(2)}', 'payment_follow_up', 'failed', null, 'original failure'),
        ('${id(3)}', 'payment_follow_up', 'sent', 'msg-1', null),
        ('${id(4)}', 'payment_follow_up', 'pending', null, null),
        ('${id(5)}', 'payment_follow_up', 'processing', null, null),
        ('${id(6)}', 'payment_follow_up', 'pending', null, null);
    `)
    await db.exec(
      await readFile(
        new URL(
          '../../supabase/migrations/20261209152500_cancel_paid_invoice_payment_follow_ups.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec(`
      set test.finance = 'write';
      set role authenticated;
      update public.invoices set status = 'paid' where id in ('${id(1)}', '${id(2)}', '${id(3)}', '${id(5)}');
      reset role;
    `)
    const { rows } = await db.query(
      'select invoice_id, status, cancelled_at is not null as cancelled, provider_message_id, last_error from public.invoice_automations order by invoice_id',
    )
    expect(rows).toEqual([
      {
        invoice_id: id(1),
        status: 'cancelled',
        cancelled: true,
        provider_message_id: null,
        last_error: null,
      },
      {
        invoice_id: id(2),
        status: 'cancelled',
        cancelled: true,
        provider_message_id: null,
        last_error: 'original failure',
      },
      {
        invoice_id: id(3),
        status: 'sent',
        cancelled: false,
        provider_message_id: 'msg-1',
        last_error: null,
      },
      {
        invoice_id: id(4),
        status: 'cancelled',
        cancelled: true,
        provider_message_id: null,
        last_error: null,
      },
      {
        invoice_id: id(5),
        status: 'processing',
        cancelled: false,
        provider_message_id: null,
        last_error: null,
      },
      {
        invoice_id: id(6),
        status: 'pending',
        cancelled: false,
        provider_message_id: null,
        last_error: null,
      },
    ])

    const schedule = (number: number, recipient: string | null = null) =>
      db.query(
        "select public.program_invoice_payment_follow_up($1, now() + interval '1 day', $2) as scheduled",
        [
          id(number),
          recipient
            ? JSON.stringify({ recipient, subject: 'Test', message: 'Test', created_by: id(2) })
            : null,
        ],
      )
    await db.exec(`
      grant select, insert, update on public.invoice_automations to authenticated;
      create policy reminder_read on public.invoice_automations for select to authenticated
        using (public.has_permission('finance.read'));
      create policy reminder_insert on public.invoice_automations for insert to authenticated
        with check (public.has_permission('finance.write'));
      create policy reminder_update on public.invoice_automations for update to authenticated
        using (public.has_permission('finance.write')) with check (public.has_permission('finance.write'));
      set request.jwt.claim.sub = '${id(9)}';
      set role authenticated;
    `)
    expect((await schedule(1)).rows).toEqual([{ scheduled: false }])
    expect((await schedule(7, 'client@example.test')).rows).toEqual([{ scheduled: false }])
    await db.exec("set test.finance = 'read'")
    expect((await schedule(8, 'client@example.test')).rows).toEqual([{ scheduled: false }])
    await db.exec("set test.finance = 'write'")
    expect((await schedule(8, 'client@example.test')).rows).toEqual([{ scheduled: true }])
    expect(
      (
        await db.query('select created_by from public.invoice_automations where invoice_id = $1', [
          id(8),
        ])
      ).rows,
    ).toEqual([{ created_by: id(9) }])
    await db.query("update public.invoices set status = 'paid' where id = $1", [id(8)])
    expect((await schedule(8)).rows).toEqual([{ scheduled: false }])
    expect(
      (
        await db.query('select status from public.invoice_automations where invoice_id = $1', [
          id(8),
        ])
      ).rows,
    ).toEqual([{ status: 'cancelled' }])
    await db.query("update public.invoices set status = 'issued' where id = $1", [id(8)])
    expect((await schedule(8)).rows).toEqual([{ scheduled: true }])
    expect(
      (
        await db.query(
          'select status, cancelled_at from public.invoice_automations where invoice_id = $1',
          [id(8)],
        )
      ).rows,
    ).toEqual([{ status: 'pending', cancelled_at: null }])
  } finally {
    await db.close()
  }
}, 15_000)
