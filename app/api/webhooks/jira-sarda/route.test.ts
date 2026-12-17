// @vitest-environment node
import { createHmac } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { POST } from './route'

const { env, rpc } = vi.hoisted(() => ({
  env: {
    JIRA_SARDA_WEBHOOK_SECRET: 'synthetic secret used only in unit tests',
    JIRA_SARDA_API_EMAIL: 'jira-test@example.invalid',
    JIRA_SARDA_API_TOKEN: 'synthetic-token',
  },
  rpc: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ serverEnv: () => env }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }))

const updated = '2026-12-12T10:00:00.123+0100'
const originalEvent = {
  webhookEvent: 'jira:issue_updated',
  issue: { key: 'DEV-181', fields: { updated, status: { id: '10000' } } },
  changelog: { items: [{ field: 'status', fieldId: 'status', to: '10000' }] },
}

function signed(body: string, override?: string) {
  const digest = createHmac('sha256', env.JIRA_SARDA_WEBHOOK_SECRET).update(body).digest('hex')
  return new Request('https://app.example.invalid/api/webhooks/jira-sarda', {
    method: 'POST',
    body,
    headers: { 'X-Hub-Signature': override ?? `sha256=${digest}` },
  })
}

function issue(fields = {}) {
  return Response.json({
    key: 'DEV-181',
    fields: {
      updated,
      status: { id: '10001' },
      parent: { key: 'DEV-180', id: '10217' },
      ...fields,
    },
  })
}

describe('Jira Sardà webhook', () => {
  const jira = vi.fn()

  beforeEach(() => {
    jira.mockReset().mockImplementation(() => Promise.resolve(issue()))
    rpc.mockReset().mockResolvedValue({ data: 'updated', error: null })
    vi.stubGlobal('fetch', jira)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('fails closed until the credentials are configured', async () => {
    const original = env.JIRA_SARDA_API_TOKEN
    env.JIRA_SARDA_API_TOKEN = ''
    try {
      expect((await POST(signed(JSON.stringify(originalEvent)))).status).toBe(404)
      expect(jira).not.toHaveBeenCalled()
      expect(rpc).not.toHaveBeenCalled()
    } finally {
      env.JIRA_SARDA_API_TOKEN = original
    }
  })

  it('rejects invalid signatures, malformed JSON and oversized bodies before service access', async () => {
    expect(
      (await POST(signed(JSON.stringify(originalEvent), `sha256=${'0'.repeat(64)}`))).status,
    ).toBe(401)
    expect((await POST(signed('{invalid'))).status).toBe(400)
    expect((await POST(signed(' '.repeat(1_048_577)))).status).toBe(413)
    expect(jira).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each([
    { ...originalEvent, webhookEvent: 'jira:issue_created' },
    { ...originalEvent, issue: { key: 'DEV-194' } },
    { ...originalEvent, changelog: { items: [{ field: 'summary' }] } },
  ])('ignores events other than approved status changes before service access', async (event) => {
    expect((await POST(signed(JSON.stringify(event)))).status).toBe(204)
    expect(jira).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reads the real Jira snapshot instead of trusting the embedded destination status', async () => {
    expect((await POST(signed(JSON.stringify(originalEvent)))).status).toBe(204)
    const [url, options] = jira.mock.calls[0] ?? []
    expect(String(url)).toBe(
      'https://api.atlassian.com/ex/jira/87ab19a8-ba63-4ff9-94b6-b387379c702d/rest/api/3/issue/DEV-181?fields=status%2Cupdated%2Cparent',
    )
    expect(options).toMatchObject({ cache: 'no-store', redirect: 'error' })
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledWith('sync_sarda_jira_task_status', {
      p_issue_key: 'DEV-181',
      p_status_id: '10001',
      p_source_updated_at: '2026-12-12T09:00:00.123Z',
    })
  })

  it('ignores moved issues and retries when Jira is behind the webhook or the database is unavailable', async () => {
    jira.mockResolvedValueOnce(issue({ parent: { key: 'DEV-200', id: '10400' } }))
    expect((await POST(signed(JSON.stringify(originalEvent)))).status).toBe(204)
    expect(rpc).not.toHaveBeenCalled()

    jira.mockResolvedValueOnce(issue({ updated: '2026-12-12T08:59:59.999Z' }))
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect((await POST(signed(JSON.stringify(originalEvent)))).status).toBe(503)
      expect(rpc).not.toHaveBeenCalled()
      rpc.mockResolvedValueOnce({ data: null, error: 'private upstream error' })
      const failed = await POST(signed(JSON.stringify(originalEvent)))
      expect(failed.status).toBe(503)
      expect(await failed.text()).toBe('')
      expect(errorLog.mock.calls.flat()).not.toContain('private upstream error')
    } finally {
      errorLog.mockRestore()
    }
  })
})
