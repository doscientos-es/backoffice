import { createHmac, timingSafeEqual } from 'node:crypto'

import { z } from 'zod'

export const SardaIssueKey = z.string().regex(/^DEV-(?:18[1-9]|19[0-3])$/)
const JiraTimestamp = z
  .string()
  .transform((value) => value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  .pipe(z.iso.datetime({ offset: true }))
  .refine((value) => Number.isFinite(Date.parse(value)))

const WebhookEvent = z.object({
  webhookEvent: z.string(),
  issue: z
    .object({
      key: z.string(),
      fields: z.object({ updated: JiraTimestamp.optional() }).optional(),
    })
    .optional(),
  changelog: z
    .object({ items: z.array(z.object({ field: z.string(), fieldId: z.string().optional() })) })
    .optional(),
})

const JiraIssue = z.object({
  key: z.string(),
  fields: z.object({
    updated: JiraTimestamp,
    parent: z.object({ key: z.string(), id: z.string() }).nullable().optional(),
    status: z.object({ id: z.string().regex(/^[0-9]+$/) }),
  }),
})

const MAX_WEBHOOK_BYTES = 1_048_576
const JIRA_API = 'https://api.atlassian.com/ex/jira/87ab19a8-ba63-4ff9-94b6-b387379c702d/rest/api/3'

export async function readJiraWebhookBody(request: Request): Promise<Buffer | null> {
  const reader = request.body?.getReader()
  if (!reader) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let length = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks, length)
      length += value.byteLength
      if (length > MAX_WEBHOOK_BYTES) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
}

export function verifyJiraWebhook(body: Buffer, signature: string | null, secret: string): boolean {
  const hex = signature?.match(/^sha256=([a-f0-9]{64})$/i)?.[1]
  if (!hex || !secret) return false
  const calculated = createHmac('sha256', secret).update(body).digest()
  return timingSafeEqual(calculated, Buffer.from(hex, 'hex'))
}

export function parseJiraStatusEvent(body: Buffer) {
  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
  } catch {
    return { kind: 'invalid' } as const
  }
  const parsed = WebhookEvent.safeParse(payload)
  if (!parsed.success) return { kind: 'invalid' } as const

  const { webhookEvent, issue, changelog } = parsed.data
  const key = SardaIssueKey.safeParse(issue?.key)
  if (
    webhookEvent !== 'jira:issue_updated' ||
    !key.success ||
    !changelog?.items.some(({ field, fieldId }) => (fieldId ?? field) === 'status')
  ) {
    return { kind: 'ignored' } as const
  }

  return { kind: 'status', key: key.data, updated: issue?.fields?.updated } as const
}

export async function getCurrentSardaJiraStatus(
  key: string,
  config: { email: string; token: string },
  minUpdated?: string,
) {
  const issueKey = SardaIssueKey.parse(key)
  const url = new URL(`${JIRA_API}/issue/${issueKey}`)
  url.searchParams.set('fields', 'status,updated,parent')
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString('base64')}`,
    },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) throw new Error('Jira issue lookup failed')

  const issue = JiraIssue.parse(await response.json())
  if (issue.key !== issueKey) throw new Error('Jira issue key mismatch')

  const { status, parent, updated } = issue.fields
  if (parent?.key !== 'DEV-180' || parent.id !== '10217') return null

  if (minUpdated && Date.parse(updated) < Date.parse(minUpdated)) {
    throw new Error('Jira returned a snapshot older than the status event')
  }

  return { statusId: status.id, updated: new Date(updated).toISOString() }
}
