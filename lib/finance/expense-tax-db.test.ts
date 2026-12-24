import { readFileSync } from 'node:fs'

import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('validates the persisted breakdown and keeps legacy expenses compatible', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create table public.expenses (
      subtotal numeric(12,2) not null, tax_rate numeric(5,2) not null,
      tax_amount numeric(12,2) not null, total numeric(12,2) not null
    )`)
    await db.exec(
      readFileSync('supabase/migrations/20261223170649_expense_vat_breakdown.sql', 'utf8'),
    )
    await db.exec(`insert into expenses values (100, 21, 21, 121, null, 100)`)
    await db.exec(`insert into expenses values
      (125, 0, 15.25, 140.25, '[{"base":100,"rate":10},{"base":25,"rate":21}]', 0)`)
    await expect(
      db.exec('update expenses set total=0 where tax_breakdown is not null'),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      db.exec("update expenses set tax_breakdown='{}' where tax_breakdown is not null"),
    ).rejects.toMatchObject({ code: '23514' })
    expect((await db.query('select count(*)::int as count from expenses')).rows).toEqual([
      { count: 2 },
    ])
  } finally {
    await db.close()
  }
}, 15000)
