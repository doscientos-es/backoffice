import { createHash } from 'node:crypto'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as InvoiceDocuments from '@/lib/finance/mcp-expense-document'

const state = vi.hoisted(() => ({
  aal: 'aal2',
  role: 'owner',
  current: null as Record<string, unknown> | null,
  upload: vi.fn(),
  remove: vi.fn(),
  rpc: vi.fn(),
  extract: vi.fn(),
  document: {
    bytes: new Uint8Array([37, 80, 68, 70, 45, 49]).buffer,
    mimeType: 'application/pdf',
    filename: 'prueba.pdf',
  },
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient() {
    return {
      auth: {
        getUser: async () => ({ data: { user: { id: 'test-actor' } } }),
        getClaims: async () => ({ data: { claims: { aal: state.aal } } }),
      },
      from(table: string) {
        const builder = {
          select: () => builder,
          is: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({
            data:
              table === 'team_members'
                ? { role: state.role, onboarded_at: '2026-01-01' }
                : state.current,
            error: null,
          }),
        }
        return builder
      },
    }
  },
}))
vi.mock('@/lib/env', () => ({ publicEnv: {} }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: state.rpc }) }))
vi.mock('@/lib/ratelimit', () => ({ distributedRateLimit: async () => ({ success: true }) }))
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({ upload: state.upload, remove: state.remove }),
}))
vi.mock('@/lib/finance/invoice-extraction', () => ({ extractExpenseInvoice: state.extract }))
vi.mock('@/lib/finance/mcp-expense-document', async (importOriginal) => ({
  ...(await importOriginal<typeof InvoiceDocuments>()),
  readInvoiceDocument: async () => state.document,
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/logger', () => ({ scopedLogger: () => ({ info: vi.fn(), warn: vi.fn() }) }))

import { POST } from './route'

const file = { download_url: 'https://files.oaiusercontent.com/synthetic.pdf', file_id: 'test' }
const expenseId = 'c0d60600-1078-4a14-8dfa-cf78754dcee5'
const documentHash = createHash('sha256').update(new Uint8Array(state.document.bytes)).digest('hex')
const run = (body: object) =>
  POST(
    new Request('https://backoffice.invalid/api/integrations/mcp-expenses', {
      method: 'POST',
      headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )

describe('MCP expense import', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.aal = 'aal2'
    state.role = 'owner'
    state.current = null
    state.upload.mockResolvedValue({ error: null })
    state.remove.mockResolvedValue({ error: null })
    state.rpc.mockResolvedValue({
      data: { status: 'created_pending_review', id: expenseId },
      error: null,
    })
  })

  it('requires finance access and MFA before consulting expense data', async () => {
    state.aal = 'aal1'
    expect((await run({ action: 'search' })).status).toBe(403)
    state.aal = 'aal2'
    state.role = 'viewer'
    expect((await run({ action: 'search' })).status).toBe(403)
  })

  it('flags missing currency and inconsistent tax without writing', async () => {
    state.extract.mockResolvedValue({
      suggestion: {
        vendor: 'Prueba',
        expense_date: '2026-12-19',
        currency: null,
        subtotal: 100,
        tax_rate: 21,
        total: 130,
      },
      source: 'ai',
      warning: null,
    })
    const response = await run({ action: 'prepare', file })
    expect(await response.json()).toMatchObject({
      status: 'needs_input',
      missingFields: ['currency', 'subtotal', 'tax_rate'],
      documentHash,
    })
    expect(state.upload).not.toHaveBeenCalled()
  })

  it('keeps the original and uses the atomic import RPC with the acting user', async () => {
    const response = await run({
      action: 'import',
      file,
      documentHash,
      confirm: true,
      invoiceTotal: 121,
      fields: {
        vendor: 'Prueba',
        currency: 'EUR',
        expense_date: '2026-12-19',
        subtotal: 100,
        tax_rate: 21,
      },
    })
    expect(await response.json()).toMatchObject({ status: 'created_pending_review', id: expenseId })
    expect(state.upload).toHaveBeenCalledWith(
      'documents',
      expect.any(String),
      state.document.bytes,
      { contentType: 'application/pdf' },
    )
    expect(state.rpc).toHaveBeenCalledWith(
      'mcp_import_expense_invoice',
      expect.objectContaining({
        p_actor: 'test-actor',
        p_sha256: documentHash,
        p_expense: expect.objectContaining({ total: 121, tax_amount: 21 }),
        p_attachment: expect.objectContaining({ name: 'prueba.pdf' }),
      }),
    )
  })

  it('prepares and imports multiple expense lines with no deductible VAT', async () => {
    const tax_breakdown = [
      { description: 'Material', base: 100, rate: 21 },
      { base: 25, rate: 10 },
    ]
    const fields = { vendor: 'Prueba', currency: 'EUR', expense_date: '2026-12-19', tax_breakdown }
    state.extract.mockResolvedValue({
      suggestion: { ...fields, subtotal: 125, tax_rate: null, total: 148.5 },
      source: 'ai',
    })
    const prepared = await run({ action: 'prepare', file })
    expect(await prepared.json()).toMatchObject({
      status: 'ready_to_import',
      fields,
      missingFields: [],
      documentHash,
    })
    const imported = await run({
      action: 'import',
      file,
      documentHash,
      confirm: true,
      invoiceTotal: 148.5,
      fields: { ...fields, vat_deductible_percent: 0 },
    })
    expect(await imported.json()).toMatchObject({ status: 'created_pending_review' })
    expect(state.rpc).toHaveBeenCalledWith(
      'mcp_import_expense_invoice',
      expect.objectContaining({
        p_expense: expect.objectContaining({
          tax_breakdown,
          subtotal: 125,
          tax_rate: 0,
          tax_amount: 23.5,
          total: 148.5,
          vat_deductible_percent: 0,
        }),
      }),
    )
    expect(state.extract).toHaveBeenCalledTimes(1)
  })
  it('does not import a mixed breakdown which disagrees with the invoice total', async () => {
    const response = await run({
      action: 'import',
      file,
      documentHash,
      confirm: true,
      invoiceTotal: 130,
      fields: {
        vendor: 'Prueba',
        currency: 'EUR',
        expense_date: '2026-12-19',
        tax_breakdown: [
          { base: 100, rate: 21 },
          { base: 25, rate: 10 },
        ],
      },
    })
    expect(await response.json()).toMatchObject({
      status: 'needs_input',
      missingFields: ['tax_breakdown'],
    })
    expect(state.rpc).not.toHaveBeenCalled()
  })

  it('returns an existing import without uploading another copy', async () => {
    state.current = { id: expenseId }
    const response = await run({ action: 'prepare', file })
    expect(await response.json()).toMatchObject({ status: 'duplicate', id: expenseId })
    expect(state.upload).not.toHaveBeenCalled()
    expect(state.extract).not.toHaveBeenCalled()
  })

  it('rejects a stale version when correcting a historical expense', async () => {
    const response = await run({
      action: 'update',
      expenseId,
      expectedVersion: 1,
      fields: { vendor: 'Nuevo nombre' },
      confirm: true,
    })
    expect(response.status).toBe(409)
  })
})
