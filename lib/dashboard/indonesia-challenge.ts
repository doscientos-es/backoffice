import { madridToday } from '@/lib/dashboard/goals'
import { computeProposalTotals } from '@/lib/finance'
import {
  maintenancePlanAsLineItem,
  parseMaintenanceOffer,
  selectedMaintenancePlan,
} from '@/lib/proposals/maintenance'

export const INDONESIA_CHALLENGE = {
  memberId: '9dcbb755-e7d4-46e2-9945-47a6d152af58',
  target: 6,
  monthlyPrice: 349,
  startsAt: '2027-01-01T00:00:00+01:00',
  endsBefore: '2027-03-19T00:00:00+01:00',
} as const

type ProposalLine = Parameters<typeof computeProposalTotals>[0][number]

export type IndonesiaChallengeProposal = {
  lead_id: string
  proposal_items: ProposalLine[]
  maintenance_options: unknown
  maintenance_selected_plan_id: string | null
}

export function countIndonesiaClients(proposals: readonly IndonesiaChallengeProposal[]) {
  const clients = new Set<string>()
  for (const proposal of proposals) {
    const offer = parseMaintenanceOffer(proposal.maintenance_options)
    const plan = selectedMaintenancePlan(offer, proposal.maintenance_selected_plan_id)
    const items = plan
      ? [...proposal.proposal_items, maintenancePlanAsLineItem(plan, offer.billing_cycle)]
      : proposal.proposal_items
    if (computeProposalTotals(items).monthly.subtotal === INDONESIA_CHALLENGE.monthlyPrice) {
      clients.add(proposal.lead_id)
    }
  }
  return clients.size
}

export function indonesiaDaysLeft(now: Date) {
  const today = madridToday(now)
  const deadline = madridToday(new Date(INDONESIA_CHALLENGE.endsBefore))
  const todayAsUtc = Date.UTC(today.year, today.month - 1, today.day)
  const deadlineAsUtc = Date.UTC(deadline.year, deadline.month - 1, deadline.day)
  return Math.max(0, (deadlineAsUtc - todayAsUtc) / 86_400_000)
}
