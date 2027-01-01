import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  readCredentials,
  cookieStore,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = vi.hoisted(() => ({
  readCredentials: vi.fn(),
  cookieStore: new Map<string, { value: string }>(),
  generateAuthenticationOptions: vi.fn(async () => ({ challenge: 'test-challenge' })),
  verifyAuthenticationResponse: vi.fn(),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => cookieStore.get(name),
    set: (name: string, value: string) => cookieStore.set(name, { value }),
    delete: (name: string) => cookieStore.delete(name),
  }),
  headers: async () => new Headers({ origin: 'https://app.doscientos.es' }),
}))
vi.mock('@/lib/env', () => ({
  serverEnv: () => ({ SUPABASE_SERVICE_ROLE_KEY: 'test-key' }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: readCredentials }) }) }),
}))
vi.mock('@simplewebauthn/server', () => ({
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
}))

import type { AuthenticationResponseJSON } from '@simplewebauthn/server'

import {
  createPasskeyAuthenticationOptions,
  resolveWebAuthnConfig,
  verifyPasskeyAuthentication,
} from './webauthn'

describe('resolveWebAuthnConfig', () => {
  it('pins the canonical production relying party instead of an environment URL', () => {
    expect(
      resolveWebAuthnConfig({ origin: 'https://app.doscientos.es', host: null, protocol: null }),
    ).toEqual({
      expectedOrigin: 'https://app.doscientos.es',
      rpID: 'app.doscientos.es',
      rpName: 'Doscientos',
    })
  })

  it('uses a distinct localhost relying party for local development', () => {
    expect(resolveWebAuthnConfig({ origin: null, host: 'localhost:3000', protocol: null })).toEqual(
      {
        expectedOrigin: 'http://localhost:3000',
        rpID: 'localhost',
        rpName: 'Doscientos (local)',
      },
    )
  })

  it('rejects ephemeral Vercel hosts rather than binding a production passkey to them', () => {
    expect(() =>
      resolveWebAuthnConfig({
        origin: 'https://backoffice-git-feature-team.vercel.app',
        host: null,
        protocol: null,
      }),
    ).toThrow('dominio seguro configurado')
  })
})

describe('vault passkey authorization', () => {
  const vaultScope = { intent: 'vault.unlock', resource: 'vault' } as const
  const personal = {
    credential_id: 'personal-passkey',
    transports: ['internal'],
    rp_id: 'app.doscientos.es',
    vault_authorized: false,
  }
  const vault = { ...personal, credential_id: 'vault-passkey', vault_authorized: true }

  beforeEach(() => {
    vi.clearAllMocks()
    cookieStore.clear()
    readCredentials.mockResolvedValue({ data: [personal, vault], error: null })
  })

  it('only offers authorized credentials to open the vault', async () => {
    await createPasskeyAuthenticationOptions('user-id', vaultScope)
    expect(generateAuthenticationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        allowCredentials: [{ id: vault.credential_id, transports: ['internal'] }],
      }),
    )
  })

  it('rejects a personal credential at verification even with a valid vault challenge', async () => {
    await createPasskeyAuthenticationOptions('user-id', vaultScope)
    const response = { id: personal.credential_id } as AuthenticationResponseJSON
    await expect(verifyPasskeyAuthentication('user-id', vaultScope, response)).rejects.toThrow(
      'La credencial biométrica no está autorizada',
    )
    expect(verifyAuthenticationResponse).not.toHaveBeenCalled()
  })
})
