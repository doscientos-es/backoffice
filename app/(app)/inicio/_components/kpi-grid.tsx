import { FileText as FileSignature, Inbox, Target, TrendingUp } from 'lucide-react'

import { StatCard } from '@/components/layout/stat-card'
import { getCompanyGoals, getDashboardKpis } from '@/lib/dashboard/queries'
import type { DashboardRange } from '@/lib/dashboard/types'
import { cn, formatEUR } from '@/lib/utils'
import { computeTrend, describeRange, resolveDateRange } from '@/lib/utils/date'

type KpiGridProps = {
  range: DashboardRange
  showFinance: boolean
  showLeads: boolean
}

export async function KpiGrid({ range, showFinance, showLeads }: KpiGridProps) {
  const dateRange = resolveDateRange(range)
  const [kpis, goals] = await Promise.all([
    getDashboardKpis(dateRange, { showFinance, showLeads, showProposalPrices: false }),
    getCompanyGoals(),
  ])
  const rangeLabel = describeRange(range)

  const conversionPct = Math.round(kpis.conversionRate * 1000) / 10

  return (
    <div
      className={cn(
        'grid min-w-0 gap-3 sm:grid-cols-2',
        showLeads
          ? showFinance
            ? 'xl:grid-cols-4'
            : 'lg:grid-cols-3'
          : !showFinance && 'sm:grid-cols-1',
      )}
    >
      {showLeads ? (
        <StatCard
          label="Leads nuevos"
          value={kpis.leadsNew}
          tone="info"
          icon={Inbox}
          href="/leads"
          hint={rangeLabel}
          trend={goals.leads_new ? undefined : computeTrend(kpis.leadsNew, kpis.leadsNewPrev)}
          goal={goals.leads_new ? { current: kpis.leadsNew, target: goals.leads_new } : undefined}
        />
      ) : null}
      <StatCard
        label="Propuestas abiertas"
        value={kpis.proposalsOpen}
        tone="info"
        icon={FileSignature}
        href="/proposals"
        hint={rangeLabel}
        trend={computeTrend(kpis.proposalsOpen, kpis.proposalsOpenPrev)}
      />
      {showFinance ? (
        <StatCard
          label="Facturación"
          value={formatEUR(kpis.monthRevenue)}
          tone="success"
          icon={TrendingUp}
          href="/finance"
          hint={rangeLabel}
          trend={goals.revenue ? undefined : computeTrend(kpis.monthRevenue, kpis.monthRevenuePrev)}
          goal={goals.revenue ? { current: kpis.monthRevenue, target: goals.revenue } : undefined}
        />
      ) : null}
      {showLeads ? (
        <StatCard
          label="Conversión"
          value={`${conversionPct.toFixed(1)}%`}
          tone="success"
          icon={Target}
          href="/leads/analytics"
          hint={`leads ganados · ${rangeLabel}`}
          goal={
            goals.conversion_rate
              ? { current: kpis.conversionRate, target: goals.conversion_rate }
              : undefined
          }
          trend={computeTrend(kpis.conversionRate * 100, kpis.conversionRatePrev * 100)}
        />
      ) : null}
    </div>
  )
}
