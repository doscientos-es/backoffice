import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  proposalRows: [] as Record<string, unknown>[],
  proposalPrices: [] as Record<string, unknown>[],
  proposalPriceQueries: 0,
  tasks: [] as Record<string, unknown>[],
  campaigns: [] as Record<string, unknown>[],
  ads: [] as Record<string, unknown>[],
  detailLead: null as Record<string, unknown> | null,
  detailLeadError: null as string | null,
  linkedClients: [] as Array<{ id: string; name: string; deleted_at: string | null }>,
  linkedClientError: null as string | null,
  commercialFilters: [] as Array<{ table: string; column: string; value: unknown }>,
  relatedFilters: [] as Array<{ table: string; filter: string }>,
  projectRows: [] as Record<string, unknown>[],
  invoiceRows: [] as Record<string, unknown>[],
  companyResearch: null as Record<string, unknown> | null,
  companyResearchError: null as string | null,
  auditRows: [] as Record<string, unknown>[],
  auditTimelineError: null as string | null,
  auditTimelineCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  leadSelect: '',
  leadSelections: [] as string[],
  eqCalls: [] as [string, unknown][],
  inCalls: [] as [string, unknown[]][],
  searchFilters: [] as string[],
  leadOperations: [] as string[],
  tables: [] as string[],
  leadCountModes: [] as unknown[],
  historyLimits: [] as Array<{ rows: number; referencedTable?: string }>,
  historyOrders: [] as Array<{ column?: string; ascending?: boolean; referencedTable?: string }>,
}))

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    rpc: (name: string, args: Record<string, unknown>) => {
      state.auditTimelineCalls.push({ name, args })
      return Promise.resolve({
        data: state.auditRows,
        error: state.auditTimelineError ? { message: state.auditTimelineError } : null,
      })
    },
    from: (table: string) => {
      state.tables.push(table)
      let selection = ''
      if (table === 'proposal_prices') state.proposalPriceQueries += 1
      const result = {
        data:
          table === 'leads'
            ? state.rows
            : table === 'clients'
              ? state.linkedClients
              : table === 'projects'
                ? state.projectRows
                : table === 'invoices'
                  ? state.invoiceRows
                  : table === 'proposals'
                    ? state.proposalRows
                    : table === 'proposal_prices'
                      ? state.proposalPrices
                      : table === 'tasks'
                        ? state.tasks
                        : table === 'marketing_campaigns'
                          ? state.campaigns
                          : table === 'marketing_ads'
                            ? state.ads
                            : [],
        error:
          table === 'clients' && state.linkedClientError
            ? { message: state.linkedClientError }
            : null,
        count: table === 'leads' ? state.rows.length : null,
      }
      // `then` makes the builder awaitable for chains that don't end in
      // `limit()` (the next-action query ends in `order()`).
      const builder = {
        select(selectedColumns: string, options?: { count?: string }) {
          if (table === 'leads' && !selectedColumns.startsWith('id, recent:')) {
            state.leadSelect = selectedColumns
            state.leadSelections.push(selectedColumns)
            state.leadCountModes.push(options?.count)
          }
          selection = selectedColumns
          return builder
        },
        eq: (column: string, value: unknown) => {
          if (table === 'leads') state.eqCalls.push([column, value])
          if (['projects', 'invoices', 'proposals'].includes(table)) {
            state.commercialFilters.push({ table, column, value })
          }
          return builder
        },
        is: () => builder,
        order: (column?: string, options?: { referencedTable?: string; ascending?: boolean }) => {
          if (options?.referencedTable) state.historyOrders.push({ column, ...options })
          else if (table === 'leads') state.leadOperations.push('order')
          return builder
        },
        or: (filter: string) => {
          if (table === 'leads') {
            state.searchFilters.push(filter)
            state.leadOperations.push('search')
          }
          if (table === 'tasks' || table === 'attachments')
            state.relatedFilters.push({ table, filter })
          return builder
        },
        in: (column: string, values: unknown[]) => {
          if (table === 'leads') state.inCalls.push([column, values])
          return builder
        },
        limit: async (rows: number, options?: { referencedTable?: string }) => {
          if (options?.referencedTable) state.historyLimits.push({ rows, ...options })
          return result
        },
        range: async () => {
          if (table === 'leads') state.leadOperations.push('range')
          return result
        },
        async maybeSingle() {
          if (table === 'leads' && selection.includes('company_research')) {
            return {
              data: state.companyResearch,
              error: state.companyResearchError ? { message: state.companyResearchError } : null,
            }
          }
          if (table === 'leads') {
            return {
              data: state.detailLead,
              error: state.detailLeadError ? { message: state.detailLeadError } : null,
            }
          }
          if (table === 'clients') {
            return {
              data: null,
              error: state.linkedClientError ? { message: state.linkedClientError } : null,
            }
          }
          if (table === 'marketing_ads') {
            return { data: state.ads[0] ?? null, error: null }
          }
          return { data: null, error: null }
        },
        // biome-ignore lint/suspicious/noThenProperty: mock needs to be thenable to mimic Supabase query builder
        then: (resolve: (value: typeof result) => unknown) => resolve(result),
      }
      return builder
    },
  }),
}))

import { getLeadDetail, listLeads } from './queries'

describe('listLeads client avatar enrichment', () => {
  beforeEach(() => {
    state.rows = []
    state.proposalRows = []
    state.proposalPrices = []
    state.proposalPriceQueries = 0
    state.tasks = []
    state.campaigns = []
    state.ads = []
    state.detailLead = null
    state.detailLeadError = null
    state.companyResearch = null
    state.companyResearchError = null
    state.auditRows = []
    state.auditTimelineError = null
    state.auditTimelineCalls = []
    state.leadSelect = ''
    state.leadSelections = []
    state.eqCalls = []
    state.inCalls = []
    state.searchFilters = []
    state.leadOperations = []
    state.tables = []
    state.leadCountModes = []
    state.historyLimits = []
    state.historyOrders = []
  })

  it('loads the first board view without reading interaction history or counting all leads', async () => {
    state.rows = Array.from({ length: 501 }, (_, index) => ({ id: `lead-${index}`, status: 'new' }))
    const result = await listLeads({
      view: 'board',
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })
    expect(result.leads).toHaveLength(500)
    expect(result.boardCapped).toBe(true)
    expect(result.leads[0]).toMatchObject({ activityDeferred: true, recent_interactions: [] })
    expect(state.tables).toEqual(['leads', 'tasks'])
    expect(state.leadCountModes).toEqual([undefined])
    expect(state.historyLimits).toEqual([])
  })

  it('limits recent activity per lead on the current list page', async () => {
    const interaction = (id: string) => ({
      id,
      type: 'call',
      created_at: '2026-01-02T09:00:00Z',
    })
    state.rows = [
      { id: 'lead-1', recent: [interaction('one'), interaction('two'), interaction('three')] },
      { id: 'lead-2', recent: [interaction('four')] },
    ]
    const result = await listLeads({
      view: 'list',
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })

    expect(state.inCalls).toContainEqual(['id', ['lead-1', 'lead-2']])
    expect(state.historyOrders).toEqual([
      { column: 'created_at', ascending: false, referencedTable: 'recent' },
    ])
    expect(state.historyLimits).toEqual([{ rows: 3, referencedTable: 'recent' }])
    expect(result.leads.map((lead) => lead.recent_interactions.map((entry) => entry.id))).toEqual([
      ['one', 'two', 'three'],
      ['four'],
    ])
  })

  it.each(['board', 'list'] as const)(
    'filters the %s by sold product, not by prior interest',
    async (view) => {
      state.rows = [{ id: 'lead-1', status: 'won', won_product: 'abaco' }]
      const result = await listLeads({
        view,
        q: '',
        status: null,
        source: null,
        solutionType: null,
        wonProduct: 'abaco',
        assignee: null,
        attention: null,
        page: 1,
      })

      expect(state.eqCalls).toContainEqual(['won_product', 'abaco'])
      expect(state.eqCalls.map(([column]) => column)).not.toContain('abaco_interest')
      expect(result.leads[0]).toMatchObject({ status: 'won', won_product: 'abaco' })
    },
  )

  it.each(['board', 'list'] as const)(
    'applies all search words on the server before %s pagination',
    async (view) => {
      await listLeads({
        view,
        q: 'García Acme 171525',
        status: 'new',
        source: null,
        solutionType: null,
        assignee: null,
        attention: null,
        page: 2,
      })

      expect(state.searchFilters).toEqual([
        'search_text.ilike."%garcia%"',
        'search_text.ilike."%acme%"',
        'search_text.ilike."%171525%",search_phone.ilike."%171525%"',
      ])
      expect(state.inCalls).toContainEqual(['status', ['new']])
      expect(state.leadOperations).toEqual([
        'search',
        'search',
        'search',
        'order',
        ...(view === 'list' ? ['range'] : ['order']),
      ])
    },
  )

  it('searches a pasted phone without depending on its stored formatting', async () => {
    await listLeads({
      view: 'board',
      q: '+34 671 171 525',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })
    expect(state.searchFilters).toEqual([
      'search_text.ilike."%+34 671 171 525%",search_phone.ilike."%671171525%"',
    ])
  })

  it.each(['board', 'list'] as const)(
    'only selects fields consumed by the %s read model',
    async (view) => {
      await listLeads({
        view,
        q: '',
        status: null,
        source: null,
        solutionType: null,
        assignee: null,
        attention: null,
        page: 1,
      })

      for (const column of [
        'company_size',
        'solution_type',
        'urgency',
        'first_contacted_at',
        'landing_path',
        'landing_ref',
        'landing_subject',
        'conversion_step',
        'utm_campaign',
        'first_landing_path',
        'last_utm_source',
        'last_utm_campaign',
      ]) {
        expect(state.leadSelect.split(', ')).toContain(column)
      }
      for (const column of [
        'calculator_cost',
        'calculator_hours',
        'event_id',
        'utm_content',
        'first_referrer',
        'first_utm_source',
        'first_utm_medium',
        'first_utm_campaign',
        'first_utm_term',
        'first_utm_content',
        'last_landing_path',
        'last_referrer',
        'last_utm_medium',
        'last_utm_term',
        'last_utm_content',
      ]) {
        expect(state.leadSelect.split(', ')).not.toContain(column)
      }
    },
  )

  it('maps the lead logo without embedding billing records', async () => {
    state.rows = [
      {
        id: 'lead-1',
        name: 'María García',
        status: 'new',
        created_at: '2026-07-16T10:00:00.000Z',
        updated_at: '2026-07-16T10:00:00.000Z',
        logo_url: 'https://cdn.example/acme.png',
      },
      {
        id: 'lead-2',
        name: 'Jorge Pérez',
        status: 'new',
        created_at: '2026-07-15T10:00:00.000Z',
        updated_at: '2026-07-15T10:00:00.000Z',
      },
    ]

    const result = await listLeads({
      view: 'board',
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })

    expect(state.leadSelect).toContain('logo_url')
    expect(state.leadSelect).not.toContain('client:clients')
    expect(result.leads[0]?.logo_url).toBe('https://cdn.example/acme.png')
    expect(result.leads[1]?.logo_url).toBeNull()
  })

  it('attaches the soonest pending reminder as the lead next action', async () => {
    state.rows = [
      {
        id: 'lead-1',
        name: 'María García',
        status: 'contacted',
        created_at: '2026-07-16T10:00:00.000Z',
        updated_at: '2026-07-16T10:00:00.000Z',
        client: [],
      },
      {
        id: 'lead-2',
        name: 'Jorge Pérez',
        status: 'contacted',
        created_at: '2026-07-15T10:00:00.000Z',
        updated_at: '2026-07-15T10:00:00.000Z',
        client: [],
      },
    ]
    // Ordered ascending by the query: only the first reminder per lead counts.
    state.tasks = [
      {
        id: 'task-1',
        lead_id: 'lead-1',
        title: 'Enviar email',
        start_at: '2026-07-20T09:00:00.000Z',
        action_type: 'email',
      },
      {
        id: 'task-2',
        lead_id: 'lead-1',
        title: 'Reunión',
        start_at: '2099-07-22T09:00:00.000Z',
        action_type: 'meeting',
      },
    ]

    const result = await listLeads({
      view: 'board',
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })

    expect(result.leads[0]?.next_action).toEqual({
      id: 'task-1',
      title: 'Enviar email',
      remind_at: '2026-07-20T09:00:00.000Z',
      action_type: 'email',
    })
    expect(result.leads[0]?.scheduled_meeting_at).toBe('2099-07-22T09:00:00.000Z')
    expect(result.leads[1]?.next_action).toBeNull()
  })

  it('resolves a Meta lead campaign name from the synced campaign catalog', async () => {
    state.rows = [
      {
        id: 'lead-1',
        name: 'María García',
        status: 'new',
        created_at: '2026-07-16T10:00:00.000Z',
        updated_at: '2026-07-16T10:00:00.000Z',
        utm_campaign: 'campaign-cya',
      },
    ]
    state.campaigns = [{ id: 'campaign-cya', name: 'CYA - PROSP SOFTWARE' }]

    const result = await listLeads({
      view: 'board',
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })

    expect(state.leadSelect).toContain('utm_campaign')
    expect(result.leads[0]?.marketing_campaign_name).toBe('CYA - PROSP SOFTWARE')
  })

  it('limits a notification summary view to its lead ids', async () => {
    await listLeads({
      view: 'board',
      ids: ['lead-1', 'lead-2'],
      q: '',
      status: null,
      source: null,
      solutionType: null,
      assignee: null,
      attention: null,
      page: 1,
    })

    expect(state.inCalls).toContainEqual(['id', ['lead-1', 'lead-2']])
  })
})

describe('getLeadDetail resilience', () => {
  beforeEach(() => {
    state.rows = []
    state.proposalRows = []
    state.proposalPrices = []
    state.proposalPriceQueries = 0
    state.tasks = []
    state.campaigns = []
    state.ads = []
    state.detailLead = { id: 'lead-1', name: 'María García', utm_campaign: null }
    state.detailLeadError = null
    state.linkedClientError = null
    state.linkedClients = []
    state.commercialFilters = []
    state.projectRows = []
    state.invoiceRows = []
    state.companyResearch = null
    state.companyResearchError = null
    state.auditRows = []
    state.auditTimelineError = null
    state.auditTimelineCalls = []
    state.leadSelect = ''
    state.leadSelections = []
    state.inCalls = []
  })

  it('keeps an existing lead available when optional company-research fields are unavailable', async () => {
    state.companyResearchError = 'column company_research does not exist'

    const result = await getLeadDetail('lead-1')

    expect(result?.lead.id).toBe('lead-1')
    expect(result?.companyResearchAvailable).toBe(false)
    expect(result?.lead.company_research).toBeNull()
  })

  it('loads the scoped audit timeline into the typed lead detail read model', async () => {
    state.auditRows = [
      {
        id: 'event-1',
        occurred_at: '2026-10-09T10:00:00.000Z',
        actor_id: 'member-1',
        actor_name: 'Aina',
        action: 'update',
        changed_fields: ['estimated_value'],
        origin: 'backoffice',
      },
    ]

    const result = await getLeadDetail('lead-1')

    expect(state.auditTimelineCalls).toEqual([
      {
        name: 'list_entity_audit_timeline',
        args: { p_entity_type: 'leads', p_entity_id: 'lead-1', p_limit: 50 },
      },
    ])
    expect(result?.auditEvents).toEqual([
      {
        id: 'event-1',
        entityType: 'leads',
        occurredAt: '2026-10-09T10:00:00.000Z',
        actorId: 'member-1',
        actorName: 'Aina',
        action: 'update',
        changedFields: ['estimated_value'],
        origin: 'backoffice',
      },
    ])
  })

  it('keeps the lead detail available when the optional audit timeline RPC fails', async () => {
    state.auditTimelineError = 'audit timeline unavailable'

    const result = await getLeadDetail('lead-1')

    expect(result?.lead.id).toBe('lead-1')
    expect(result?.auditEvents).toEqual([])
  })

  it('does not query proposal prices unless the caller has enabled them', async () => {
    state.proposalRows = [{ id: 'proposal-1', number: 'P-001' }]

    const result = await getLeadDetail('lead-1')

    expect(state.proposalPriceQueries).toBe(0)
    expect(result?.proposals[0]?.total).toBeNull()
  })

  it('loads proposal prices only when explicitly requested', async () => {
    state.proposalRows = [{ id: 'proposal-1', number: 'P-001' }]
    state.proposalPrices = [{ proposal_id: 'proposal-1', total: '1200.00' }]

    const result = await getLeadDetail('lead-1', { includeProposalPrices: true })

    expect(state.proposalPriceQueries).toBe(1)
    expect(result?.proposals[0]?.total).toBe(1200)
  })

  it('queries documents by lead rather than by the active billing record', async () => {
    state.linkedClients = [{ id: 'client-active', name: 'Active', deleted_at: null }]
    state.projectRows = [{ id: 'project-old', name: 'Old project' }]
    state.invoiceRows = [{ id: 'invoice-old', full_number: 'F-001' }]
    state.proposalRows = [{ id: 'proposal-old', title: 'Old proposal' }]

    const result = await getLeadDetail('lead-1')

    expect(result?.linkedClientId).toBe('client-active')
    expect(result?.proposals[0]?.id).toBe('proposal-old')
    expect(result?.projects[0]?.id).toBe('project-old')
    expect(result?.invoices[0]?.id).toBe('invoice-old')
    expect(state.commercialFilters).toEqual([
      { table: 'proposals', column: 'lead_id', value: 'lead-1' },
      { table: 'projects', column: 'lead_id', value: 'lead-1' },
      { table: 'invoices', column: 'lead_id', value: 'lead-1' },
    ])
  })

  it('shows historical documents even if there is no active billing record', async () => {
    state.projectRows = [{ id: 'project-old', name: 'Old project' }]
    state.invoiceRows = [{ id: 'invoice-old', full_number: 'F-001' }]

    const result = await getLeadDetail('lead-1')

    expect(result?.linkedClientId).toBeNull()
    expect(result?.projects[0]?.id).toBe('project-old')
    expect(result?.invoices[0]?.id).toBe('invoice-old')
  })

  it('includes project tasks and project or proposal files without rewriting their ownership', async () => {
    state.relatedFilters.length = 0

    await getLeadDetail('lead-1')

    expect(state.relatedFilters).toEqual([
      { table: 'tasks', filter: 'lead_id.eq."lead-1",lead_project.not.is.null' },
      {
        table: 'attachments',
        filter: 'lead_id.eq."lead-1",lead_project.not.is.null,lead_proposal.not.is.null',
      },
    ])
  })

  it('throws a query failure instead of treating it as a missing lead', async () => {
    state.detailLeadError = 'permission denied for table leads'

    await expect(getLeadDetail('lead-1')).rejects.toThrow('No se pudo cargar el lead.')
  })

  it('does not treat a failed or ambiguous billing lookup as an unlinked lead', async () => {
    state.linkedClientError = 'multiple clients or permission denied'

    await expect(getLeadDetail('lead-1')).rejects.toThrow(
      'No se pudieron cargar los datos de facturación vinculados.',
    )
  })

  it('resolves the Meta ad name from the ID stored in UTM content', async () => {
    state.detailLead = {
      id: 'lead-1',
      name: 'María García',
      utm_campaign: 'campaign-1',
      utm_content: 'ad-1',
    }
    state.campaigns = [{ id: 'campaign-1', name: 'Campaña captación' }]
    state.ads = [{ id: 'ad-1', name: 'Vídeo casos de éxito' }]

    const result = await getLeadDetail('lead-1')

    expect(state.leadSelections.some((selection) => selection.includes('utm_content'))).toBe(true)
    expect(result?.lead.marketing_campaign_name).toBe('Campaña captación')
    expect(result?.lead.marketing_ad_name).toBe('Vídeo casos de éxito')
  })
})
