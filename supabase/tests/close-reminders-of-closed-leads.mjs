// This test uses only a new in-memory database and synthetic records.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const { PGlite } = await import(process.env.PGLITE_MODULE_PATH ?? '@electric-sql/pglite')
const db = new PGlite()
await db.exec(`
  create role anon; create role authenticated;
  create type public.lead_status as enum ('new', 'won', 'lost', 'not_interested', 'archived');
  create table public.leads (id int primary key, status public.lead_status not null, lost_at timestamptz);
  create table public.tasks (
    id text primary key, lead_id int references public.leads(id), kind text default 'reminder',
    status text default 'todo', completed_at timestamptz, deleted_at timestamptz,
    description text, start_at timestamptz, created_at timestamptz default now() - interval '10 days'
  );
  insert into public.leads values
    (1, 'lost', now() - interval '5 days'), (2, 'archived', null), (3, 'won', null),
    (4, 'new', null), (5, 'new', null);
  insert into public.tasks (id, lead_id, start_at) values
    ('lost-due', 1, now() - interval '6 days'), ('lost-future', 1, now() + interval '30 days'),
    ('archived-due', 2, now() - interval '1 day'), ('won-due', 3, now() - interval '1 day'),
    ('active-due', 4, now() - interval '1 day');
  insert into public.tasks (id, lead_id, start_at, created_at) values
    ('repesca', 1, now() - interval '1 day', now() - interval '2 days');
`)

const migration = await readFile(
  new URL('../migrations/20261226190000_close_reminders_of_closed_leads.sql', import.meta.url),
  'utf8',
)
await db.exec(migration)
await db.exec(migration)

const done = async () =>
  (await db.query(`select id from public.tasks where status = 'done' order by id`)).rows.map(
    (row) => row.id,
  )
assert.deepEqual(await done(), ['archived-due', 'lost-due'])

await db.exec(`
  insert into public.tasks (id, lead_id, start_at, description, kind) values
    ('t-due', 5, now() - interval '1 day', null, 'reminder'),
    ('t-auto', 5, now() + interval '1 day', 'CALL_AUTO_FOLLOW_UP', 'reminder'),
    ('t-manual', 5, now() + interval '30 days', null, 'reminder'),
    ('t-task', 5, now() - interval '1 day', null, 'task');
  update public.leads set status = 'won' where id = 4;
  update public.leads set status = 'not_interested' where id = 5;
`)
assert.deepEqual(await done(), ['archived-due', 'lost-due', 't-auto', 't-due'])

// Moving between closed stages keeps re-contacts scheduled after the closure.
await db.exec(`update public.leads set status = 'archived' where id = 1;`)
assert.deepEqual(await done(), ['archived-due', 'lost-due', 't-auto', 't-due'])
await db.close()
console.log('OK close-reminders-of-closed-leads')
