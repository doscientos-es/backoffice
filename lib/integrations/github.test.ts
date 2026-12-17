import { generateKeyPairSync } from 'node:crypto'

import { afterEach, expect, test, vi } from 'vitest'

import { listRepositoryCommits } from './github'

vi.mock('@/lib/env', () => ({ serverEnv: vi.fn() }))

import { serverEnv } from '@/lib/env'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('uses Git authors rather than the committer and retains the commit date', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  vi.mocked(serverEnv).mockReturnValue({
    GITHUB_APP_ID: 'test',
    GITHUB_APP_PRIVATE_KEY_BASE64: Buffer.from(
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
    ).toString('base64'),
  } as ReturnType<typeof serverEnv>)
  const date = '2026-12-10T09:30:00Z'
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'test' }))
    .mockResolvedValueOnce(
      Response.json(
        ['Alicia', 'Bernat'].map((name) => ({
          sha: name,
          author: null,
          commit: {
            message: 'Test',
            author: { name },
            committer: { date, name: 'Same committer' },
          },
        })),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)

  const commits = await listRepositoryCommits({
    installationId: 1,
    owner: 'synthetic',
    repo: 'work',
    since: date,
    until: date,
  })

  expect(
    commits.map(({ authorLogin, authorName, committedAt }) => ({
      authorLogin,
      authorName,
      committedAt,
    })),
  ).toEqual([
    { authorLogin: null, authorName: 'Alicia', committedAt: date },
    { authorLogin: null, authorName: 'Bernat', committedAt: date },
  ])
})
