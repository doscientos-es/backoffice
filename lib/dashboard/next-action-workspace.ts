import 'server-only'
import { isGoogleEnabled, serverEnv } from '@/lib/env'
import { GOOGLE_SCOPES, googleFetch } from '@/lib/google/client'

import { shiftDay } from './next-action-rules'
import {
  madridTime,
  verifiedWorkspaceEmail,
  type AgendaEvent,
  type ContactSignal,
  type SourceState,
} from './next-action-signals'

type WorkspaceResult<T> = { state: SourceState; items: T[] }
type Contact = { id: string; email: string | null }
const BUDGET_MS = 4_500
const CONTACT_LIMIT = 40
const MESSAGE_LIMIT = 40

/** Only these exact addresses may enter a Gmail search expression. */
function safeEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase()
  return email && /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ? email : null
}

async function bounded<T>(
  fn: (deadline: number) => Promise<WorkspaceResult<T>>,
): Promise<WorkspaceResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      fn(Date.now() + BUDGET_MS).catch((): WorkspaceResult<T> => ({
        state: 'unavailable',
        items: [],
      })),
      new Promise<WorkspaceResult<T>>((resolve) => {
        timer = setTimeout(() => resolve({ state: 'unavailable', items: [] }), BUDGET_MS)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

type GmailMetadata = {
  id: string
  labelIds?: string[]
  internalDate?: string
  payload?: { headers?: { name?: string; value?: string }[] }
}

/** Live metadata only, for a bounded set of unambiguous contacts owned by the authenticated user. */
async function gmailSignals(
  subject: string,
  contacts: Contact[],
  deadline: number,
): Promise<WorkspaceResult<ContactSignal>> {
  const map = new Map<string, string[]>()
  for (const contact of contacts) {
    const email = safeEmail(contact.email)
    if (email && email !== subject) map.set(email, [...(map.get(email) ?? []), contact.id])
  }
  const unique = [...map].filter(([, ids]) => ids.length === 1)
  const selected = unique.slice(0, CONTACT_LIMIT)
  if (!selected.length) return { state: map.size ? 'truncated' : 'ok', items: [] }
  const byEmail = new Map(selected.map(([email, ids]) => [email, ids[0]]))
  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages')
  url.searchParams.set(
    'q',
    `newer_than:14d -in:trash -in:spam -label:drafts {${selected.flatMap(([email]) => ['from:' + email, 'to:' + email, 'cc:' + email]).join(' ')}}`,
  )
  url.searchParams.set('maxResults', String(MESSAGE_LIMIT))
  url.searchParams.set('fields', 'messages/id,nextPageToken')
  const listing = await googleFetch<{ messages?: { id: string }[]; nextPageToken?: string }>(
    subject,
    [GOOGLE_SCOPES.gmail],
    url.toString(),
  )
  const items: ContactSignal[] = []
  let partial = Boolean(
    listing.nextPageToken || unique.length > CONTACT_LIMIT || unique.length !== map.size,
  )
  const messages = (listing.messages ?? []).slice(0, MESSAGE_LIMIT)
  for (let offset = 0; offset < messages.length; offset += 8) {
    if (Date.now() >= deadline) {
      partial = true
      break
    }
    const settled = await Promise.allSettled(
      messages.slice(offset, offset + 8).map(async ({ id }) => {
        const metadataUrl = new URL(
          'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + encodeURIComponent(id),
        )
        metadataUrl.searchParams.set('format', 'metadata')
        for (const header of ['From', 'To', 'Cc', 'Auto-Submitted', 'Precedence', 'List-Id'])
          metadataUrl.searchParams.append('metadataHeaders', header)
        metadataUrl.searchParams.set('fields', 'id,labelIds,internalDate,payload/headers')
        const msg = await googleFetch<GmailMetadata>(
          subject,
          [GOOGLE_SCOPES.gmail],
          metadataUrl.toString(),
        )
        if (msg.labelIds?.some((label) => ['DRAFT', 'TRASH', 'SPAM'].includes(label))) return []
        const header = (name: string) =>
          msg.payload?.headers?.find((item) => item.name?.toLowerCase() === name)?.value ?? ''
        if (
          (header('auto-submitted') && header('auto-submitted').toLowerCase() !== 'no') ||
          /^(bulk|list|junk)$/i.test(header('precedence')) ||
          header('list-id')
        )
          return []
        const at = Number(msg.internalDate)
        if (!Number.isFinite(at) || at <= 0) return []
        const outgoing = msg.labelIds?.includes('SENT') === true
        const addresses =
          (outgoing ? header('to') + ',' + header('cc') : header('from')).match(
            /[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}/gi,
          ) ?? []
        const leadIds = new Set(
          addresses
            .map((email) => byEmail.get(email.toLowerCase()))
            .filter((lead): lead is string => Boolean(lead)),
        )
        return [...leadIds].map((leadId): ContactSignal => ({
          leadId,
          direction: outgoing ? 'outgoing' : 'incoming',
          at: new Date(at).toISOString(),
          source: 'gmail',
        }))
      }),
    )
    for (const result of settled) {
      if (result.status === 'fulfilled') items.push(...result.value)
      else partial = true
    }
  }
  return { state: partial ? 'truncated' : 'ok', items }
}

type CalendarResponse = {
  nextPageToken?: string
  items?: {
    id: string
    summary?: string
    status?: string
    transparency?: string
    visibility?: string
    start?: { dateTime?: string; date?: string }
    end?: { dateTime?: string; date?: string }
    attendees?: { self?: boolean; responseStatus?: string }[]
  }[]
}

async function ownCalendar(subject: string, day: string): Promise<WorkspaceResult<AgendaEvent>> {
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
  url.searchParams.set('timeMin', madridTime(day, 0).toISOString())
  url.searchParams.set('timeMax', madridTime(shiftDay(day, 2), 0).toISOString())
  url.searchParams.set('singleEvents', 'true')
  url.searchParams.set('orderBy', 'startTime')
  url.searchParams.set('maxResults', '100')
  url.searchParams.set(
    'fields',
    'nextPageToken,items(id,summary,status,transparency,visibility,start,end,attendees(self,responseStatus))',
  )
  const data = await googleFetch<CalendarResponse>(
    subject,
    [GOOGLE_SCOPES.calendar],
    url.toString(),
  )
  const items = (data.items ?? []).flatMap((event): AgendaEvent[] => {
    const start = event.start?.dateTime ?? event.start?.date
    const end = event.end?.dateTime ?? event.end?.date
    if (
      !start ||
      event.status === 'cancelled' ||
      event.attendees?.some((a) => a.self && a.responseStatus === 'declined')
    )
      return []
    const privateEvent = event.visibility === 'private' || event.visibility === 'confidential'
    return [
      {
        id: event.id,
        title: privateEvent
          ? 'Evento privado'
          : event.summary?.slice(0, 180) || 'Evento de Calendar',
        start,
        end: end ?? null,
        allDay: !event.start?.dateTime,
        busy: event.transparency !== 'transparent',
        private: privateEvent,
        source: 'google_calendar',
        href: '/calendar',
      },
    ]
  })
  return { state: data.nextPageToken ? 'truncated' : 'ok', items }
}

export async function readWorkspaceSignals(input: {
  authEmail?: string | null
  memberEmail?: string | null
  day: string
  contacts: Contact[]
  own: boolean
  allowGmail: boolean
}) {
  const empty = (state: SourceState) => ({
    gmail: { state, items: [] as ContactSignal[] },
    calendar: { state, items: [] as AgendaEvent[] },
  })
  if (!input.own) return empty('not_permitted')
  if (!isGoogleEnabled()) return empty('not_configured')
  const subject = verifiedWorkspaceEmail(
    input.authEmail,
    input.memberEmail,
    serverEnv().GOOGLE_WORKSPACE_DOMAIN,
  )
  if (!subject) return empty('not_permitted')
  const [gmail, calendar] = await Promise.all([
    input.allowGmail
      ? bounded((deadline) => gmailSignals(subject, input.contacts, deadline))
      : Promise.resolve({ state: 'not_permitted' as const, items: [] as ContactSignal[] }),
    bounded(() => ownCalendar(subject, input.day)),
  ])
  return { gmail, calendar }
}
