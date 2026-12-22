'use server'

import { randomUUID } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { requireRole, requireUser } from '@/lib/auth'
import {
  isPayrollPdf,
  PAYROLL_BUCKET,
  PayrollAmount,
  PayrollDocument,
  PayrollIban,
  PayrollTerms,
} from '@/lib/payroll/validation'
import { sendWebPushToMembers } from '@/lib/push/web-push'
import { createServerClient } from '@/lib/supabase/server'

async function context(member: string) {
  const user = await requireRole(['owner', 'admin'])
  if (!z.string().uuid().safeParse(member).success) redirect('/settings/team')
  const db = await createServerClient()
  const { data: admin, error } = await db.rpc('can_use_mcp_full_catalog')
  if (error || admin !== true) redirect('/settings/security')
  const { data: person } = await db
    .from('team_members')
    .select('id')
    .eq('id', member)
    .is('deleted_at', null)
    .maybeSingle()
  if (!person) redirect('/settings/team')
  return { db, user }
}

function finish(
  member: string,
  result: 'saved' | 'published' | 'accounted' | 'invalid' | 'error' | 'duplicate',
) {
  revalidatePath('/settings/profile/payroll')
  revalidatePath('/finance/salud')
  revalidatePath('/finance/expenses')
  redirect(`/settings/team/${member}/payroll?result=${result}` as never)
}

export async function savePayrollTerms(member: string, data: FormData) {
  const { db, user } = await context(member)
  const result = PayrollTerms.safeParse({
    effectiveMonth: String(data.get('month') ?? '') + '-01',
    gross: data.get('gross'),
    net: data.get('net'),
    cost: data.get('cost'),
  })
  if (!result.success || data.get('gross') === '') return finish(member, 'invalid')
  const { effectiveMonth, gross, net, cost } = result.data
  const { error } = await db.from('payroll_terms').upsert(
    {
      member_id: member,
      effective_month: effectiveMonth,
      gross_monthly: gross,
      net_monthly: net ?? null,
      employer_cost_monthly: cost ?? null,
      changed_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'member_id,effective_month' },
  )
  finish(member, error ? 'error' : 'saved')
}

async function writePayrollIban(
  db: Awaited<ReturnType<typeof createServerClient>>,
  member: string,
  actor: string,
  data: FormData,
): Promise<'saved' | 'invalid' | 'error'> {
  const result = PayrollIban.safeParse(data.get('iban'))
  if (!result.success) return 'invalid'
  const { error } = await db.from('payroll_bank_accounts').upsert({
    member_id: member,
    iban: result.data,
    changed_by: actor,
    updated_at: new Date().toISOString(),
  })
  return error ? 'error' : 'saved'
}

export async function savePayrollIban(member: string, data: FormData) {
  const { db, user } = await context(member)
  finish(member, await writePayrollIban(db, member, user.id, data))
}

export async function saveOwnPayrollIban(data: FormData) {
  const user = await requireUser()
  const db = await createServerClient()
  // Never accept a member ID from the personal form.
  const result = await writePayrollIban(db, user.id, user.id, data)
  revalidatePath('/settings/profile/payroll')
  revalidatePath(`/settings/team/${user.id}/payroll`)
  redirect(`/settings/profile/payroll?result=${result}` as never)
}

export async function publishPayroll(member: string, data: FormData) {
  const { db } = await context(member)
  const result = PayrollDocument.safeParse({
    period: String(data.get('month') ?? '') + '-01',
    gross: data.get('gross'),
    net: data.get('net'),
    cost: data.get('cost'),
    expenseId: data.get('expenseId'),
  })
  const file = data.get('pdf')
  if (
    !result.success ||
    data.get('net') === '' ||
    !(file instanceof File) ||
    !(await isPayrollPdf(file))
  )
    return finish(member, 'invalid')
  const { data: existing, error: existingError } = await db
    .from('payroll_documents')
    .select('id')
    .eq('member_id', member)
    .eq('period', result.data.period)
    .maybeSingle()
  if (existingError) return finish(member, 'error')
  if (existing) return finish(member, 'duplicate')
  const id = randomUUID()
  const path = `${member}/${id}.pdf`
  const { error: uploadError } = await db.storage
    .from(PAYROLL_BUCKET)
    .upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (uploadError) return finish(member, 'error')
  const { error } = await db.rpc('publish_payroll_document', {
    p_id: id,
    p_member: member,
    p_period: result.data.period,
    p_gross: result.data.gross,
    p_net: result.data.net,
    p_cost: result.data.cost ?? null,
    p_expense: result.data.expenseId ?? null,
  })
  if (error) {
    // A lost response could follow a committed transaction; the storage policy
    // refuses deletion if publication already succeeded.
    await db.storage.from(PAYROLL_BUCKET).remove([path])
    return finish(member, error.code === '23505' ? 'duplicate' : 'error')
  }
  // The actual in-app notification is already persisted in the transaction.
  // Push contains no salary, bank information, or PDF URL.
  await sendWebPushToMembers([member], {
    title: 'Nueva nómina',
    body: 'Tienes una nueva nómina disponible en tu perfil.',
    url: '/settings/profile/payroll',
    tag: `payroll-${id}`,
  }).catch(() => undefined)
  finish(member, 'published')
}

export async function accountPayroll(member: string, document: string, data: FormData) {
  const { db } = await context(member)
  const cost = PayrollAmount.safeParse(data.get('cost'))
  const expense = data.get('expenseId')
  if (
    !cost.success ||
    cost.data <= 0 ||
    !z.string().uuid().safeParse(document).success ||
    (expense && !z.string().uuid().safeParse(expense).success)
  )
    return finish(member, 'invalid')
  const { data: doc } = await db
    .from('payroll_documents')
    .select('id')
    .eq('member_id', member)
    .eq('id', document)
    .maybeSingle()
  if (!doc) return finish(member, 'error')
  const { error } = await db.rpc('account_payroll_document', {
    p_document: document,
    p_cost: cost.data,
    p_expense: expense || null,
  })
  finish(member, error ? 'error' : 'accounted')
}
