import { createHash, randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { attachmentIdentity, attachmentStoragePath, attachmentTargets } from '@/lib/attachments/mcp'
import type { MemberRole } from '@/lib/auth'
import { isGoogleEnabled, publicEnv, serverEnv } from '@/lib/env'
import {
  expenseTaxTotals,
  parseExpenseTaxBreakdown,
  reconcileExpenseTaxTotal,
} from '@/lib/finance/expense-tax'
import { extractExpenseInvoice } from '@/lib/finance/invoice-extraction'
import {
  ChatInvoiceFile,
  GmailInvoiceFile,
  InvoiceDocumentError,
  InvoiceSource,
  readInvoiceDocument,
  searchGmailInvoiceFiles,
} from '@/lib/finance/mcp-expense-document'
import {
  cents,
  CompleteInvoiceFields,
  ExpenseFields,
  ImportExpenseFields,
  missingInvoiceFields,
} from '@/lib/finance/mcp-expense-input'
import { scopedLogger } from '@/lib/logger'
import { can } from '@/lib/permissions'
import { distributedRateLimit } from '@/lib/ratelimit'
import { getStorage } from '@/lib/storage'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const maxDuration = 120

const log = scopedLogger('mcp.expenses')
const sourceFields = { file: ChatInvoiceFile.optional(), gmail: GmailInvoiceFile.optional() }
const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('search'),
    vendor: z.string().trim().min(1).max(160).optional(),
    invoice_reference: z.string().trim().min(1).max(80).optional(),
    status: ExpenseFields.shape.status.optional(),
    category: ExpenseFields.shape.category.optional(),
    project_id: z.guid().optional(),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
    limit: z.number().int().min(1).max(50).default(15),
  }),
  z.object({ action: z.literal('get'), expenseId: z.guid() }),
  z.object({
    action: z.literal('update'),
    expenseId: z.guid(),
    expectedVersion: z.number().int().positive(),
    fields: ExpenseFields.partial(),
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal('inbox'),
    query: z.string().trim().min(1).max(300),
    limit: z.number().int().min(1).max(10).default(5),
  }),
  z.object({
    action: z.literal('prepare'),
    ...sourceFields,
    confirmLarge: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('attach'),
    entityType: z.enum(['expense', 'project', 'client', 'lead', 'proposal']),
    entityId: z.guid(),
    ...sourceFields,
    confirm: z.literal(true),
  }),
  z.object({
    action: z.literal('import'),
    ...sourceFields,
    documentHash: z.string().regex(/^[a-f0-9]{64}$/),
    fields: ImportExpenseFields,
    invoiceTotal: cents.optional(),
    confirm: z.literal(true),
  }),
])

const expenseColumns =
  'id,version,vendor,vendor_nif,description,invoice_reference,category,status,recurrence,expense_date,due_date,paid_at,subtotal,tax_rate,tax_amount,tax_breakdown,vat_deductible_percent,total,currency,project_id,payment_source,paid_by_member_id,notes'
const urlFor = (id: string) => `https://app.doscientos.es/finance/expenses/${id}`
const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const failed = (error: string, status: number) => respond({ status: 'error', error }, status)

function authenticateClient(token: string) {
  return createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

type UserClient = ReturnType<typeof authenticateClient>
type ExpensePatch = z.infer<ReturnType<typeof ExpenseFields.partial>>

function validatePayer(fields: ExpensePatch) {
  return fields.payment_source !== 'member' || Boolean(fields.paid_by_member_id)
}

async function validateLinks(db: UserClient, fields: ExpensePatch) {
  if (fields.project_id) {
    const { data } = await db
      .from('projects')
      .select('id')
      .eq('id', fields.project_id)
      .is('deleted_at', null)
      .maybeSingle()
    if (!data)
      return failed('El proyecto no está disponible. Busca el proyecto y confirma su nombre.', 422)
  }
  if (fields.paid_by_member_id) {
    const { data } = await db
      .from('team_members')
      .select('id')
      .eq('id', fields.paid_by_member_id)
      .is('deleted_at', null)
      .maybeSingle()
    if (!data) return failed('El pagador indicado no es un miembro activo.', 422)
  }
}

async function missingPayer(db: UserClient) {
  const { data } = await db
    .from('team_members')
    .select('id,name')
    .is('deleted_at', null)
    .order('name')
    .limit(50)
  return respond({
    status: 'needs_input',
    missingFields: ['paid_by_member_id'],
    payerOptions: data ?? [],
  })
}

function refreshExpenses(id: string) {
  for (const path of [
    '/finance',
    '/finance/expenses',
    `/finance/expenses/${id}`,
    '/finance/received-invoices',
  ]) {
    revalidatePath(path)
  }
}

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return failed('Conecta el asistente con el backoffice.', 401)
  const db = authenticateClient(token)
  const {
    data: { user },
  } = await db.auth.getUser(token)
  if (!user) return failed('Vuelve a conectar el asistente con el backoffice.', 401)
  const { data: jwt } = await db.auth.getClaims(token)
  if (jwt?.claims.aal !== 'aal2') {
    return failed('Vuelve a conectar el asistente y completa la verificación en dos pasos.', 403)
  }
  const { data: member } = await db
    .from('team_members')
    .select('role,email,onboarded_at')
    .eq('id', user.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!member?.onboarded_at) {
    return failed('Tu cuenta no tiene acceso al backoffice.', 403)
  }
  const parsed = actionSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))]
    return respond({ status: 'invalid_fields', fields }, 400)
  }
  const input = parsed.data
  const role = member.role as MemberRole
  if (input.action === 'attach') {
    if (!can(role, attachmentTargets[input.entityType].permission)) {
      return failed('Tu cuenta no tiene permiso para adjuntar archivos a este registro.', 403)
    }
  } else if (!can(role, 'finance.read')) {
    return failed('Tu cuenta no tiene acceso a Finanzas.', 403)
  }

  try {
    if (input.action === 'search') {
      let query = db
        .from('expenses')
        .select(
          'id,version,vendor,invoice_reference,description,expense_date,status,total,currency,project_id',
        )
        .is('deleted_at', null)
        .order('expense_date', { ascending: false })
        .order('id')
        .limit(input.limit)
      if (input.vendor)
        query = query.ilike('vendor', `%${input.vendor.replace(/[\\%_]/g, '\\$&')}%`)
      if (input.invoice_reference) query = query.eq('invoice_reference', input.invoice_reference)
      if (input.status) query = query.eq('status', input.status)
      if (input.category) query = query.eq('category', input.category)
      if (input.project_id) query = query.eq('project_id', input.project_id)
      if (input.from) query = query.gte('expense_date', input.from)
      if (input.to) query = query.lte('expense_date', input.to)
      const { data, error } = await query
      if (error) throw error
      return respond({ items: data.map((item) => ({ ...item, url: urlFor(item.id) })) })
    }

    if (input.action === 'get') {
      const { data, error } = await db
        .from('expenses')
        .select(expenseColumns)
        .eq('id', input.expenseId)
        .is('deleted_at', null)
        .maybeSingle()
      if (error) throw error
      if (!data) return failed('No se encontró el gasto.', 404)
      const { data: attachments, error: attachmentError } = await db
        .from('attachments')
        .select('id,name,mime_type')
        .eq('expense_id', data.id)
        .is('deleted_at', null)
        .limit(30)
      if (attachmentError) throw attachmentError
      return respond({ expense: { ...data, url: urlFor(data.id) }, attachments })
    }

    if (input.action !== 'attach' && !can(role, 'finance.write')) {
      return failed('Tu cuenta no tiene permiso para gestionar gastos.', 403)
    }

    if (input.action === 'update') {
      if (!Object.keys(input.fields).length)
        return failed('Indica qué campos quieres cambiar.', 400)
      const current = await db
        .from('expenses')
        .select('subtotal,tax_rate,tax_breakdown,payment_source,paid_by_member_id')
        .eq('id', input.expenseId)
        .eq('version', input.expectedVersion)
        .is('deleted_at', null)
        .maybeSingle()
      if (current.error) throw current.error
      if (!current.data)
        return failed('Vuelve a consultar el gasto para obtener su versión actual.', 409)
      const patch = input.fields
      if (
        (parseExpenseTaxBreakdown(current.data.tax_breakdown)?.length ?? 0) > 1 &&
        !patch.tax_breakdown &&
        (patch.subtotal !== undefined || patch.tax_rate !== undefined)
      )
        return failed('Envía todas las partidas en tax_breakdown para cambiar los importes.', 422)
      const merged = { ...current.data, ...patch }
      if (!validatePayer(merged)) return missingPayer(db)
      if (patch.payment_source === 'company') patch.paid_by_member_id = null
      const badLink = await validateLinks(db, patch)
      if (badLink) return badLink
      if (patch.tax_breakdown || patch.subtotal !== undefined || patch.tax_rate !== undefined) {
        const previousLines = parseExpenseTaxBreakdown(current.data.tax_breakdown)
        const previous = previousLines?.[0]
        // Old MCP clients omit the optional declared VAT field. Preserve it
        // when the supplied lines still match the original groups in order.
        const sameGroups =
          patch.tax_breakdown &&
          previousLines &&
          patch.tax_breakdown.length === previousLines.length &&
          patch.tax_breakdown.every(
            (line, i) =>
              line.base === previousLines[i]?.base &&
              line.rate === previousLines[i]?.rate &&
              line.description === previousLines[i]?.description,
          )
        const updatedLines = sameGroups
          ? patch.tax_breakdown!.map((line, i) => ({
              ...line,
              tax_amount: line.tax_amount ?? previousLines![i]?.tax_amount,
            }))
          : patch.tax_breakdown
        const lines = updatedLines ?? [
          {
            description: previous?.description,
            base: merged.subtotal,
            rate: merged.tax_rate,
            tax_amount:
              previous && previous.base === merged.subtotal && previous.rate === merged.tax_rate
                ? previous.tax_amount
                : undefined,
          },
        ]
        const totals = expenseTaxTotals(lines)
        if (totals.total > 9_999_999_999.99)
          return failed('El importe supera el límite del backoffice.', 422)
        Object.assign(patch, {
          subtotal: totals.subtotal,
          tax_rate: lines.length === 1 ? lines[0]!.rate : 0,
          tax_breakdown: lines,
          tax_amount: totals.taxAmount,
          total: totals.total,
        })
      }
      const { data, error } = await db
        .from('expenses')
        .update(patch)
        .eq('id', input.expenseId)
        .eq('version', input.expectedVersion)
        .is('deleted_at', null)
        .select(expenseColumns)
        .maybeSingle()
      if (error) throw error
      if (!data) return failed('El gasto cambió. Vuelve a consultarlo antes de editarlo.', 409)
      log.info({ expenseId: data.id, actorId: user.id }, 'mcp_expense_updated')
      refreshExpenses(data.id)
      return respond({ status: 'updated', expense: { ...data, url: urlFor(data.id) } })
    }

    const limit = await distributedRateLimit(`mcp-expense-document:${user.id}`, 15)
    if (!limit.success) return failed('Espera unos segundos antes de volver a leer adjuntos.', 429)
    const mailbox = user.email?.toLowerCase() ?? ''
    if (input.action === 'inbox' || input.gmail) {
      const domain = serverEnv().GOOGLE_WORKSPACE_DOMAIN?.trim().toLowerCase()
      if (
        !isGoogleEnabled() ||
        !domain ||
        !mailbox.endsWith(`@${domain}`) ||
        mailbox !== member.email?.toLowerCase() ||
        !user.email_confirmed_at
      ) {
        return failed('Gmail solo está disponible para tu buzón verificado de Doscientos.', 403)
      }
      if (input.action === 'inbox')
        return respond(await searchGmailInvoiceFiles(mailbox, input.query, input.limit))
    }

    if (input.action === 'import') {
      const missingFields = missingInvoiceFields(input.fields)
      if (missingFields.length) return respond({ status: 'needs_input', missingFields })
      if (!validatePayer(input.fields)) return missingPayer(db)
      const badLink = await validateLinks(db, input.fields)
      if (badLink) return badLink
    }
    let originalInvoiceHash: string | null = null
    if (input.action === 'attach') {
      const target = attachmentTargets[input.entityType]
      const parent = await db
        .from(target.table)
        .select(input.entityType === 'expense' ? 'id,mcp_invoice_sha256' : 'id')
        .eq('id', input.entityId)
        .is('deleted_at', null)
        .maybeSingle()
      if (parent.error) throw parent.error
      if (!parent.data) return failed('No se encontró el registro o no tienes acceso.', 404)
      originalInvoiceHash =
        input.entityType === 'expense' && 'mcp_invoice_sha256' in parent.data
          ? String(parent.data.mcp_invoice_sha256 ?? '')
          : null
    }
    const source = InvoiceSource.safeParse(input)
    if (!source.success) return failed('Indica un solo justificante por gasto.', 400)
    const file = await readInvoiceDocument(source.data, mailbox)
    const documentHash = createHash('sha256').update(new Uint8Array(file.bytes)).digest('hex')
    if (input.action === 'attach') {
      const target = attachmentTargets[input.entityType]
      const id = attachmentIdentity(input.entityType, input.entityId, documentHash)
      const lookup = () =>
        db
          .from('attachments')
          .select('id,deleted_at,storage_path')
          .eq('id', id)
          .eq(target.column, input.entityId)
          .maybeSingle()
      const current = await lookup()
      if (current.error) throw current.error
      const url = `https://app.doscientos.es${target.path}/${input.entityId}`
      if (current.data?.deleted_at) {
        return failed(
          'Este adjunto fue eliminado. Revísalo desde el backoffice antes de volver a subirlo.',
          409,
        )
      }
      if (current.data) return respond({ status: 'duplicate', attachmentId: id, url })
      if (originalInvoiceHash === documentHash) {
        const original = await db
          .from('attachments')
          .select('id,deleted_at')
          .eq('expense_id', input.entityId)
          .like('storage_path', 'expense/mcp/%')
          .order('deleted_at', { ascending: true, nullsFirst: true })
          .limit(1)
          .maybeSingle()
        if (original.error) throw original.error
        if (original.data?.deleted_at) {
          return failed(
            'Este adjunto fue eliminado. Revísalo desde el backoffice antes de volver a subirlo.',
            409,
          )
        }
        if (original.data)
          return respond({ status: 'duplicate', attachmentId: original.data.id, url })
      }

      const storage = getStorage()
      const path = attachmentStoragePath(input.entityType, input.entityId)
      const uploaded = await storage.upload('documents', path, file.bytes, {
        contentType: file.mimeType,
      })
      if (uploaded.error) throw new Error('Attachment upload failed')
      const inserted = await db
        .from('attachments')
        .insert({
          id,
          name: file.filename,
          mime_type: file.mimeType,
          size_bytes: file.bytes.byteLength,
          storage_path: path,
          uploaded_by: user.id,
          is_client_visible: false,
          [target.column]: input.entityId,
        })
        .select('id')
        .single()
      if (inserted.error) {
        // Reconcile ambiguous responses before removing any uploaded object.
        const existing = await lookup()
        if (!existing.error && existing.data && !existing.data.deleted_at) {
          if (existing.data.storage_path !== path) await storage.remove('documents', [path])
          revalidatePath(`${target.path}/${input.entityId}`)
          return respond({
            status: existing.data.storage_path === path ? 'attached' : 'duplicate',
            attachmentId: id,
            url,
          })
        }
        // Only remove on a definite rejection; a network failure may have committed.
        if (/^(22|23|42|PGRST202)/.test(inserted.error.code))
          await storage.remove('documents', [path])
        if (existing.data?.deleted_at)
          return failed('Este adjunto fue eliminado. Revísalo desde el backoffice.', 409)
        if (inserted.error.code === '42501')
          return failed('No tienes permiso para guardar el adjunto.', 403)
        throw inserted.error
      }
      revalidatePath(`${target.path}/${input.entityId}`)
      return respond({ status: 'attached', attachmentId: id, url }, 201)
    }
    if (input.action === 'import' && input.documentHash !== documentHash) {
      return failed('El archivo cambió. Vuelve a extraer sus datos antes de guardar.', 409)
    }
    const existing = await db
      .from('expenses')
      .select('id')
      .eq('mcp_invoice_sha256', documentHash)
      .is('deleted_at', null)
      .maybeSingle()
    if (existing.error) throw existing.error
    if (existing.data)
      return respond({ status: 'duplicate', id: existing.data.id, url: urlFor(existing.data.id) })

    if (input.action === 'prepare') {
      const result = await extractExpenseInvoice(file.bytes, file.mimeType, {
        confirmLarge: input.confirmLarge,
      })
      if (result.requiresConfirmation)
        return respond({ status: 'confirm_large_document', ...result })
      const { suggestion } = result
      const extracted = suggestion.tax_breakdown?.length
        ? suggestion.tax_breakdown
        : suggestion.subtotal !== null && suggestion.tax_rate !== null
          ? [{ base: suggestion.subtotal, rate: suggestion.tax_rate }]
          : null
      const reconciled = extracted ? reconcileExpenseTaxTotal(extracted, suggestion.total) : null
      const totalMatches = !extracted || Boolean(reconciled)
      const fields = Object.fromEntries(
        Object.entries(ImportExpenseFields.shape).flatMap(([key, schema]) => {
          const valid = schema.safeParse(suggestion[key as keyof typeof suggestion])
          return valid.success && valid.data != null ? [[key, valid.data]] : []
        }),
      )
      if (
        reconciled &&
        (suggestion.tax_breakdown?.length ||
          reconciled.some((line) => line.tax_amount !== undefined))
      ) {
        fields.tax_breakdown = reconciled
      }
      if (!totalMatches) {
        delete fields.subtotal
        delete fields.tax_rate
        delete fields.tax_breakdown
      }
      const missingFields = missingInvoiceFields(fields)
      return respond({
        status: missingFields.length ? 'needs_input' : 'ready_to_import',
        fields,
        missingFields,
        documentHash,
        filename: file.filename,
        invoiceTotal: suggestion.total,
        confidence: suggestion.confidence,
        warning: totalMatches
          ? reconciled?.some(
              (line) =>
                line.tax_amount !== undefined &&
                expenseTaxTotals([{ base: line.base, rate: line.rate }]).taxAmount !==
                  line.tax_amount,
            )
            ? 'Se conserva el IVA de la factura con su diferencia de redondeo. Comprueba el documento original.'
            : result.warning
          : 'La base y el IVA extraídos no cuadran con el total de la factura.',
      })
    }

    const complete = CompleteInvoiceFields.safeParse(input.fields)
    if (!complete.success) return failed('Completa los datos obligatorios del gasto.', 422)
    const fields = complete.data
    const suppliedLines = fields.tax_breakdown ?? [
      { base: fields.subtotal!, rate: fields.tax_rate! },
    ]
    const lines = reconcileExpenseTaxTotal(suppliedLines, input.invoiceTotal)
    if (!lines) {
      return respond({
        status: 'needs_input',
        missingFields: fields.tax_breakdown ? ['tax_breakdown'] : ['subtotal', 'tax_rate'],
        warning: 'La base más el IVA no coincide con el total indicado.',
        calculatedTotal: expenseTaxTotals(suppliedLines).total,
      })
    }
    const totals = expenseTaxTotals(lines)
    if (totals.total > 9_999_999_999.99)
      return failed('El importe supera el límite del backoffice.', 422)
    const attachmentId = randomUUID()
    const path = `expense/mcp/${user.id}/${attachmentId}`
    const storage = getStorage()
    const uploaded = await storage.upload('documents', path, file.bytes, {
      contentType: file.mimeType,
    })
    if (uploaded.error) throw new Error('Invoice upload failed')

    const imported = await createAdminClient().rpc('mcp_import_expense_invoice', {
      p_actor: user.id,
      p_sha256: documentHash,
      p_expense: {
        ...fields,
        subtotal: totals.subtotal,
        tax_breakdown: lines,
        tax_rate: lines.length === 1 ? lines[0]!.rate : 0,
        vat_deductible_percent: fields.vat_deductible_percent ?? 100,
        tax_amount: totals.taxAmount,
        total: totals.total,
        category: fields.category ?? 'other',
        payment_source: fields.payment_source ?? 'company',
        paid_by_member_id: fields.payment_source === 'member' ? fields.paid_by_member_id : null,
      },
      p_attachment: {
        id: attachmentId,
        storage_path: path,
        name: file.filename,
        mime_type: file.mimeType,
        size_bytes: file.bytes.byteLength,
      },
    })
    if (imported.error) {
      // Only remove on a definite database rejection. After an ambiguous network
      // failure the SQL transaction may already have linked the original.
      if (/^(22|23|42|PGRST202)/.test(imported.error.code))
        await storage.remove('documents', [path])
      throw new Error('Invoice import failed')
    }
    if (imported.data.status === 'duplicate') await storage.remove('documents', [path])
    else refreshExpenses(imported.data.id)
    return respond({ ...imported.data, url: urlFor(imported.data.id) })
  } catch (error) {
    if (error instanceof InvoiceDocumentError) return failed(error.message, 422)
    log.warn({ action: input.action, actorId: user.id }, 'mcp_expense_request_failed')
    return failed('No se pudo completar la operación. Puedes volver a intentarlo.', 502)
  }
}
