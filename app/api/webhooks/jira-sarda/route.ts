import { NextResponse } from 'next/server'

import { serverEnv } from '@/lib/env'
import {
  getCurrentSardaJiraStatus,
  parseJiraStatusEvent,
  readJiraWebhookBody,
  verifyJiraWebhook,
} from '@/lib/integrations/sarda-jira'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const env = serverEnv()
  if (
    env.JIRA_SARDA_WEBHOOK_SECRET.length < 32 ||
    !env.JIRA_SARDA_API_EMAIL ||
    !env.JIRA_SARDA_API_TOKEN
  ) {
    return new NextResponse(null, { status: 404 })
  }

  const signature = request.headers.get('x-hub-signature')
  if (!signature) return new NextResponse(null, { status: 401 })

  const body = await readJiraWebhookBody(request).catch(() => undefined)
  if (body === undefined) return new NextResponse(null, { status: 400 })
  if (body === null) return new NextResponse(null, { status: 413 })
  if (!verifyJiraWebhook(body, signature, env.JIRA_SARDA_WEBHOOK_SECRET)) {
    return new NextResponse(null, { status: 401 })
  }

  const event = parseJiraStatusEvent(body)
  if (event.kind === 'invalid') return new NextResponse(null, { status: 400 })
  if (event.kind === 'ignored') return new NextResponse(null, { status: 204 })

  try {
    const current = await getCurrentSardaJiraStatus(
      event.key,
      { email: env.JIRA_SARDA_API_EMAIL, token: env.JIRA_SARDA_API_TOKEN },
      event.updated,
    )
    if (!current) return new NextResponse(null, { status: 204 })

    const { data: outcome, error } = await createAdminClient().rpc('sync_sarda_jira_task_status', {
      p_issue_key: event.key,
      p_status_id: current.statusId,
      p_source_updated_at: current.updated,
    })
    if (error) throw new Error('Jira status RPC failed')

    if (outcome === 'ambiguous' || outcome === 'unlinked' || outcome === 'unmapped') {
      console.warn('[jira-sarda] status not applied', { issue: event.key, outcome })
    }
    return new NextResponse(null, { status: 204 })
  } catch {
    // Atlassian retries 503. Do not expose or log payloads, headers or raw dependency errors.
    console.error('[jira-sarda] temporary status sync failure', { issue: event.key })
    return new NextResponse(null, { status: 503 })
  }
}
