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
  insert: vi.fn(),
  update: vi.fn(),
  existingAttachment: null as Record<string, unknown> | null,
  importedAttachment: null as Record<string, unknown> | null,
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
        let originalImport = false
        let excludeDeleted = false
        const builder = {
          select: () => builder,
          is: (column: string, value: unknown) => {
            if (column === 'deleted_at' && value === null) excludeDeleted = true
            return builder
          },
          order: () => builder,
          eq: () => builder,
          like: () => {
            originalImport = true
            return builder
          },
          limit: () => builder,
          insert: (row: unknown) => {
            state.insert(row)
            return builder
          },
          update: (row: unknown) => {
            state.update(row)
            return builder
          },
          single: async () => ({ data: { id: 'test' }, error: null }),
          maybeSingle: async () => ({
            data:
              table === 'team_members'
                ? { role: state.role, onboarded_at: '2026-01-01' }
                : table === 'attachments'
                  ? originalImport
                    ? excludeDeleted && state.importedAttachment?.deleted_at
                      ? null
                      : state.importedAttachment
                    : state.existingAttachment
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
    state.existingAttachment = null
    state.importedAttachment = null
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
  it('imports a single-rate supplier total with a one-cent declared VAT difference', async () => {
    const fields = {
      vendor: 'Prueba',
      currency: 'EUR',
      expense_date: '2026-12-19',
      subtotal: 8.26,
      tax_rate: 21,
    }
    state.extract.mockResolvedValue({
      suggestion: { ...fields, total: 10 },
      source: 'ai',
    })
    expect(await (await run({ action: 'prepare', file })).json()).toMatchObject({
      status: 'ready_to_import',
      fields: { ...fields, tax_breakdown: [{ base: 8.26, rate: 21, tax_amount: 1.74 }] },
    })
    // The deployed MCP schema may still send only base, rate and total.
    const response = await run({
      action: 'import',
      file,
      documentHash,
      confirm: true,
      invoiceTotal: 10,
      fields,
    })
    expect(await response.json()).toMatchObject({ status: 'created_pending_review' })
    expect(state.rpc).toHaveBeenCalledWith(
      'mcp_import_expense_invoice',
      expect.objectContaining({
        p_expense: expect.objectContaining({
          tax_breakdown: [{ base: 8.26, rate: 21, tax_amount: 1.74 }],
          subtotal: 8.26,
          tax_rate: 21,
          tax_amount: 1.74,
          total: 10,
        }),
      }),
    )
  })

  it('rejects a one-cent mismatch when VAT is mixed or zero, before upload', async () => {
    for (const [tax_breakdown, invoiceTotal] of [
      [
        [
          { base: 8.26, rate: 21 },
          { base: 1, rate: 10 },
        ],
        11.1,
      ],
      [[{ base: 8.26, rate: 0 }], 8.27],
    ] as const) {
      expect(
        await (
          await run({
            action: 'import',
            file,
            documentHash,
            confirm: true,
            invoiceTotal,
            fields: {
              vendor: 'Prueba',
              currency: 'EUR',
              expense_date: '2026-12-19',
              tax_breakdown,
            },
          })
        ).json(),
      ).toMatchObject({ status: 'needs_input' })
    }
    expect(state.upload).not.toHaveBeenCalled()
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

  it('preserves declared amounts when a legacy edit resubmits the same tax group', async () => {
    state.current = {
      id: expenseId,
      subtotal: 8.26,
      tax_rate: 21,
      payment_source: 'company',
      tax_breakdown: [{ base: 8.26, rate: 21, description: 'Móvil', tax_amount: 1.74 }],
    }
    await run({
      action: 'update',
      expenseId,
      expectedVersion: 1,
      confirm: true,
      fields: { tax_breakdown: [{ base: 8.26, rate: 21, description: 'Telefonía' }] },
    })
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_breakdown: [{ base: 8.26, rate: 21, description: 'Telefonía', tax_amount: 1.74 }],
        tax_amount: 1.74,
        total: 10,
      }),
    )
    await run({
      action: 'update',
      expenseId,
      expectedVersion: 1,
      confirm: true,
      fields: { subtotal: 10 },
    })
    expect(state.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        tax_amount: 2.1,
        total: 12.1,
      }),
    )
  })

  it('returns an existing import without uploading another copy', async () => {
    state.current = { id: expenseId }
    const response = await run({ action: 'prepare', file })
    expect(await response.json()).toMatchObject({ status: 'duplicate', id: expenseId })
    expect(state.upload).not.toHaveBeenCalled()
    expect(state.extract).not.toHaveBeenCalled()
  })

  it('attaches to an existing expense without changing totals or running OCR', async () => {
    state.current = { id: expenseId }
    const reply = await run({
      action: 'attach',
      entityType: 'expense',
      entityId: expenseId,
      file,
      confirm: true,
    })
    expect(reply.status).toBe(201)
    expect(await reply.json()).toMatchObject({ status: 'attached' })
    expect(state.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        expense_id: expenseId,
        is_client_visible: false,
        uploaded_by: 'test-actor',
      }),
    )
    expect(state.upload).toHaveBeenCalledTimes(1)
    expect(state.rpc).not.toHaveBeenCalled()
    expect(state.extract).not.toHaveBeenCalled()
  })

  it('rejects nonexistent records and unauthorized roles before uploading', async () => {
    const body = {
      action: 'attach',
      entityType: 'expense',
      entityId: expenseId,
      file,
      confirm: true,
    }
    expect((await run(body)).status).toBe(404)
    state.current = { id: expenseId }
    state.role = 'member'
    expect((await run(body)).status).toBe(403)
    expect(state.upload).not.toHaveBeenCalled()
    expect(state.insert).not.toHaveBeenCalled()
  })

  it('recognizes repeat uploads without storing a duplicate', async () => {
    state.current = { id: expenseId }
    state.existingAttachment = { id: 'existing', deleted_at: null }
    const reply = await run({
      action: 'attach',
      entityType: 'expense',
      entityId: expenseId,
      file,
      confirm: true,
    })
    expect(await reply.json()).toMatchObject({ status: 'duplicate' })
    expect(state.upload).not.toHaveBeenCalled()
  })

  it('recognizes the original document of an imported expense', async () => {
    state.current = { id: expenseId, mcp_invoice_sha256: documentHash }
    state.importedAttachment = { id: 'imported-original' }
    const response = await run({
      action: 'attach',
      entityType: 'expense',
      entityId: expenseId,
      file,
      confirm: true,
    })
    expect(await response.json()).toMatchObject({
      status: 'duplicate',
      attachmentId: 'imported-original',
    })
    expect(state.upload).not.toHaveBeenCalled()
  })

  it('does not silently restore a deleted original import', async () => {
    state.current = { id: expenseId, mcp_invoice_sha256: documentHash }
    state.importedAttachment = { id: 'imported-original', deleted_at: '2026-12-23' }
    const response = await run({
      action: 'attach',
      entityType: 'expense',
      entityId: expenseId,
      file,
      confirm: true,
    })
    expect(response.status).toBe(409)
    expect(state.upload).not.toHaveBeenCalled()
  })

  it('requires explicit confirmation and does not restore deleted documents', async () => {
    state.current = { id: expenseId }
    const input = { action: 'attach', entityType: 'expense', entityId: expenseId, file }
    expect((await run(input)).status).toBe(400)
    state.existingAttachment = { id: 'deleted', deleted_at: '2026-12-23' }
    expect((await run({ ...input, confirm: true })).status).toBe(409)
    expect(state.upload).not.toHaveBeenCalled()
  })

  it('allows authorized project attachment without finance access', async () => {
    state.role = 'member'
    state.current = { id: expenseId }
    const reply = await run({
      action: 'attach',
      entityType: 'project',
      entityId: expenseId,
      file,
      confirm: true,
    })
    expect(reply.status).toBe(201)
    expect(state.insert).toHaveBeenCalledWith(
      expect.objectContaining({ project_id: expenseId, is_client_visible: false }),
    )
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
