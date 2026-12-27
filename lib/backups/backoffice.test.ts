import { afterEach, describe, expect, it, vi } from 'vitest'

import { serverEnv } from '@/lib/env'

import {
  buildBackofficeBackupPayload,
  getBackofficeBackupSetup,
  runBackofficeBackup,
} from './backoffice'

vi.mock('@/lib/env', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.test' },
  serverEnv: vi.fn(),
}))

const baseEnv = {
  BACKUP_RUNNER_URL: 'https://backup.example.test/run',
  BACKUP_RUNNER_TOKEN: 'runner-token',
  BACKUP_DB_HOST: 'db.example.test',
  BACKUP_DB_PORT: 5432,
  BACKUP_DB_NAME: 'postgres',
  BACKUP_DB_USER: 'backup_user',
  BACKUP_DB_PASSWORD: 'database-password',
  BACKUP_RETENTION_DAYS: 14,
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
}

describe('backoffice backup setup', () => {
  it('reports every missing required setting', () => {
    const setup = getBackofficeBackupSetup({
      ...baseEnv,
      BACKUP_DB_HOST: '',
      BACKUP_DB_PASSWORD: '',
    })
    expect(setup).toEqual({ configured: false, missing: ['BACKUP_DB_HOST', 'BACKUP_DB_PASSWORD'] })
  })

  it('builds a daily runner request including retention and Storage mirroring', () => {
    const setup = getBackofficeBackupSetup(baseEnv)
    if (!setup.configured) throw new Error('Expected configured backup setup')

    expect(buildBackofficeBackupPayload(setup)).toMatchObject({
      clientSlug: 'doscientos-backoffice',
      schedule: 'daily',
      retention: { keepDaily: 14 },
      supabase: { includeStorage: true },
    })
  })
})

describe('backoffice backup transport', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('only submits backup credentials to a direct HTTPS endpoint', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    vi.mocked(serverEnv).mockReturnValue({
      ...baseEnv,
      BACKUP_RUNNER_URL: 'http://backup.example.test/run',
    } as ReturnType<typeof serverEnv>)
    await expect(runBackofficeBackup()).rejects.toThrow('HTTPS')
    expect(fetch).not.toHaveBeenCalled()

    vi.mocked(serverEnv).mockReturnValue(baseEnv as ReturnType<typeof serverEnv>)
    await runBackofficeBackup()
    expect(fetch).toHaveBeenCalledWith(
      new URL(baseEnv.BACKUP_RUNNER_URL),
      expect.objectContaining({
        redirect: 'error',
        cache: 'no-store',
      }),
    )
  })

  it('does not propagate a runner error body to cron logs', async () => {
    vi.mocked(serverEnv).mockReturnValue(baseEnv as ReturnType<typeof serverEnv>)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ error: 'sensitive detail' }, { status: 500 })),
    )
    await expect(runBackofficeBackup()).rejects.toThrow('El backup ha fallado (HTTP 500).')
  })
})
