/**
 * leads/actions.test.ts – Server Actions E2E
 *
 * Tests the full server-action pipeline (auth guard → validation → DB → revalidate)
 * using mocked Supabase and auth layer. No real DB or network needed.
 *
 * Covered actions:
 *  - createLead    → inserts row, fires background notification, returns id
 *  - deleteLead    → soft-deletes; enforces owner/admin role restriction
 *  - updateLead    → patches fields; available to member+
 *  - updateLeadStatus → updates status + logs interaction in timeline
 *  - claimLead     → assigns unowned lead; errors on already-owned
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { pushMetaQualifiedLeadStage } from '@/lib/integrations/meta-capi'

// ── shared DB state ───────────────────────────────────────────────────────────

const { db, authUser, googleCalendar, sendEmail } = vi.hoisted(() => ({
  db: {
    insertedRows: [] as Record<string, unknown>[],
    updatedRows: [] as Record<string, unknown>[],
    queryError: null as string | null,
    failedInsertTable: null as string | null,
    marketingStatuses: [] as Array<string | null>,
    leadStatus: 'new' as string,
    wonProduct: null as string | null,
    leadDetails: { name: 'Ana García', alias: 'Nube', company: 'Acme S.L.' } as {
      name: string
      alias: string | null
      company: string | null
    },
    recentCallPayloads: [] as Array<{ payload: { outcome?: string | null } }>,
    leadMomTest: {
      mom_test_real_problem: null as boolean | null,
      mom_test_aware_problem: null as boolean | null,
      mom_test_tried_solutions: null as boolean | null,
      mom_test_decision_power_or_budget: null as boolean | null,
      mom_test_accessible: null as boolean | null,
      mom_test_accessible_source: null as string | null,
      mom_test_comparing_other_companies: null as boolean | null,
    },
    adminEmails: [{ email: 'admin@doscientos.es' }, { email: 'owner@doscientos.es' }],
  },
  authUser: {
    id: 'member-1',
    name: 'Pol',
    email: 'pol@doscientos.es',
    role: 'admin' as 'owner' | 'admin' | 'member' | 'viewer',
    avatarUrl: null,
    emailAlias: null as string | null,
    githubHandle: null,
    onboardedAt: '2024-01-01',
    jobTitle: null,
    phone: null,
    contactEmail: null,
  },
  googleCalendar: {
    findConflicts: vi.fn(),
    insertEvent: vi.fn(),
  },
  sendEmail: vi.fn(),
}))

// ── mocks ─────────────────────────────────────────────────────────────────────

/**
 * Supabase builder mock.
 *
 * Every method returns the SAME builder so the call chain can be arbitrarily
 * deep (`.update().eq().is().select().maybeSingle()`). The builder is also a
 * thenable so `await builder.update({}).eq(...)` resolves correctly.
 */
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    from: (table: string) => {
      // Resolved value for terminal awaits (.single, .maybeSingle, or direct await)
      let selectedColumns = ''
      let updatedRow: Record<string, unknown> | null = null
      let isInsert = false
      const resolve = () => {
        if (db.queryError) return { data: null, error: { message: db.queryError } }
        if (isInsert && db.failedInsertTable === table)
          return { data: null, error: { message: 'insert failed' } }
        if (table === 'lead_interactions' && selectedColumns === 'payload') {
          return { data: db.recentCallPayloads, error: null }
        }
        if (table === 'leads' && selectedColumns.includes('mom_test_accessible')) {
          return { data: db.leadMomTest, error: null }
        }
        if (table === 'leads' && selectedColumns === 'name, alias, company') {
          return { data: db.leadDetails, error: null }
        }
        if (table === 'leads' && selectedColumns === 'id, name, alias, email, company') {
          return {
            data: { id: 'lead-1', ...db.leadDetails, email: 'lead@example.com' },
            error: null,
          }
        }
        if (table === 'team_members') return { data: db.adminEmails, error: null }
        return {
          data:
            table === 'leads'
              ? {
                  id: 'new-lead-uuid',
                  name: 'Lead Test',
                  status: db.leadStatus,
                  won_product: db.wonProduct,
                }
              : table === 'lead_campaign_sends'
                ? { id: 'campaign-send-uuid', tracking_token: 'tracking-token' }
                : { id: 'interaction-uuid' },
          error: null,
        }
      }

      // Builder: all chainable methods return itself; terminal methods are async.
      const builder: Record<string, unknown> = {
        insert(row: Record<string, unknown>) {
          isInsert = true
          db.insertedRows.push({ table, ...row })
          if (table === 'lead_interactions' && row.type === 'call') {
            db.recentCallPayloads.unshift({ payload: row.payload as { outcome?: string | null } })
          }
          return builder
        },
        update(patch: Record<string, unknown>) {
          updatedRow = { table, ...patch, filters: [] as unknown[] }
          db.updatedRows.push(updatedRow)
          return builder
        },
        select(columns?: string) {
          selectedColumns = columns ?? ''
          return builder
        },
        eq(column: string, value: unknown) {
          if (updatedRow) (updatedRow.filters as unknown[]).push([column, value])
          return builder
        },
        ilike() {
          return builder
        },
        is(column: string, value: unknown) {
          if (updatedRow) (updatedRow.filters as unknown[]).push([column, value])
          return builder
        },
        in(column: string, values: unknown) {
          if (updatedRow) (updatedRow.filters as unknown[]).push([column, values])
          return builder
        },
        not() {
          return builder
        },
        lte() {
          return builder
        },
        order() {
          return builder
        },
        limit() {
          return builder
        },
        async single() {
          return resolve()
        },
        async maybeSingle() {
          if (table === 'email_marketing_contacts') {
            const status = db.marketingStatuses.shift() ?? null
            return { data: status ? { status } : null, error: null }
          }
          if (table === 'leads' && selectedColumns.includes('mom_test_accessible')) return resolve()
          if (table === 'leads' && selectedColumns === 'status, lost_reason') return resolve()
          if (table === 'leads' && selectedColumns === 'status, won_product') return resolve()
          if (table === 'leads' && selectedColumns === 'name, alias, company') return resolve()
          if (table === 'leads' && selectedColumns === 'id, name, alias, email, company')
            return resolve()
          if (table === 'leads' && db.queryError)
            return { data: null, error: { message: db.queryError } }
          // claimLead checks `.is("assigned_to", null)` → return a row with id
          return { data: { id: 'lead-1' }, error: null }
        },
        // Makes `await builder` work (thenable protocol).
        // biome-ignore lint/suspicious/noThenProperty: intentional thenable for Supabase mock
        then(onFulfilled: (v: unknown) => unknown) {
          return Promise.resolve(resolve()).then(onFulfilled)
        },
      }
      return builder
    },
  }),
}))

vi.mock('@/lib/auth', () => ({
  requireUser: async () => authUser,
  requireRole: async (roles: string[]) => {
    if (!roles.includes(authUser.role)) {
      const err = new Error('Forbidden') as Error & { digest?: string }
      err.digest = 'NEXT_REDIRECT'
      throw err
    }
    return authUser
  },
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/server', () => ({
  after: (fn: () => unknown) => fn(), // execute inline in tests
}))
vi.mock('@/lib/integrations/notify-new-lead', () => ({
  notifyNewLead: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/integrations/meta-capi', () => ({
  pushMetaConversion: vi.fn().mockResolvedValue(undefined),
  pushMetaQualifiedLeadStage: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { email: 'lead@test.com', phone: null }, error: null }),
        }),
      }),
    }),
  }),
}))
vi.mock('@/lib/logger', () => ({
  scopedLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.mock('@/lib/env', () => ({
  isGoogleEnabled: () => true,
  publicEnv: { NEXT_PUBLIC_APP_URL: 'https://app.example.com' },
  serverEnv: () => ({ GOOGLE_CALENDAR_ID: 'team-calendar' }),
}))
vi.mock('@/lib/google/calendar', () => googleCalendar)
vi.mock('@/lib/google/client', () => ({ resolveSubject: () => 'pol@doscientos.es' }))
vi.mock('@/lib/email/resend', () => ({ sendEmail }))

// ── SUT ───────────────────────────────────────────────────────────────────────

import {
  archiveRecoveryLead,
  createLeadDiscoveryQuestion,
  saveLeadDiscoveryQuestion,
  claimLead,
  createLead,
  deleteLead,
  logLeadCall,
  logLeadWhatsApp,
  scheduleLeadMeeting,
  sendEmailToLead,
  updateLead,
  updateLeadMomTestSignal,
  updateLeadStatus,
} from '@/app/(app)/leads/actions'

// ── helpers ───────────────────────────────────────────────────────────────────

function lead(overrides?: Record<string, unknown>) {
  return {
    name: 'Empresa Test',
    source: 'manual' as const,
    ...overrides,
  }
}

// ── tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.mocked(pushMetaQualifiedLeadStage).mockClear()
  db.insertedRows = []
  db.updatedRows = []
  db.queryError = null
  db.failedInsertTable = null
  db.leadStatus = 'new'
  db.wonProduct = null
  db.leadDetails = { name: 'Ana García', alias: 'Nube', company: 'Acme S.L.' }
  db.recentCallPayloads = []
  db.leadMomTest = {
    mom_test_real_problem: null,
    mom_test_aware_problem: null,
    mom_test_tried_solutions: null,
    mom_test_decision_power_or_budget: null,
    mom_test_accessible: null,
    mom_test_accessible_source: null,
    mom_test_comparing_other_companies: null,
  }
  db.adminEmails = [{ email: 'admin@doscientos.es' }, { email: 'owner@doscientos.es' }]
  db.marketingStatuses = []
  authUser.role = 'admin'
  authUser.emailAlias = 'pol'
  sendEmail.mockReset()
  sendEmail.mockResolvedValue({ id: 'resend-email-1', mocked: false })
  googleCalendar.insertEvent.mockReset()
  googleCalendar.insertEvent.mockResolvedValue({
    id: 'calendar-event-1',
    htmlLink: 'https://calendar.google.com/event-1',
    meetUrl: 'https://meet.google.com/abc-defg-hij',
  })
})

describe('createLead', () => {
  it('returns ok:true with the new lead id', async () => {
    const result = await createLead(lead())
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.id).toBe('new-lead-uuid')
  })

  it('includes created_by from the authenticated user', async () => {
    await createLead(lead())
    const inserted = db.insertedRows.find((r) => r.table === 'leads')
    expect(inserted?.created_by).toBe('member-1')
  })

  it('assigns the creator and schedules the first contact for manual intake', async () => {
    await createLead(lead())

    expect(db.insertedRows.find((r) => r.table === 'leads')).toMatchObject({
      assigned_to: 'member-1',
    })
    expect(db.insertedRows.find((r) => r.table === 'tasks')).toMatchObject({
      kind: 'reminder',
      lead_id: 'new-lead-uuid',
      assignee_id: 'member-1',
      priority: 'high',
    })
  })

  it('returns ok:false with a message when the DB fails', async () => {
    db.queryError = 'duplicate key'
    const result = await createLead(lead())
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toBe('Ya existe un registro con esos datos.')
  })

  it('fails validation when name is missing', async () => {
    const result = await createLead({} as Parameters<typeof createLead>[0])
    expect(result.ok).toBe(false)
  })
})

describe('deleteLead', () => {
  it('succeeds for admin role', async () => {
    authUser.role = 'admin'
    const result = await deleteLead({ id: '00000000-0000-0000-0000-000000000001' })
    expect(result.ok).toBe(true)
  })

  it('is restricted to owner/admin (throws redirect for member)', async () => {
    authUser.role = 'member'
    // requireRole throws a framework error → defineAction re-throws it
    await expect(deleteLead({ id: '00000000-0000-0000-0000-000000000001' })).rejects.toThrow()
  })

  it('fails validation when id is not a UUID', async () => {
    const result = await deleteLead({ id: 'not-a-uuid' })
    expect(result.ok).toBe(false)
  })
})

describe('updateLead', () => {
  it('returns ok:true for a valid patch', async () => {
    const result = await updateLead({
      id: '00000000-0000-0000-0000-000000000001',
      expected_version: 1,
      name: 'Updated Name',
    })
    expect(result.ok).toBe(true)
  })

  it('sets updated_by to the current user', async () => {
    await updateLead({
      id: '00000000-0000-0000-0000-000000000001',
      expected_version: 1,
      name: 'X',
    })
    const row = db.updatedRows.find((r) => r.table === 'leads')
    expect(row?.updated_by).toBe('member-1')
  })

  it('saves and removes the logo directly on the lead', async () => {
    const base = { id: '00000000-0000-0000-0000-000000000001', expected_version: 1, name: 'X' }
    await updateLead({ ...base, logo_url: 'https://example.test/logo.png' })
    expect(db.updatedRows.find((r) => r.table === 'leads')?.logo_url).toBe(
      'https://example.test/logo.png',
    )
    db.updatedRows.length = 0
    await updateLead({ ...base, logo_url: '' })
    expect(db.updatedRows.find((r) => r.table === 'leads')?.logo_url).toBeNull()
  })
})

describe('updateLeadStatus', () => {
  const leadId = '00000000-0000-0000-0000-000000000001'

  it('records the won status and the sold product in the same update', async () => {
    expect(await updateLeadStatus({ leadId, status: 'won', wonProduct: 'abaco' })).toMatchObject({
      ok: true,
    })
    expect(db.updatedRows).toHaveLength(1)
    expect(db.updatedRows[0]).toMatchObject({ table: 'leads', status: 'won', won_product: 'abaco' })
    expect(db.updatedRows[0]).not.toHaveProperty('source')
    expect(db.updatedRows[0]).not.toHaveProperty('solution_type')
    expect(pushMetaQualifiedLeadStage).not.toHaveBeenCalled()
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_interactions',
        payload: expect.objectContaining({ from: 'new', to: 'won', won_product: 'abaco' }),
      }),
    )
  })

  it('allows correcting the product on an already won lead without emitting another status change', async () => {
    db.leadStatus = 'won'
    db.wonProduct = 'abaco'
    expect(await updateLeadStatus({ leadId, status: 'won', wonProduct: null })).toMatchObject({
      ok: true,
    })
    expect(db.updatedRows[0]).toMatchObject({ status: 'won', won_product: null })
    expect(db.insertedRows).toContainEqual(expect.objectContaining({ type: 'note' }))
  })

  it.each([
    { status: 'new', wonProduct: 'abaco' },
    { status: 'won', wonProduct: 'unlisted-product' },
  ])('rejects invalid product assignments: %j', async (input) => {
    const form = new FormData()
    for (const [key, value] of Object.entries({ leadId, ...input })) form.set(key, value)
    expect(await updateLeadStatus(form)).toMatchObject({ ok: false })
    expect(db.updatedRows).toHaveLength(0)
  })

  it('returns ok:true when the update succeeds', async () => {
    const result = await updateLeadStatus({
      leadId: '00000000-0000-0000-0000-000000000001',
      status: 'qualifying',
    })
    expect(result.ok).toBe(true)
  })

  it('sets lost_reason when closing as lost', async () => {
    await updateLeadStatus({
      leadId: '00000000-0000-0000-0000-000000000001',
      status: 'lost',
      lostReason: 'Budget no fit',
    })
    const row = db.updatedRows.find((r) => r.table === 'leads')
    expect(row?.lost_reason).toBe('Budget no fit')
  })

  it('clears lost_reason when re-opening', async () => {
    await updateLeadStatus({
      leadId: '00000000-0000-0000-0000-000000000001',
      status: 'qualifying',
    })
    const row = db.updatedRows.find((r) => r.table === 'leads')
    expect(row?.lost_reason).toBeNull()
  })
})

describe('archiveRecoveryLead', () => {
  it('archives a closed lead without clearing its recorded loss details', async () => {
    db.leadStatus = 'lost'

    const result = await archiveRecoveryLead({
      leadId: '00000000-0000-0000-0000-000000000001',
    })

    expect(result.ok).toBe(true)
    const patch = db.updatedRows.find((row) => row.table === 'leads')
    expect(patch).toMatchObject({ status: 'archived', updated_by: 'member-1' })
    expect(patch).not.toHaveProperty('lost_reason')
    expect(patch).not.toHaveProperty('lost_at')
  })

  it('rejects an active lead', async () => {
    const result = await archiveRecoveryLead({
      leadId: '00000000-0000-0000-0000-000000000001',
    })

    expect(result).toMatchObject({
      ok: false,
      error: 'Solo se pueden quitar de Repesca leads cerrados',
    })
  })
})

describe('claimLead', () => {
  it('returns ok:true when lead has no owner', async () => {
    const result = await claimLead({ leadId: '00000000-0000-0000-0000-000000000001' })
    expect(result.ok).toBe(true)
  })
})

describe('lead discovery questions', () => {
  it('creates a manual question attributed to the current user', async () => {
    const result = await createLeadDiscoveryQuestion({
      leadId: '00000000-0000-0000-0000-000000000001',
      question: '¿Cómo asignáis los transportes?',
      category: 'workflow',
      rationale: 'Afecta el flujo de asignación.',
      priority: 1,
    })

    expect(result.ok).toBe(true)
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_discovery_questions',
        question: '¿Cómo asignáis los transportes?',
        origin: 'manual',
        created_by: 'member-1',
      }),
    )
  })

  it('marks an explicitly saved answer as manual and clears stale AI evidence', async () => {
    const result = await saveLeadDiscoveryQuestion({
      leadId: '00000000-0000-0000-0000-000000000001',
      questionId: '00000000-0000-0000-0000-000000000002',
      question: '¿Cómo asignáis los transportes?',
      answer: 'El jefe asigna cada transporte por disponibilidad.',
      rationale: 'Conocer la operativa actual.',
    })

    expect(result.ok).toBe(true)
    expect(db.updatedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_discovery_questions',
        answer_source: 'manual',
        status: 'answered',
        suggested_answer: null,
        source_interaction_id: null,
        updated_by: 'member-1',
      }),
    )
  })
})

describe('sendEmailToLead', () => {
  it('no envía si el destinatario se da de baja mientras se prepara el correo', async () => {
    db.marketingStatuses = ['subscribed', 'unsubscribed']
    const result = await sendEmailToLead({
      leadId: '00000000-0000-0000-0000-000000000001',
      to: 'lead@example.test',
      subject: 'Seguimiento',
      bodyHtml: 'Hola',
      ccAdmins: false,
    })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('dado de baja') })
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('sanitizes shared content and copies active owners and admins for a post-call email', async () => {
    const result = await sendEmailToLead({
      leadId: '00000000-0000-0000-0000-000000000001',
      to: 'lead@example.com',
      subject: 'Seguimiento de Nube para {{empresa}}',
      bodyHtml: 'Hola Ana García, gracias por tu tiempo con Nube.',
      ccAdmins: true,
    })

    expect(result).toMatchObject({ ok: true })
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'lead@example.com',
        cc: ['admin@doscientos.es', 'owner@doscientos.es'],
        subject: 'Seguimiento de Acme S.L. para Acme S.L.',
        html: expect.stringContaining('Hola Acme S.L., gracias por tu tiempo con Acme S.L.'),
      }),
    )
  })
})

describe('logLeadCall', () => {
  it('stores notes, transcript and call metadata for the digest context', async () => {
    const result = await logLeadCall({
      leadId: '00000000-0000-0000-0000-000000000001',
      notes: 'Pide propuesta esta semana.',
      transcript: 'Comentamos alcance y presupuesto.',
      durationMinutes: 25,
      outcome: 'connected',
      callDate: '2026-08-10',
    })

    expect(result.ok).toBe(true)
    expect(db.insertedRows.find((row) => row.table === 'lead_interactions')).toMatchObject({
      lead_id: '00000000-0000-0000-0000-000000000001',
      type: 'call',
      body: 'Pide propuesta esta semana.',
      payload: {
        transcript: 'Comentamos alcance y presupuesto.',
        duration_minutes: 25,
        outcome: 'connected',
        call_date: '2026-08-10',
      },
    })
    expect(db.updatedRows).toContainEqual(
      expect.objectContaining({ table: 'leads', status: 'contacted', updated_by: 'member-1' }),
    )
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_interactions',
        type: 'status_change',
        payload: { from: 'new', to: 'contacted' },
      }),
    )
    expect(result).toMatchObject({
      showMomTestPrompt: true,
      accessible: true,
      momTestValues: {
        real_problem: null,
        aware_problem: null,
        tried_solutions: null,
        decision_power_or_budget: null,
        accessible: true,
      },
    })
    expect(db.updatedRows).toContainEqual(
      expect.objectContaining({
        table: 'leads',
        mom_test_accessible: true,
        mom_test_accessible_source: 'auto',
      }),
    )
  })

  it('keeps a new lead unchanged when the call is unanswered', async () => {
    await logLeadCall({
      leadId: '00000000-0000-0000-0000-000000000001',
      outcome: 'no_answer',
    })

    expect(db.updatedRows.some((row) => row.table === 'leads' && row.status === 'contacted')).toBe(
      false,
    )
    expect(
      db.updatedRows.find(
        (row) =>
          row.table === 'tasks' &&
          (row.filters as Array<[string, unknown]>).some(
            ([column, values]) =>
              column === 'description' &&
              Array.isArray(values) &&
              values.includes('AUTO_LEAD_FIRST_TOUCH'),
          ),
      ),
    ).toMatchObject({ status: 'done', completed_at: expect.any(String) })
    const completed = db.updatedRows.find((row) => row.table === 'tasks' && row.status === 'done')
    expect(completed?.filters).toContainEqual([
      'description',
      ['CALL_PENDING', 'CALL_PENDING_NOTIFIED', 'CALL_AUTO_FOLLOW_UP', 'AUTO_LEAD_FIRST_TOUCH'],
    ])
  })

  it('never overwrites a manually decided accessibility signal', async () => {
    db.leadMomTest.mom_test_accessible = false
    db.leadMomTest.mom_test_accessible_source = 'manual'

    await logLeadCall({
      leadId: '00000000-0000-0000-0000-000000000001',
      outcome: 'connected',
    })

    expect(db.updatedRows.some((row) => row.mom_test_accessible === true)).toBe(false)
  })

  it('keeps existing Mom Test answers and skips the prompt when all are complete', async () => {
    db.leadMomTest = {
      mom_test_real_problem: true,
      mom_test_aware_problem: true,
      mom_test_tried_solutions: false,
      mom_test_decision_power_or_budget: true,
      mom_test_accessible: false,
      mom_test_accessible_source: 'manual',
      mom_test_comparing_other_companies: false,
    }

    const result = await logLeadCall({
      leadId: '00000000-0000-0000-0000-000000000001',
      notes: 'Primera conversación registrada.',
      outcome: 'connected',
    })

    expect(result).toMatchObject({
      ok: true,
      showMomTestPrompt: false,
      momTestValues: {
        real_problem: true,
        aware_problem: true,
        tried_solutions: false,
        decision_power_or_budget: true,
        accessible: false,
      },
    })
  })

  it('marks an accessibility selection as manual', async () => {
    await updateLeadMomTestSignal({
      leadId: '00000000-0000-0000-0000-000000000001',
      signal: 'accessible',
      value: false,
    })

    expect(db.updatedRows).toContainEqual(
      expect.objectContaining({
        table: 'leads',
        mom_test_accessible: false,
        mom_test_accessible_source: 'manual',
      }),
    )
  })
})

describe('logLeadWhatsApp', () => {
  it('records the confirmed message with its author and channel metadata', async () => {
    const result = await logLeadWhatsApp({
      leadId: '00000000-0000-0000-0000-000000000001',
      content: '  Hola, te envío el resumen.  ',
    })

    expect(result.ok).toBe(true)
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_interactions',
        type: 'note',
        subject: 'WhatsApp enviado',
        body: 'Hola, te envío el resumen.',
        performed_by: 'member-1',
        payload: { manual: true, channel: 'whatsapp', direction: 'outgoing' },
      }),
    )
    expect(db.updatedRows).toContainEqual(
      expect.objectContaining({ table: 'leads', first_contacted_at: expect.any(String) }),
    )
  })
})

describe('scheduleLeadMeeting', () => {
  it.each([
    ['tasks', true, false],
    ['lead_interactions', false, true],
  ])(
    'reports a partial recording failure for %s without recreating the calendar event',
    async (table, interactionRecorded, internalReminderCreated) => {
      db.failedInsertTable = table
      const result = await scheduleLeadMeeting({
        leadId: '00000000-0000-0000-0000-000000000001',
        title: 'Reunión',
        start: '2099-08-10T10:00:00.000Z',
        end: '2099-08-10T11:00:00.000Z',
        withMeet: true,
      })
      expect(result).toMatchObject({ ok: true, interactionRecorded, internalReminderCreated })
      expect(googleCalendar.insertEvent).toHaveBeenCalledTimes(1)
      expect(db.insertedRows).toContainEqual(
        expect.objectContaining({ table: 'tasks', action_type: 'meeting' }),
      )
    },
  )

  it('uses the company name instead of the lead alias in shared meeting content', async () => {
    const result = await scheduleLeadMeeting({
      leadId: '00000000-0000-0000-0000-000000000001',
      title: 'Consultoría Nube - Doscientos',
      description: 'Reunión con Ana García y Nube.',
      start: '2026-08-10T10:00:00.000Z',
      end: '2026-08-10T11:00:00.000Z',
      attendeeEmails: ['lead@example.com'],
      withMeet: true,
    })

    expect(result).toMatchObject({
      ok: true,
      meetUrl: 'https://meet.google.com/abc-defg-hij',
      title: 'Consultoría Acme S.L. - Doscientos',
      description: 'Reunión con Acme S.L. y Acme S.L.',
    })
    expect(googleCalendar.insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        summary: 'Consultoría Acme S.L. - Doscientos',
        description: 'Reunión con Acme S.L. y Acme S.L.',
        attendees: ['lead@example.com', 'pol@doscientos.es'],
      }),
    )
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({
        table: 'lead_interactions',
        subject: 'Consultoría Acme S.L. - Doscientos',
        body: 'Reunión con Acme S.L. y Acme S.L.',
      }),
    )
    expect(db.insertedRows).toContainEqual(
      expect.objectContaining({ table: 'tasks', title: 'Consultoría Acme S.L. - Doscientos' }),
    )
  })

  it('falls back to the lead name when no company is available', async () => {
    db.leadDetails = { name: 'Ana García', alias: 'Nube', company: null }

    const result = await scheduleLeadMeeting({
      leadId: '00000000-0000-0000-0000-000000000001',
      title: 'Reunión con Nube',
      start: '2026-08-10T10:00:00.000Z',
      end: '2026-08-10T11:00:00.000Z',
      attendeeEmails: ['lead@example.com'],
      withMeet: true,
    })

    expect(result).toMatchObject({ ok: true, title: 'Reunión con Ana García' })
    expect(googleCalendar.insertEvent).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Reunión con Ana García' }),
    )
  })
})
