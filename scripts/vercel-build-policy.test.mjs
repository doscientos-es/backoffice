import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { prepareMigrations } from './deploy-migrations.mjs'
import { shouldBuild } from './vercel-build-policy.mjs'

const production = {
  VERCEL_ENV: 'production',
  VERCEL_GIT_COMMIT_REF: 'main',
  VERCEL_GIT_COMMIT_MESSAGE: 'fix: useful change (#52)',
}
const release = 'chore(release): v0.1.295 [skip ci]'

test('builds PR previews and deployments without complete Git metadata', () => {
  assert.equal(shouldBuild({ ...production, VERCEL_ENV: 'preview' }), true)
  assert.equal(shouldBuild({ ...production, VERCEL_GIT_COMMIT_REF: 'hotfix' }), true)
  assert.equal(shouldBuild({ ...production, VERCEL_GIT_COMMIT_MESSAGE: '' }), true)
  assert.equal(shouldBuild({}), true)
})

test('builds the versioned release instead of the preceding main merge', () => {
  assert.equal(shouldBuild(production), false)
  assert.equal(shouldBuild({ ...production, VERCEL_GIT_COMMIT_MESSAGE: release }), true)
  assert.equal(shouldBuild({ ...production, VERCEL_GIT_COMMIT_MESSAGE: `${release}\n` }), true)
  for (const message of ['chore(release): documentation', `${release}\nextra changes`]) {
    assert.equal(shouldBuild({ ...production, VERCEL_GIT_COMMIT_MESSAGE: message }), false)
  }
})

test('exposes Vercel cancellation and continuation exit codes without dependencies', () => {
  const script = fileURLToPath(new URL('./vercel-build-policy.mjs', import.meta.url))
  for (const [message, status] of [
    [production.VERCEL_GIT_COMMIT_MESSAGE, 0],
    [release, 1],
  ]) {
    const result = spawnSync(process.execPath, [script], {
      env: { ...process.env, ...production, VERCEL_GIT_COMMIT_MESSAGE: message },
      encoding: 'utf8',
    })
    assert.equal(result.status, status, result.stderr)
  }
})

test('keeps already-applied late SQL as a pinned source, never as pending SQL', () => {
  const root = mkdtempSync(join(tmpdir(), 'migration-history-test-'))
  try {
    const sourceDir = join(root, 'source')
    const workdir = join(root, 'work')
    mkdirSync(sourceDir, { recursive: true })
    const from = pathToFileURL(sourceDir + '/')
    const known = '20261226190000_applied.sql'
    const pending = '20261227190000_pending.sql'
    const sql = 'select 1;\n'
    const checksum = createHash('sha256').update(sql).digest('hex')
    const history = {
      through: '20261221150841',
      historicalFilesSha256: createHash('sha256').digest('hex'),
      pendingLegacy: [],
      versions: ['20261226190000'],
      recordedSources: {
        '20261226190000': { filename: known, sha256: checksum },
      },
    }
    writeFileSync(join(sourceDir, known), sql)
    writeFileSync(join(sourceDir, pending), 'select 2;\n')
    prepareMigrations(workdir, from, history)
    const staged = join(workdir, 'supabase', 'migrations')
    assert.deepEqual(readdirSync(staged).sort(), ['20261226190000_production_history.sql', pending])
    assert.match(readFileSync(join(staged, '20261226190000_production_history.sql'), 'utf8'), /Missing production migration/)
    writeFileSync(join(sourceDir, known), 'select 999;\n')
    assert.throws(() => prepareMigrations(workdir, from, history), /Duplicate migration version/)
    writeFileSync(join(sourceDir, known), sql)
    writeFileSync(join(sourceDir, '20261226190000_duplicate.sql'), sql)
    assert.throws(() => prepareMigrations(workdir, from, history), /Duplicate migration version/)
    rmSync(join(sourceDir, '20261226190000_duplicate.sql'))
    rmSync(join(sourceDir, known))
    assert.throws(() => prepareMigrations(workdir, from, history), /Recorded production migration source is missing/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
