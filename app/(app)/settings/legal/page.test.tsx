import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

const serverEnv = vi.hoisted(() => vi.fn())
vi.mock('@/lib/env', () => ({ serverEnv }))

import LegalPage from './page'

afterEach(() => vi.useRealTimers())

it('shows the remaining days and expiry date of the Verifactu certificate in settings', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-02T12:00:00Z'))
  serverEnv.mockReturnValue({ VERIFACTU_CERT_EXPIRES_AT: '2027-01-15T12:00:00Z' })

  const markup = renderToStaticMarkup(await LegalPage())

  expect(markup).toContain('Certificado de Verifactu')
  expect(markup).toContain('13 días restantes')
  expect(markup).toContain('Caducidad:')
})
