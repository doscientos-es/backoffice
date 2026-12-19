import type { Metadata } from 'next'

import { GoalsHistoryChartLazy } from '@/components/goals/goals-history-chart-lazy'
import { PageHeader } from '@/components/layout/page-header'
import { RecordTable } from '@/components/layout/record-table'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requirePageRole } from '@/lib/auth'
import { formatGoalValue, GOAL_LABELS, GOAL_METRICS } from '@/lib/dashboard/goals'
import { getCompanyGoals, getGoalMonths } from '@/lib/dashboard/queries'
import { cn } from '@/lib/utils'

import { GoalsForm } from './goals-form'

export const metadata: Metadata = { title: 'Metas · Ajustes · doscientos' }
export const dynamic = 'force-dynamic'

export default async function GoalsSettingsPage() {
  await requirePageRole(['owner', 'admin'])
  const [goals, months] = await Promise.all([getCompanyGoals(), getGoalMonths(7)])
  const [, ...past] = months // completed months only, newest first
  const series = GOAL_METRICS.map((metric) => ({
    metric,
    points: [...months].reverse().map(({ month, rows }, i, all) => {
      const row = rows.find((r) => r.metric === metric)
      return {
        month,
        actual: row?.actual ?? 0,
        target: row?.target ?? null,
        current: i === all.length - 1,
      }
    }),
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Metas"
        description="Objetivos mensuales de empresa que se muestran como progreso en el dashboard."
      />
      <Card>
        <CardContent className="pt-6">
          <GoalsForm goals={goals} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Evolución mensual</CardTitle>
        </CardHeader>
        <CardContent>
          <GoalsHistoryChartLazy series={series} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Histórico de metas</CardTitle>
        </CardHeader>
        <CardContent>
          <RecordTable
            title="Histórico de metas"
            view="goals-history"
            placeholder="Buscar mes…"
            totalLabel="Total realizado"
            columns={[
              { key: 'month', label: 'Mes', filter: true },
              ...GOAL_METRICS.map((metric) => ({
                key: metric,
                label: GOAL_LABELS[metric],
                format: metric === 'revenue' ? ('money' as const) : ('number' as const),
                total: metric === 'conversion_rate' ? undefined : ('sum' as const),
              })),
            ]}
            rows={past.map(({ month, rows }) => ({
              id: month,
              cells: {
                month,
                ...Object.fromEntries(
                  rows.map(({ metric, actual, target }) => {
                    const hit = target !== null && actual >= target
                    return [
                      metric,
                      {
                        value: actual,
                        content: (
                          <span
                            key={metric}
                            className={cn(
                              'inline-flex items-baseline gap-1',
                              target != null &&
                                (hit
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-destructive'),
                            )}
                          >
                            {target !== null ? (
                              <span
                                role="img"
                                aria-label={hit ? 'Meta alcanzada' : 'Meta no alcanzada'}
                              >
                                {hit ? '✓' : '✗'}
                              </span>
                            ) : null}
                            {formatGoalValue(metric, actual)}
                            <span className="text-xs text-muted-foreground">
                              {target !== null
                                ? `/ ${formatGoalValue(metric, target)}`
                                : '(sin meta)'}
                            </span>
                          </span>
                        ),
                      },
                    ]
                  }),
                ),
              },
            }))}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            El objetivo de cada mes es el que estaba vigente en ese momento. Los meses anteriores a
            esta función no tienen meta registrada.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
