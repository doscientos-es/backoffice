import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const projectRef = 'hnzyllbksqvamqfubhri'
const cliVersion = '3.1.0'
const migrations = new URL('../supabase/migrations/', import.meta.url)
const history = JSON.parse(
  readFileSync(new URL('../supabase/production-migration-history.json', import.meta.url), 'utf8'),
)

export function migrationTarget(value) {
  if (!value) throw new Error('SUPABASE_MIGRATION_DB_URL is required for this deployment')

  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('SUPABASE_MIGRATION_DB_URL is not a valid PostgreSQL connection URL')
  }

  const direct = url.hostname === `db.${projectRef}.supabase.co` && url.username === 'postgres'
  const sessionPooler =
    url.hostname.endsWith('.pooler.supabase.com') && url.username === `postgres.${projectRef}`

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    (!direct && !sessionPooler) ||
    (url.port && url.port !== '5432') ||
    url.pathname !== '/postgres' ||
    !url.password
  ) {
    throw new Error(
      `Use the PostgreSQL direct or Session pooler URL for Supabase project ${projectRef}`,
    )
  }

  if (url.hash || [...url.searchParams.keys()].some((key) => key !== 'sslmode')) {
    throw new Error('Unsupported PostgreSQL connection options for deployment migrations')
  }

  const sslMode = url.searchParams.get('sslmode')
  if (sslMode && !['require', 'verify-ca', 'verify-full'].includes(sslMode)) {
    throw new Error('Supabase migrations require an encrypted PostgreSQL connection')
  }
  url.searchParams.set('sslmode', sslMode ?? 'require')
  return url
}

export function prepareMigrations(workdir, migrationsDir = migrations, migrationHistory = history) {
  const directory = join(workdir, 'supabase', 'migrations')
  mkdirSync(directory, { recursive: true })
  const versions = new Set(migrationHistory.versions)
  const recordedSources = migrationHistory.recordedSources ?? {}
  const seenRecordedSources = new Set()
  const checksum = createHash('sha256')
  const pendingLegacy = new Set(migrationHistory.pendingLegacy)
  for (const filename of readdirSync(migrationsDir).sort()) {
    if (!filename.endsWith('.sql')) continue
    const version = /^(\d{14})_.+\.sql$/.exec(filename)?.[1]
    if (!version) throw new Error(`Invalid migration filename: ${filename}`)
    const source = new URL(filename, migrationsDir)
    if (version <= migrationHistory.through && !pendingLegacy.delete(filename)) {
      checksum.update(`${filename}\0`)
      checksum.update(readFileSync(source, 'utf8').replaceAll('\r\n', '\n'))
      checksum.update('\0')
      continue
    }
    if (versions.has(version)) {
      // A late migration may be recorded in production and still have its SQL
      // source in Git. Accept only the explicitly pinned, unchanged source.
      // Keep the fail-closed history sentinel below rather than copying SQL.
      const pinned = recordedSources[version]
      if (
        version <= migrationHistory.through ||
        !pinned ||
        seenRecordedSources.has(version) ||
        pinned.filename !== filename ||
        pinned.sha256 !== createHash('sha256').update(readFileSync(source, 'utf8').replaceAll('\r\n', '\n')).digest('hex')
      ) {
        throw new Error(`Duplicate migration version: ${version}`)
      }
      seenRecordedSources.add(version)
      continue
    }
    versions.add(version)
    copyFileSync(source, join(directory, filename))
  }
  if (pendingLegacy.size || checksum.digest('hex') !== migrationHistory.historicalFilesSha256) {
    throw new Error('The historical migration files changed. Add new SQL in a new migration.')
  }
  for (const version of Object.keys(recordedSources)) {
    if (!seenRecordedSources.has(version)) {
      throw new Error(`Recorded production migration source is missing: ${version}`)
    }
  }
  for (const version of migrationHistory.versions) {
    if (!/^\d{14}$/.test(version))
      throw new Error('Invalid version in production migration history')
    // Supabase skips applied versions. If a recorded version is missing, it must never be recreated.
    writeFileSync(
      join(directory, `${version}_production_history.sql`),
      `do $$ begin raise exception 'Missing production migration ${version}'; end $$;\n`,
    )
  }
}

export function runMigrations(env, run = spawnSync, dryRun = false) {
  const url = migrationTarget(env.SUPABASE_MIGRATION_DB_URL)
  const target = url.toString()
  const { SUPABASE_MIGRATION_DB_URL: _migrationUrl, ...cliEnv } = env
  function invoke(args) {
    const result = run(
      'npx',
      [
        '--yes',
        `supabase@${cliVersion}`,
        'db',
        ...args,
        `--remote=${target}`,
        '--workdir',
        workdir,
      ],
      { env: cliEnv, encoding: 'utf8' },
    )
    if (result.status === 0) return result.stdout
    let details = [result.stdout, result.stderr].filter(Boolean).join('\n')
    for (const secret of [
      target,
      env.SUPABASE_MIGRATION_DB_URL,
      url.password,
      decodeURIComponent(url.password),
    ]) {
      if (secret) details = details.replaceAll(secret, '[redacted]')
    }
    const message = 'Supabase migrations failed. The deployment has been stopped.'
    throw new Error(details ? `${message}\n${details.trimEnd().slice(-4000)}` : message)
  }

  const workdir = mkdtempSync(join(tmpdir(), 'backoffice-migrations-'))
  try {
    prepareMigrations(workdir)
    // The historical versions must already exist, including versions newer than the pending legacy SQL.
    const assertHistory = `select case when exists (
          select unnest(array[${history.versions.map((version) => `'${version}'`).join(',')}])
          except select version from supabase_migrations.schema_migrations
        ) then 'Production migration history is incomplete' else '1' end::integer;`
    const historyQuery = join(workdir, 'assert-migration-history.sql')
    writeFileSync(historyQuery, assertHistory)
    invoke(['query', '--read-only', '--file', historyQuery])
    const push = ['push', '--yes', '--skip-vault', '--include-all']
    if (dryRun) {
      console.info(invoke([...push, '--dry-run']).trim())
    } else {
      invoke(push)
      console.info(`Supabase migrations are up to date for ${projectRef}`)
    }
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.includes('--vercel') && process.env.VERCEL_ENV !== 'production') {
      if (!['preview', 'development'].includes(process.env.VERCEL_ENV)) {
        throw new Error('VERCEL_ENV is required to determine the deployment target')
      }
      console.info('Supabase production migrations are skipped in Vercel previews')
    } else {
      runMigrations(process.env, spawnSync, process.argv.includes('--dry-run'))
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
