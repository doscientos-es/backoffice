// All SQL runs in a synthetic, in-memory database.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const actor = '00000000-0000-0000-0000-000000000001'
const id = '00000000-0000-0000-0000-000000000002'
const v1 = `legal/${id}/v1.pdf`
const v2 = `legal/${id}/v2-replacement.pdf`
const stablePathMigration = await readFile(
  new URL('../migrations/20261208133439_internal_document_stable_paths.sql', import.meta.url),
  'utf8',
)
const migration = await readFile(
  new URL('../migrations/20261208090000_internal_document_revisions.sql', import.meta.url),
  'utf8',
)

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create type internal_doc_category as enum ('legal', 'finance');
    create table public.team_members (id uuid primary key, role text not null, deleted_at timestamptz);
    create table public.internal_documents (
      id uuid primary key, category internal_doc_category not null, storage_path text not null,
      mime_type text, size_bytes bigint, visibility text not null, deleted_at timestamptz,
      version int not null, updated_at timestamptz
    );
    create function public.current_member_role() returns text language sql stable as $$
      select nullif(current_setting('app.member_role', true), '')
    $$;
    create function public.is_team_member() returns boolean language sql stable as $$
      select public.current_member_role() is not null
    $$;
    alter table public.internal_documents enable row level security;
    -- Match Backoffice's permissive full-scope rule; it does not check visibility.
    create policy doc_reads on public.internal_documents for select to authenticated using (
      current_setting('app.access_scope', true) = 'all' and public.is_team_member()
    );
    create table public.internal_document_events (
      id uuid primary key default gen_random_uuid(), document_id uuid references public.internal_documents(id),
      action text not null, actor_id uuid references public.team_members(id), payload jsonb
    );
    grant select on public.internal_documents to authenticated;
    grant select on public.team_members to service_role;
    grant select, update on public.internal_documents to service_role;
    grant select, insert on public.internal_document_events to service_role;
    insert into public.team_members values ('${actor}', 'member', null);
    insert into public.internal_documents
      values ('${id}', 'legal', '${v1}', 'application/pdf', 8, 'all_team', null, 1, now());
  `)

  await db.exec(migration)
  await db.exec(stablePathMigration)
  const replace =
    'select public.replace_internal_document_file($1,$2,$3,$4,$5,$6,$7,$8,$9) as applied'
  const replacement = [id, actor, 1, v1, 'legal', v2, 'v2.pdf', 'application/pdf', 11]
  await db.exec('set role service_role')
  assert.equal((await db.query(replace, replacement)).rows[0].applied, true)
  assert.equal((await db.query(replace, replacement)).rows[0].applied, false)
  await db.exec("update public.internal_documents set category = 'finance'")
  await db.exec(
    "reset role; set app.access_scope = 'all'; set app.member_role = 'member'; set role authenticated",
  )
  const readRevisions = 'select storage_path, version from public.internal_document_revisions'
  assert.deepEqual((await db.query(readRevisions)).rows, [{ storage_path: v1, version: 1 }])

  await db.exec(
    "reset role; update public.internal_documents set visibility = 'admins_only'; set role authenticated",
  )
  const parentRows = await db.query('select visibility from public.internal_documents')
  assert.deepEqual(parentRows.rows, [{ visibility: 'admins_only' }])
  assert.deepEqual((await db.query(readRevisions)).rows, [])

  await db.exec("set app.member_role = 'admin'")
  assert.deepEqual((await db.query(readRevisions)).rows, [{ storage_path: v1, version: 1 }])
  await db.exec("set app.access_scope = 'assigned'")
  assert.deepEqual((await db.query(readRevisions)).rows, [])

  const signature =
    'public.replace_internal_document_file(uuid,uuid,integer,text,text,text,text,text,bigint)'
  const privilege = await db.query('select has_function_privilege(current_user,$1,$2) as allowed', [
    signature,
    'execute',
  ])
  assert.equal(privilege.rows[0].allowed, false)

  await db.exec('reset role; set role service_role')
  const restricted = await db.query(replace, [
    id,
    actor,
    2,
    v2,
    'finance',
    `finance/${id}/v3-replacement.pdf`,
    'v3.pdf',
    'application/pdf',
    11,
  ])
  assert.equal(restricted.rows[0].applied, false)
  assert.equal((await db.query('select version from public.internal_documents')).rows[0].version, 2)
  assert.equal(
    (await db.query('select count(*)::int as count from public.internal_document_events')).rows[0]
      .count,
    1,
  )
  await db.exec(
    "reset role; update public.internal_documents set visibility = 'all_team'; set role service_role",
  )
  const v3 = `documents/${id}/v3-replacement.pdf`
  assert.equal(
    (await db.query(replace, [id, actor, 2, v2, 'finance', v3, 'v3.pdf', 'application/pdf', 12]))
      .rows[0].applied,
    true,
  )

  // A rollback to the old app can still write after a stable-path replacement.
  const v4 = `finance/${id}/v4-replacement.pdf`
  assert.equal(
    (await db.query(replace, [id, actor, 3, v3, 'finance', v4, 'v4.pdf', 'application/pdf', 13]))
      .rows[0].applied,
    true,
  )
  assert.deepEqual((await db.query(`${readRevisions} order by version`)).rows, [
    { storage_path: v1, version: 1 },
    { storage_path: v2, version: 2 },
    { storage_path: v3, version: 3 },
  ])
  console.log('Internal document revision SQL checks passed')
} finally {
  await db.close()
}
