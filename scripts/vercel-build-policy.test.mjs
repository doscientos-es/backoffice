import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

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
