'use client'

import { Download } from 'lucide-react'
import Link from 'next/link'

import { RecordTable } from '@/components/layout/record-table'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  type CommercialPerformance,
  type DurationSummary,
  formatDuration,
} from '@/lib/leads/commercial-performance'
import { formatEUR } from '@/lib/utils'

const percentage = (value: number | null) => (value === null ? 'Sin datos' : `${value.toFixed(1)}%`)
const TIMINGS: { key: keyof CommercialPerformance['timing']; label: string; definition: string }[] =
  [
    {
      key: 'firstContact',
      label: 'Primer contacto',
      definition: 'Entrada del lead → primer contacto registrado',
    },
    {
      key: 'leadToProposal',
      label: 'Entrega de propuesta',
      definition: 'Entrada del lead → primer envío de propuesta',
    },
    {
      key: 'preparation',
      label: 'Preparación de propuesta',
      definition: 'Creación del borrador → envío',
    },
    {
      key: 'firstView',
      label: 'Primera apertura',
      definition: 'Envío → primera apertura registrada del cliente',
    },
    { key: 'acceptance', label: 'Aceptación', definition: 'Envío → aceptación registrada' },
    { key: 'rejection', label: 'Rechazo', definition: 'Envío → rechazo registrado' },
    {
      key: 'leadToWin',
      label: 'Ciclo de venta',
      definition: 'Entrada del lead ganado → primer cambio a Ganado',
    },
    {
      key: 'delivery',
      label: 'Entrega del proyecto',
      definition: 'Aceptación → firma del albarán de entrega',
    },
    {
      key: 'pendingAge',
      label: 'Espera actual de respuesta',
      definition: 'Envío de propuesta pendiente → ahora',
    },
    {
      key: 'draftAge',
      label: 'Edad actual de borradores',
      definition: 'Creación de borrador pendiente → ahora',
    },
  ]

export function CommercialPerformancePanel({
  performance: p,
  canSeePrices,
  since,
  until,
}: {
  performance: CommercialPerformance
  canSeePrices: boolean
  since: string
  until: string
}) {
  const exportMetrics = () => {
    const report = {
      version: 1,
      exportedAt: new Date().toISOString(),
      window: { since, until },
      methodology: {
        durations:
          'Horas naturales; solo pares de fechas válidos. Media, mediana y P90 (rango más próximo).',
        cohorts:
          'Leads y propuestas creados en el periodo; estado y evolución hasta ahora. Actividad registrada dentro del periodo.',
        attribution:
          'Leads: responsable actual. Propuestas: autor del borrador. Actividad: performed_by.',
        money:
          'Importes de propuestas con IVA, no ingresos cobrados. null significa sin precio visible.',
        coverage: 'Leads activos de la cohorte con al menos un recordatorio pendiente futuro.',
      },
      metrics: p,
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `metricas-comerciales-${since}-${until}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const stats = [
    ['Propuestas creadas', String(p.proposalCount)],
    ['Enviadas', String(p.sent)],
    ['Aceptadas', String(p.accepted)],
    ['Rechazadas', String(p.rejected)],
    ['Pendientes de respuesta', String(p.pending)],
    ['Borradores pendientes', String(p.drafts)],
    ['Apertura / enviadas', percentage(p.viewRate)],
    ['Aceptación / enviadas', percentage(p.acceptanceRate)],
    ['Aceptación / decididas enviadas', percentage(p.decidedAcceptanceRate)],
    ['Seguimiento programado', percentage(p.coverageRate)],
    ['Activos sin recordatorio futuro', String(p.withoutNextStep)],
    ['Pendientes +72 h', String(p.waiting72h)],
    ...(canSeePrices
      ? [
          [
            'Valor aceptado · con IVA',
            p.acceptedValue === null ? 'Sin datos' : formatEUR(p.acceptedValue),
          ],
          [
            'Ticket medio aceptado · con IVA',
            p.averageAcceptedValue === null ? 'Sin datos' : formatEUR(p.averageAcceptedValue),
          ],
          [
            'Valor pendiente · con IVA',
            p.pendingValue === null ? 'Sin datos' : formatEUR(p.pendingValue),
          ],
        ]
      : []),
  ]

  return (
    <section className="flex flex-col gap-4" aria-label="Rendimiento comercial">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Rendimiento comercial</h2>
          <p className="text-sm text-muted-foreground">
            Tiempos, resultados y seguimiento para mejorar el cierre.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/proposals?followup=waiting_72">Revisar pendientes +72 h</Link>
          </Button>
          <Button variant="outline" size="sm" onClick={exportMetrics}>
            <Download className="size-4" />
            Exportar métricas JSON
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Cohortes: {p.leadCount} leads y {p.proposalCount} propuestas creados entre {since} y {until}
        , con su evolución hasta ahora. La actividad corresponde a registros creados en ese periodo.
        El seguimiento mide recordatorios pendientes futuros de los {p.active} leads activos de la
        cohorte.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, value]) => (
          <Card key={label}>
            <CardContent>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Tiempos comerciales</CardTitle>
        </CardHeader>
        <CardContent>
          <RecordTable
            title="Tiempos comerciales"
            view="sales-times"
            placeholder="Buscar tramo…"
            columns={[
              { key: 'stage', label: 'Tramo', filter: true, minWidth: '14rem' },
              { key: 'mean', label: 'Media', align: 'right' },
              { key: 'median', label: 'Mediana', align: 'right' },
              { key: 'p90', label: 'P90', align: 'right' },
              { key: 'count', label: 'Muestras válidas', format: 'number', total: 'sum' },
              { key: 'missing', label: 'Sin fechas', format: 'number', total: 'sum' },
              { key: 'invalid', label: 'Inválidas', format: 'number', total: 'sum' },
            ]}
            totalLabel="Total de muestras"
            rows={TIMINGS.map(({ key, label, definition }) => {
              const timing = p.timing[key]
              return {
                id: key,
                cells: {
                  stage: {
                    value: label,
                    search: definition,
                    content: (
                      <div>
                        <p className="font-medium">{label}</p>
                        <p className="text-xs text-muted-foreground">{definition}</p>
                      </div>
                    ),
                  },
                  mean: { value: timing.meanHours, content: formatDuration(timing.meanHours) },
                  median: {
                    value: timing.medianHours,
                    content: formatDuration(timing.medianHours),
                  },
                  p90: { value: timing.p90Hours, content: formatDuration(timing.p90Hours) },
                  count: timing.count,
                  missing: timing.missing,
                  invalid: timing.invalid,
                },
              }
            })}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Horas y días naturales, no laborables. Mediana = caso central; P90 = tiempo que no
            supera el 90 % de las muestras. Las fechas ausentes, futuras o invertidas no cuentan
            como cero. Las operaciones aún pendientes no se incluyen en los tiempos de aceptación o
            entrega: su espera se muestra aparte.
            {p.manualAcceptances > 0
              ? ` Hay ${p.manualAcceptances} aceptaciones sin envío registrado, excluidas del tiempo envío → aceptación.`
              : ''}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Resultados por responsable</CardTitle>
        </CardHeader>
        <CardContent>
          <RecordTable
            title="Resultados por responsable"
            view="sales-people"
            placeholder="Buscar responsable…"
            empty="Sin actividad comercial en esta cohorte."
            columns={[
              { key: 'name', label: 'Responsable', filter: true },
              { key: 'leads', label: 'Leads', format: 'number', total: 'sum' },
              { key: 'won', label: 'Ganados', format: 'number', total: 'sum' },
              {
                key: 'conversion',
                label: 'Conversión',
                format: 'percent',
                total: { numerator: 'won', denominator: 'leads', scale: 100 },
              },
              { key: 'sent', label: 'Enviadas', format: 'number', total: 'sum' },
              { key: 'accepted', label: 'Aceptadas', format: 'number', total: 'sum' },
              ...(canSeePrices
                ? [
                    {
                      key: 'value',
                      label: 'Valor aceptado',
                      format: 'money' as const,
                      total: 'sum' as const,
                    },
                  ]
                : []),
              { key: 'contact', label: 'Primer contacto', align: 'right' },
              { key: 'preparation', label: 'Preparación', align: 'right' },
              { key: 'acceptance', label: 'Aceptación', align: 'right' },
              { key: 'covered', label: 'Con seguimiento', format: 'number', total: 'sum' },
              { key: 'active', label: 'Activos', format: 'number', total: 'sum' },
              { key: 'calls', label: 'Llamadas', format: 'number', total: 'sum' },
              { key: 'emails', label: 'Emails', format: 'number', total: 'sum' },
              { key: 'meetings', label: 'Reuniones', format: 'number', total: 'sum' },
            ]}
            rows={p.byMember.map((m) => ({
              id: m.id ?? 'unassigned',
              cells: {
                name: m.name,
                leads: m.leads,
                won: m.won,
                conversion: { value: m.conversionRate, content: percentage(m.conversionRate) },
                sent: m.sent,
                accepted: m.accepted,
                ...(canSeePrices ? { value: m.acceptedValue } : {}),
                contact: {
                  value: m.firstContact.medianHours,
                  content: <SampleMedian value={m.firstContact} />,
                },
                preparation: {
                  value: m.preparation.medianHours,
                  content: <SampleMedian value={m.preparation} />,
                },
                acceptance: {
                  value: m.acceptance.medianHours,
                  content: <SampleMedian value={m.acceptance} />,
                },
                covered: m.covered,
                active: m.active,
                calls: m.calls,
                emails: m.emails,
                meetings: m.meetings,
              },
            }))}
          />
          <p className="mt-3 text-xs text-muted-foreground">
            Cada lead cuenta para su responsable actual, cada propuesta para su autor y cada
            actividad para quien la registró. Los tiempos muestran la mediana y el tamaño de la
            muestra.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Actividad registrada: {p.calls} llamadas · {p.emails} emails enviados · {p.replies}{' '}
            emails recibidos · {p.meetings} reuniones. Una apertura no prueba intención de compra.
            Una aceptación no equivale a cobro.
            {canSeePrices
              ? ` Importes disponibles en ${p.pricedAccepted} de ${p.accepted} propuestas aceptadas; el ticket medio solo usa esas propuestas.`
              : ''}
          </p>
        </CardContent>
      </Card>
    </section>
  )
}

function SampleMedian({ value }: { value: DurationSummary }) {
  return (
    <span>
      {formatDuration(value.medianHours)}{' '}
      <span className="text-xs text-muted-foreground">(n={value.count})</span>
    </span>
  )
}
