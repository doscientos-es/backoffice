import { ArrowRight, CalendarClock } from 'lucide-react'
import Link from 'next/link'
import { cache } from 'react'

import { listQuarterlyAdvisorDeliveries } from '@/lib/exports/quarterly-advisor'
import {
  madridToday,
  QUARTERLY_ADVISOR_EMAIL,
  quarterlyHandoff,
  recentClosedQuarters,
} from '@/lib/finance/quarterly-handoff'
import type { FinanceRange } from '@/lib/finance/range'

import { QuarterlyHandoffCard } from './quarterly-handoff-card'

const getHandoff = cache(async () => {
  const today = madridToday()
  const deliveries = await listQuarterlyAdvisorDeliveries(24)
  const sent = deliveries.filter((delivery) => !delivery.mocked)
  const lastSentAt = (year: number, quarter: number) =>
    sent.find((delivery) => delivery.year === year && delivery.quarter === quarter)?.created_at ??
    null

  const handoff = quarterlyHandoff(today, (period) =>
    Boolean(lastSentAt(period.year, period.quarter)),
  )
  const quarters = recentClosedQuarters(today).map((period) => ({
    year: period.year,
    quarter: period.quarter,
    label: period.label,
    sentAt: lastSentAt(period.year, period.quarter),
  }))
  return { handoff, quarters }
})

export async function QuarterlyHandoffReminder({ range }: { range: FinanceRange }) {
  const { handoff } = await getHandoff()
  if (handoff.status !== 'due' && handoff.status !== 'overdue') return null
  const query = range === 'quarter' ? '' : `?range=${range}`
  return (
    <Link
      href={`/finance/cierre-trimestral${query}`}
      className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:bg-muted/50"
    >
      <span className="inline-flex items-center gap-2">
        <CalendarClock aria-hidden className="size-4 shrink-0 text-muted-foreground" /> Envío
        pendiente a gestoría · {handoff.period.label}
      </span>
      <span className="inline-flex items-center gap-1 font-medium text-primary">
        Ir al cierre <ArrowRight aria-hidden className="size-4" />
      </span>
    </Link>
  )
}

export async function QuarterlyHandoff({ canSend }: { canSend: boolean }) {
  const { handoff, quarters } = await getHandoff()
  return (
    <QuarterlyHandoffCard
      handoff={handoff}
      quarters={quarters}
      advisorEmail={QUARTERLY_ADVISOR_EMAIL}
      canSend={canSend}
    />
  )
}
