import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../migrations/', import.meta.url)
const migration = (await readdir(migrations)).find((name) =>
  name.endsWith('_retire_legacy_mcp_keys_and_secure_rate_limiter.sql'),
)
assert.ok(migration)

const db = new PGlite()
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create function public.has_valid_mcp_access_token()
      returns boolean language sql stable security definer as $$ select true $$;
    create function public.has_valid_mcp_document_admin_token()
      returns boolean language sql stable security definer as $$ select true $$;
    create function public.consume_rate_limit(text, integer, integer)
      returns boolean language sql security definer as $$ select true $$;
    grant execute on function public.consume_rate_limit(text, integer, integer)
      to service_role, anon, authenticated;
    create table public.fixture_documents(id integer);
    insert into public.fixture_documents values (1);
    alter table public.fixture_documents enable row level security;
    grant select on public.fixture_documents to anon, authenticated;
    create policy fixture_legacy on public.fixture_documents for select to anon, authenticated
      using (public.has_valid_mcp_access_token() and public.has_valid_mcp_document_admin_token());
    create policy fixture_oauth on public.fixture_documents for select to authenticated using (true);
  `)

  await db.exec(await readFile(new URL(migration, migrations), 'utf8'))
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`)
    const flags = await db.query(`
      select public.has_valid_mcp_access_token() as general_key,
             public.has_valid_mcp_document_admin_token() as document_key
    `)
    assert.deepEqual(flags.rows, [{ general_key: false, document_key: false }])
    await assert.rejects(db.query("select public.consume_rate_limit('test', 1, 60)"), {
      code: '42501',
    })
    const documents = await db.query('select id from public.fixture_documents')
    assert.deepEqual(documents.rows, role === 'anon' ? [] : [{ id: 1 }])
    await db.exec('reset role')
  }

  await db.exec('set role service_role')
  const service = await db.query("select public.consume_rate_limit('test', 1, 60) as allowed")
  assert.deepEqual(service.rows, [{ allowed: true }])
} finally {
  await db.close()
}
