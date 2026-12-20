import { beforeEach, describe, expect, it, vi } from 'vitest'

const { googleFetch } = vi.hoisted(() => ({ googleFetch: vi.fn() }))
vi.mock('@/lib/google/client', () => ({ GOOGLE_SCOPES: { gmail: 'gmail-scope' }, googleFetch }))

import { readInvoiceDocument, searchGmailInvoiceFiles } from './mcp-expense-document'

const mailbox = 'tester@example.test'
const original = Buffer.from('%PDF-1.7 synthetic invoice')
const message = {
  id: 'm1',
  payload: {
    headers: [{ name: 'Subject', value: 'Factura de prueba' }],
    parts: [
      {
        partId: '1',
        mimeType: 'application/pdf',
        filename: 'original.pdf',
        body: { size: original.length, attachmentId: 'gmail-attachment-1' },
      },
    ],
  },
}

describe('MCP invoice sources', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })

  it('resolves an attachment by its MIME part in the connected mailbox', async () => {
    googleFetch
      .mockResolvedValueOnce({ messages: [{ id: 'm1' }] })
      .mockResolvedValueOnce(message)
      .mockResolvedValueOnce(message)
      .mockResolvedValueOnce({ data: original.toString('base64url') })
    const { items } = await searchGmailInvoiceFiles(mailbox, 'from:vendor@example.test', 5)
    expect(items).toMatchObject([
      { gmail: { messageId: 'm1', partId: '1' }, filename: 'original.pdf' },
    ])
    const file = await readInvoiceDocument({ gmail: { messageId: 'm1', partId: '1' } }, mailbox)
    expect(file.mimeType).toBe('application/pdf')
    expect(Buffer.from(file.bytes)).toEqual(original)
    expect(googleFetch).toHaveBeenLastCalledWith(
      mailbox,
      ['gmail-scope'],
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/m1/attachments/gmail-attachment-1',
    )
  })

  it('rejects file hosts other than the ChatGPT file origin without sending a request', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await expect(
      readInvoiceDocument(
        {
          file: {
            download_url: 'https://files.oaiusercontent.com.example.test/invoice',
            file_id: 'test',
          },
        },
        mailbox,
      ),
    ).rejects.toThrow('Adjunta el PDF')
    expect(fetch).not.toHaveBeenCalled()
  })
})
