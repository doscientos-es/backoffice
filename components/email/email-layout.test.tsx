// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { renderEmail } from '@/lib/email/render'

import { EmailLayout } from './email-layout'

describe('transactional email rendering', () => {
  it.each([
    ['es', 'Este mensaje es confidencial'],
    ['ca', 'Aquest missatge és confidencial'],
    ['en', 'This message is confidential'],
  ] as const)(
    'preserves the layout and locale %s with the maintained renderer',
    async (language, footer) => {
      const html = await renderEmail(
        <EmailLayout language={language} appUrl="https://example.test" preview="Resumen de prueba">
          <p>Cliente & compañía</p>
          <a href="https://example.test/invoice/123">Ver factura</a>
        </EmailLayout>,
      )
      expect(html).toContain(`lang="${language}"`)
      expect(html).toContain(footer)
      expect(html).toContain('Resumen de prueba')
      expect(html).toContain('Cliente &amp; compañía')
      expect(html).toContain('href="https://example.test/invoice/123"')
      expect(html).toContain('Doscientos Desarrollo Tecnológico, S.L.')
    },
  )
})
