import { hasMfaAccess, requireUser } from '@/lib/auth'
import { getNextActions } from '@/lib/dashboard/next-actions'
import type { ActionCenterItem } from '@/lib/dashboard/types'
import { can } from '@/lib/permissions'
import { createServerClient } from '@/lib/supabase/server'

import { ActionCenter } from './action-center'

export async function ActionCenterWidget() {
  const user = await requireUser()
  const db = await createServerClient()
  const includeBusiness = can(user.role, 'team.manage')
    ? await hasMfaAccess(user.id)
    : can(user.role, 'finance.read')
  const {
    data: { user: auth },
  } = await db.auth.getUser()
  const brief = await getNextActions(db, {
    member: user,
    actor: user,
    includeBusiness,
    limit: 6,
    authEmail: auth?.id === user.id && auth.email_confirmed_at ? auth.email : null,
  })
  const items: ActionCenterItem[] = [...brief.focus, ...brief.shared]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((action) => ({
      id: action.id,
      kind: action.kind,
      title: action.title,
      detail: action.reason,
      href: action.href,
      actionLabel: action.nextStep,
      occurredAt: action.date,
      severity: action.score >= 80 ? 'urgent' : action.score >= 60 ? 'high' : 'normal',
    }))
  const agenda = [
    ...brief.agendaToday
      .filter(
        (event) =>
          event.allDay || Date.parse(event.end ?? event.start) >= Date.parse(brief.generatedAt),
      )
      .map((event) => ({ ...event, dayLabel: 'Hoy' })),
    ...brief.agendaTomorrow.map((event) => ({ ...event, dayLabel: 'Mañana' })),
  ].slice(0, 3)
  const partial = Object.values(brief.sources).some(
    (state) => state === 'unavailable' || state === 'truncated',
  )
  if (!items.length && brief.sources.tasks === 'unavailable')
    throw new Error('Priorities unavailable')
  return (
    <ActionCenter
      items={items}
      total={items.length}
      agenda={agenda}
      nextSlot={brief.availability.slots[0]}
      partial={
        partial ||
        brief.morePersonal ||
        brief.moreShared ||
        brief.focus.length + brief.shared.length > items.length
      }
    />
  )
}
