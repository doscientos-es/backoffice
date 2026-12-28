'use client'

import { ArrowDownRight, ArrowUpRight, ExternalLink, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { Card, CardContent } from '@/components/ui/card'
import { shiftDate, type Opportunity, type SearchIntent } from '@/lib/seo/model'
import type { getSeoReport } from '@/lib/seo/report'

type Report = Awaited<ReturnType<typeof getSeoReport>>
type Metric = 'clicks' | 'impressions' | 'ctr' | 'position'
const fmt = (value: number | null | undefined, digits = 0) =>
  value == null
    ? '—'
    : new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value)
const pct = (value: number | null | undefined) => (value == null ? '—' : fmt(value * 100, 2) + '%')
const eur = (value: number | null | undefined) =>
  value == null
    ? '—'
    : new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value)
const date = (value: string) =>
  new Date(value + 'T12:00:00Z').toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
const labels: Record<Metric, string> = {
  clicks: 'Clics',
  impressions: 'Impresiones',
  ctr: 'CTR',
  position: 'Posición media',
}
const intentLabels: Record<SearchIntent, string> = {
  brand: 'Marca propia',
  client_navigation: 'Marca de cliente',
  commercial: 'Comercial',
  informational: 'Informativa',
  unknown: 'Sin clasificar',
}
const pageLabels = {
  commercial: 'Servicio / solución',
  case_study: 'Caso de éxito',
  content: 'Contenido',
  company: 'Corporativa',
  other: 'Otra',
}
const actionLabels: Record<Opportunity['kind'], string> = {
  near_first_page: 'Mejorar posición',
  commercial_visibility: 'Oportunidad comercial',
  low_ctr: 'Mejorar CTR',
  decline: 'Investigar caída',
  query_overlap: 'Revisar solapamiento',
  technical: 'Revisión técnica',
  conversion_review: 'Revisar conversión',
}
function delta(
  value: number | null | undefined,
  previous: number | null | undefined,
  metric: Metric,
) {
  if (value == null || previous == null) return null
  const difference = value - previous
  const label =
    metric === 'ctr'
      ? fmt(Math.abs(difference) * 100, 2) + ' pp'
      : metric === 'position'
        ? fmt(Math.abs(difference), 1) + ' pos.'
        : previous > 0
          ? fmt(Math.abs(difference / previous) * 100, 1) + '%'
          : fmt(Math.abs(difference))
  return { difference, label, good: metric === 'position' ? difference < 0 : difference > 0 }
}
function Change({
  value,
  previous,
  metric,
}: {
  value?: number | null
  previous?: number | null
  metric: Metric
}) {
  const change = delta(value, previous, metric)
  if (!change) return <span className="text-muted-foreground">—</span>
  const Icon = change.difference < 0 ? ArrowDownRight : ArrowUpRight
  return (
    <span
      className={
        'inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ' +
        (change.difference === 0
          ? 'text-muted-foreground'
          : change.good
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-red-600 dark:text-red-400')
      }
    >
      {change.difference !== 0 && <Icon aria-hidden="true" className="size-3.5" />}
      {change.difference > 0 ? '+' : change.difference < 0 ? '−' : ''}
      {change.label}
    </span>
  )
}
const buttonClass = (active: boolean) =>
  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors ' +
  (active
    ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
    : 'text-muted-foreground hover:text-foreground')
const th = 'whitespace-nowrap px-3 py-2.5 text-right font-medium text-muted-foreground'
const td = 'whitespace-nowrap px-3 py-3 text-right tabular-nums'
function PageLink({ path }: { path: string }) {
  if (!path.startsWith('/') || path.startsWith('//')) return <span>{path}</span>
  return (
    <a
      className="inline-flex max-w-full items-center gap-1 font-medium hover:underline"
      href={'https://doscientos.es' + path}
      target="_blank"
      rel="noreferrer"
    >
      <span className="break-all">{path}</span>
      <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
    </a>
  )
}

export function SeoDashboard({ report }: { report: Report }) {
  const [metric, setMetric] = useState<Metric>('clicks')
  const [expanded, setExpanded] = useState(false)
  const gsc = report.searchConsole.data
  const current = gsc?.total
  const previous = gsc?.previous
  const ga4 = report.analytics.data
  const crm = report.crm.data
  const chart = useMemo(() => {
    const currentRows = new Map(gsc?.daily.map((row) => [row.keys?.[0], row]) ?? [])
    const priorRows = new Map(gsc?.previousDaily.map((row) => [row.keys?.[0], row]) ?? [])
    return Array.from({ length: report.period.days }, (_, i) => {
      const now = shiftDate(report.period.from, i)
      const before = shiftDate(report.period.previousFrom, i)
      return {
        day: date(now),
        previousDay: date(before),
        actual: currentRows.get(now)?.[metric] ?? null,
        prior: priorRows.get(before)?.[metric] ?? null,
      }
    })
  }, [gsc, metric, report.period])
  const formatMetric = (value: number, active = metric) =>
    active === 'ctr' ? pct(value) : fmt(value, active === 'position' ? 1 : 0)
  const breakdown = gsc?.intentBreakdown ?? []
  const visibleImpressions = breakdown.reduce((sum, item) => sum + item.impressions, 0)
  return (
    <div className="space-y-5">
      {report.signals.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {report.signals.map((signal) => (
            <Card
              key={signal.title}
              className={signal.tone === 'review' ? 'border-amber-500/40' : 'border-primary/30'}
            >
              <CardContent className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {signal.sources.join(' + ')}
                </p>
                <h2 className="text-base font-semibold">{signal.title}</h2>
                <p className="text-sm">{signal.evidence}</p>
                <p className="text-sm text-muted-foreground">{signal.nextStep}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(Object.keys(labels) as Metric[]).map((key) => (
          <button
            type="button"
            key={key}
            onClick={() => setMetric(key)}
            aria-pressed={metric === key}
            className={
              'min-w-0 rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-primary ' +
              (metric === key ? 'border-primary/60 ring-1 ring-primary/20' : 'border-border')
            }
          >
            <div className="text-sm font-medium text-muted-foreground">{labels[key]}</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">
              {current?.[key] == null ? '—' : formatMetric(current[key], key)}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
              <Change value={current?.[key]} previous={previous?.[key]} metric={key} />
              <span className="text-xs text-muted-foreground">vs. periodo anterior</span>
            </div>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Visibilidad orgánica</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {date(report.period.from)} – {date(report.period.to)} frente a{' '}
                  {date(report.period.previousFrom)} – {date(report.period.previousTo)}
                </p>
              </div>
              <fieldset className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
                <legend className="sr-only">Métrica del gráfico</legend>
                {(Object.keys(labels) as Metric[]).map((key) => (
                  <button
                    type="button"
                    key={key}
                    className={buttonClass(metric === key)}
                    onClick={() => setMetric(key)}
                    aria-pressed={metric === key}
                  >
                    {labels[key]}
                  </button>
                ))}
              </fieldset>
            </div>
            {gsc ? (
              <>
                <div
                  className="h-[245px] w-full min-w-0"
                  role="img"
                  aria-label={labels[metric] + ' diarios, periodo actual frente al anterior'}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chart} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                      <CartesianGrid
                        vertical={false}
                        stroke="var(--border)"
                        strokeDasharray="3 3"
                      />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        tickLine={false}
                        axisLine={false}
                        minTickGap={28}
                      />
                      <YAxis
                        reversed={metric === 'position'}
                        tickFormatter={(value) => formatMetric(Number(value))}
                        tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
                        axisLine={false}
                        tickLine={false}
                        width={49}
                      />
                      <Tooltip
                        contentStyle={{
                          background: 'var(--card)',
                          borderColor: 'var(--border)',
                          borderRadius: 10,
                          color: 'var(--foreground)',
                        }}
                        formatter={(value) => formatMetric(Number(value))}
                        labelFormatter={(label, payload) =>
                          String(label) +
                          ' · anterior: ' +
                          (payload?.[0]?.payload?.previousDay ?? '—')
                        }
                      />
                      <Line
                        type="linear"
                        dataKey="prior"
                        name="Anterior"
                        stroke="var(--muted-foreground)"
                        strokeWidth={1.5}
                        strokeDasharray="5 5"
                        dot={false}
                        isAnimationActive={false}
                      />
                      <Line
                        type="linear"
                        dataKey="actual"
                        name="Actual"
                        stroke="var(--primary)"
                        strokeWidth={2.5}
                        dot={
                          report.period.days === 28
                            ? { r: 2, fill: 'var(--primary)', strokeWidth: 0 }
                            : false
                        }
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <span className="w-6 border-t-2 border-primary" /> Periodo actual
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="w-6 border-t-2 border-dashed border-muted-foreground" />{' '}
                    Periodo anterior
                  </span>
                  <span>Huecos = datos no disponibles</span>
                  {gsc.comparisonPartial && <span>Comparativa diaria o por consulta parcial</span>}
                </div>
              </>
            ) : (
              <p className="py-16 text-center text-sm text-muted-foreground">
                Search Console no disponible.
              </p>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Prioridades SEO</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ordenadas por relevancia y evidencia
                </p>
              </div>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                {report.actions.length}
              </span>
            </div>
            {report.actions.length ? (
              <div className="divide-y">
                {report.actions.slice(0, expanded ? undefined : 3).map((action) => (
                  <article
                    key={action.kind + action.page + action.evidence}
                    className="space-y-1.5 py-3 first:pt-1"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          'rounded-md px-2 py-0.5 text-[11px] font-medium ' +
                          (action.priority >= 85
                            ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                            : 'bg-muted text-muted-foreground')
                        }
                      >
                        {action.priority >= 85 ? 'Alta' : 'Media'}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {actionLabels[action.kind]}
                      </span>
                    </div>
                    <div className="text-sm">
                      <PageLink path={action.page} />
                    </div>
                    {action.query && <p className="text-sm font-medium">«{action.query}»</p>}
                    <p className="text-xs tabular-nums text-muted-foreground">{action.evidence}</p>
                    <p className="text-xs leading-relaxed">{action.action}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="py-5 text-sm text-muted-foreground">
                {gsc
                  ? 'No hay oportunidades con evidencia suficiente en este periodo. Prueba 90 días.'
                  : 'Conecta Search Console.'}
              </p>
            )}
            {report.actions.length > 3 && (
              <button
                type="button"
                className="w-full rounded-md border py-2 text-xs font-medium hover:bg-muted"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? 'Ver menos' : 'Ver las ' + report.actions.length + ' acciones'}
              </button>
            )}
          </CardContent>
        </Card>
      </div>

      <CommandCenter report={report} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Demanda de búsqueda</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Intención estimada de las consultas visibles · {fmt(visibleImpressions)} impresiones
              </p>
            </div>
            {visibleImpressions > 0 ? (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  {breakdown.map((item, i) => (
                    <div
                      key={item.intent}
                      className={
                        [
                          'bg-sky-500',
                          'bg-violet-500',
                          'bg-emerald-500',
                          'bg-amber-400',
                          'bg-muted-foreground/30',
                        ][i]
                      }
                      style={{ width: (item.impressions / visibleImpressions) * 100 + '%' }}
                    />
                  ))}
                </div>
                <div className="space-y-2">
                  {breakdown.map((item, i) => (
                    <div
                      key={item.intent}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={
                            'size-2.5 rounded-sm ' +
                            [
                              'bg-sky-500',
                              'bg-violet-500',
                              'bg-emerald-500',
                              'bg-amber-400',
                              'bg-muted-foreground/30',
                            ][i]
                          }
                        />
                        {intentLabels[item.intent]}
                      </span>
                      <span className="text-right tabular-nums">
                        <span className="font-medium">{fmt(item.impressions)}</span>{' '}
                        <span className="text-xs text-muted-foreground">
                          imp. · {fmt(item.clicks)} clics
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  No incluye consultas ocultas por Google. La clasificación es orientativa; no
                  confundir marca de clientes con demanda de Doscientos.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Sin consultas visibles.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-4">
            <div>
              <h2 className="text-base font-semibold">Impacto comercial</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                GA4 y leads de primera interacción orgánica en CRM
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Sesiones', fmt(ga4?.total?.sessions)],
                ['Leads', fmt(crm?.firstTouchOrganic)],
                ['Clientes', fmt(crm?.customers)],
                ['Facturación neta', eur(crm?.invoicedNetEur)],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 break-words text-xl font-semibold tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
              <p>
                Sesiones con interacción:{' '}
                <strong className="text-foreground">{fmt(ga4?.total?.engagedSessions)}</strong>
              </p>
              <p>
                Eventos clave:{' '}
                <strong className="text-foreground">{fmt(ga4?.total?.keyEvents)}</strong>
              </p>
              <p>
                Leads cualificados / propuesta / ganados:{' '}
                <strong className="text-foreground">{fmt(crm?.qualified)}</strong>
              </p>
              <p>
                Leads sin origen concluyente:{' '}
                <strong className="text-foreground">{fmt(crm?.unknownFirstTouch)}</strong>
              </p>
            </div>
            <p className="rounded-md border bg-muted/30 p-2.5 text-xs leading-relaxed text-muted-foreground">
              {ga4?.total && ga4.total.sessions < 100
                ? 'Muestra reducida: prioriza captación y valida medición antes de juzgar la conversión. '
                : ''}
              Las sesiones GA4 y los leads CRM no son un embudo de usuarios idénticos. Facturación
              acumulada de la cohorte.
            </p>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardContent className="space-y-3">
          <div>
            <h2 className="text-base font-semibold">Demanda observada e interés comercial</h2>
            <p className="text-xs text-muted-foreground">
              Consultas visibles por temática frente a necesidades registradas en el CRM, de todos
              los canales. Son señales independientes, no una atribución por palabra clave.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Tema</th>
                  <th className={th}>Consultas visibles</th>
                  <th className={th}>Impresiones propias</th>
                  <th className={th}>Leads CRM</th>
                  <th className={th}>Cualificados</th>
                  <th className={th}>Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.topics.map((topic) => (
                  <tr key={topic.topic}>
                    <td className="px-3 py-2 font-medium">{topic.label}</td>
                    <td className={td}>{fmt(topic.observedQueries)}</td>
                    <td className={td}>{fmt(topic.observedSearch?.impressions)}</td>
                    <td className={td}>{fmt(topic.leads)}</td>
                    <td className={td}>{fmt(topic.qualifiedLeads)}</td>
                    <td className={td}>
                      <a
                        href={topic.researchUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-primary hover:underline"
                      >
                        {(topic.qualifiedLeads ?? 0) > 0 && topic.observedQueries === 0
                          ? 'Explorar demanda no observada'
                          : 'Investigar tendencia'}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Solo temas clasificados por texto. Una ausencia de consultas visibles no prueba que no
            exista demanda.
          </p>
        </CardContent>
      </Card>
      <Explorer report={report} />
    </div>
  )
}

function CommandCenter({ report }: { report: Report }) {
  const events = report.events.data
  const edge = report.edge.data
  const ideas = report.contentIdeas
  const ideaLabels = {
    improve_page: 'Mejorar copy existente',
    article: 'Investigar artículo',
    service_page: 'Investigar nueva landing',
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardContent className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">Qué publicar o mejorar</h2>
              <p className="text-xs text-muted-foreground">
                Ideas procedentes de consultas reales que ya muestran nuestra web. No son el volumen
                de búsqueda total de internet.
              </p>
            </div>
            {ideas.length ? (
              <div className="divide-y">
                {ideas.slice(0, 5).map((idea) => (
                  <article key={idea.type + idea.page + idea.query} className="space-y-1.5 py-3">
                    <span className="rounded-md bg-muted px-2 py-1 text-xs font-medium">
                      {ideaLabels[idea.type]}
                    </span>
                    <h3 className="text-sm font-semibold">«{idea.query}»</h3>
                    <p className="text-xs text-muted-foreground">
                      {fmt(idea.impressions)} impresiones · {fmt(idea.clicks)} clics · posición{' '}
                      {fmt(idea.position, 1)} · <PageLink path={idea.page} />
                    </p>
                    <p className="text-sm">{idea.recommendation}</p>
                    <details className="rounded-md border bg-muted/20 p-2.5 text-xs">
                      <summary className="cursor-pointer font-medium">
                        Propuesta de contenido
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        {idea.currentTitle && (
                          <p>
                            <span className="text-muted-foreground">Title actual: </span>
                            {idea.currentTitle}
                          </p>
                        )}
                        <p>
                          <span className="text-muted-foreground">
                            Título orientativo (borrador):{' '}
                          </span>
                          {idea.draftTitle}
                        </p>
                        <p className="text-muted-foreground">{idea.measure}</p>
                      </div>
                    </details>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <a
                        className="text-primary underline-offset-2 hover:underline"
                        href={idea.searchUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Validar intención en Google
                      </a>
                      <a
                        className="text-primary underline-offset-2 hover:underline"
                        href={idea.trendsUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Contrastar tendencia en España
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No hay consultas con evidencia suficiente para proponer contenido. Amplía el periodo
                a 90 días.
              </p>
            )}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Comportamiento real en la landing</h2>
                <a
                  href="/marketing/events"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Ver recorridos
                </a>
              </div>
              {events ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    {events.partial ? 'Muestra parcial · ' : ''}
                    {fmt(events.observed)} eventos registrados de {fmt(events.available)} ·
                    selección con señal orgánica
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ['Vistas de página', events.organic.page_view],
                      ['Clics en CTA', events.organic.cta_click],
                      ['WhatsApp', events.organic.whatsapp_click],
                      ['Inicios de formulario', events.organic.form_started],
                      ['Intentos de envío', events.organic.form_submit_attempted],
                      ['Fallos de envío', events.organic.form_submit_failed],
                      ['Errores de validación', events.organic.form_validation_failed],
                      ['Reservas completadas', events.organic.calendar_booking_completed],
                    ].map(([label, count]) => (
                      <div key={label} className="rounded-lg bg-muted/40 p-3">
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="text-lg font-semibold tabular-nums">{fmt(Number(count))}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Conteos de eventos, no usuarios. {fmt(events.unknown.page_view)} vistas sin
                    origen concluyente; no se atribuyen automáticamente al SEO.
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Eventos internos no disponibles.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Infraestructura web</h2>
                <span className="text-xs text-muted-foreground">
                  {edge
                    ? 'Cloudflare conectado'
                    : report.edge.status === 'not_configured'
                      ? 'Cloudflare pendiente de conectar'
                      : 'No disponible'}
                </span>
              </div>
              {edge ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    {date(edge.from)} – {date(edge.to)} · peticiones estimadas, no sesiones
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      ['Peticiones', edge.requests],
                      ['404', edge.notFound],
                      ['5xx', edge.serverErrors],
                    ].map(([label, count]) => (
                      <div key={label}>
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="text-xl font-semibold tabular-nums">{fmt(Number(count))}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Incluye bots y recursos. No implica impacto SEO por sí solo.
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Configura un token de Analytics de solo lectura y el ID de la zona de
                  doscientos.es. No requiere conectar ningún plan nuevo.
                </p>
              )}
              <div className="flex items-center justify-between gap-2 rounded-md bg-muted/40 p-2.5 text-xs">
                <span>UptimeRobot · estado actual</span>
                <strong
                  className={
                    report.uptime.data?.status === 'UP'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-muted-foreground'
                  }
                >
                  {report.uptime.data?.status === 'UP'
                    ? 'Operativa'
                    : (report.uptime.data?.status ?? 'No disponible')}
                </strong>
              </div>
              <div className="border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  HTML publicado · muestra {report.technical.data?.pages.length ?? 0} páginas
                </p>
                {report.technical.data?.pages.map((page) => (
                  <div
                    key={page.path}
                    className="mt-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <PageLink path={page.path} />
                    <span className="shrink-0">
                      {page.status == null
                        ? 'Sin comprobar'
                        : 'HTTP ' +
                          page.status +
                          (page.issues.length ? ' · ' + page.issues.length + ' revisar' : '')}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Explorer({ report }: { report: Report }) {
  const [tab, setTab] = useState<'pages' | 'queries'>('pages')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<Metric>('impressions')
  const [limit, setLimit] = useState(15)
  const [ascending, setAscending] = useState(false)
  const query = search.trim().toLowerCase()
  const compare = (
    a: {
      clicks: number | null
      impressions: number | null
      ctr: number | null
      position: number | null
    },
    b: typeof a,
  ) => {
    const av = a[sort],
      bv = b[sort]
    return av == null ? (bv == null ? 0 : 1) : bv == null ? -1 : ascending ? av - bv : bv - av
  }
  const pages = report.pages
    .filter(
      (row) =>
        (filter === 'all' || row.type === filter) &&
        (row.page.toLowerCase().includes(query) ||
          row.queries.some((item) => item.query.toLowerCase().includes(query))),
    )
    .sort(compare)
  const keywords = (report.searchConsole.data?.keywords ?? [])
    .filter(
      (row) =>
        (filter === 'all' || row.intent === filter) &&
        ((row.keys?.[0] ?? '').toLowerCase().includes(query) ||
          (row.page ?? '').toLowerCase().includes(query)),
    )
    .sort(compare)
  const count = tab === 'pages' ? pages.length : keywords.length
  const selectTab = (next: typeof tab) => {
    setTab(next)
    setFilter('all')
    setLimit(15)
  }
  const sortBy = (key: Metric) => {
    setAscending(key === sort ? !ascending : key === 'position')
    setSort(key)
  }
  return (
    <Card className="min-w-0">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Explorador orgánico</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Variaciones frente al periodo anterior; expande una página para ver sus consultas.
            </p>
          </div>
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            <button
              type="button"
              className={buttonClass(tab === 'pages')}
              onClick={() => selectTab('pages')}
              aria-pressed={tab === 'pages'}
            >
              Páginas
            </button>
            <button
              type="button"
              className={buttonClass(tab === 'queries')}
              onClick={() => selectTab('queries')}
              aria-pressed={tab === 'queries'}
            >
              Consultas
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setLimit(15)
              }}
              placeholder="Buscar página o consulta…"
              aria-label="Buscar página o consulta"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
            />
          </label>
          <select
            aria-label="Filtrar por tipo"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
              setLimit(15)
            }}
            className="rounded-md border bg-card px-3 py-2 text-sm"
          >
            <option value="all">Todos los tipos</option>
            {Object.entries(tab === 'pages' ? pageLabels : intentLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                <th className="min-w-56 px-3 py-2.5 text-left font-medium text-muted-foreground">
                  {tab === 'pages' ? 'Página / consultas' : 'Consulta / página principal'}
                </th>
                {(Object.keys(labels) as Metric[]).map((key) => (
                  <th
                    key={key}
                    className={th}
                    aria-sort={sort === key ? (ascending ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(key)}
                      className="hover:text-foreground"
                    >
                      {labels[key]} {sort === key ? (ascending ? '↑' : '↓') : ''}
                    </button>
                  </th>
                ))}
                {tab === 'pages' &&
                  ['Sesiones', 'Eventos', 'Leads', 'Clientes', 'Facturación'].map((label) => (
                    <th key={label} className={th}>
                      {label}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {tab === 'pages'
                ? pages.slice(0, limit).map((row) => (
                    <tr key={row.page} className="align-top hover:bg-muted/20">
                      <td className="max-w-80 px-3 py-3">
                        <details>
                          <summary className="cursor-pointer text-sm">
                            <PageLink path={row.page} />
                            <span className="ml-1 text-xs text-muted-foreground">
                              · {pageLabels[row.type]}
                            </span>
                          </summary>
                          {row.organicEvents && (
                            <p className="mt-2 text-xs text-muted-foreground">
                              Eventos orgánicos: {row.organicEvents.cta_click} CTA ·{' '}
                              {row.organicEvents.form_started} inicios ·{' '}
                              {row.organicEvents.whatsapp_click} WhatsApp
                            </p>
                          )}
                          {row.queries.length > 0 ? (
                            <ul className="mt-2 space-y-2 border-l pl-3">
                              {row.queries.map((item) => (
                                <li key={item.query}>
                                  <p className="text-xs font-medium">{item.query}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {fmt(item.impressions)} imp. · {fmt(item.clicks)} clics · pos.{' '}
                                    {fmt(item.position, 1)} · {intentLabels[item.intent]}
                                  </p>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-2 text-xs text-muted-foreground">
                              Sin consultas visibles.
                            </p>
                          )}
                        </details>
                      </td>
                      {(Object.keys(labels) as Metric[]).map((key) => (
                        <td key={key} className={td}>
                          <div>
                            {key === 'ctr'
                              ? pct(row[key])
                              : fmt(row[key], key === 'position' ? 1 : 0)}
                          </div>
                          <div className="mt-1">
                            <Change value={row[key]} previous={row.previous?.[key]} metric={key} />
                          </div>
                        </td>
                      ))}
                      <td className={td}>{fmt(row.sessions)}</td>
                      <td className={td}>{fmt(row.keyEvents)}</td>
                      <td className={td}>{fmt(row.leads)}</td>
                      <td className={td}>{fmt(row.customers)}</td>
                      <td className={td}>{eur(row.invoicedNetEur)}</td>
                    </tr>
                  ))
                : keywords.slice(0, limit).map((row) => (
                    <tr key={row.keys?.[0]} className="align-top hover:bg-muted/20">
                      <td className="max-w-80 px-3 py-3">
                        <p className="font-medium">{row.keys?.[0]}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {intentLabels[row.intent]}
                          {row.page && (
                            <>
                              {' '}
                              · <PageLink path={row.page} />
                            </>
                          )}
                        </p>
                      </td>
                      {(Object.keys(labels) as Metric[]).map((key) => (
                        <td key={key} className={td}>
                          <div>
                            {key === 'ctr'
                              ? pct(row[key])
                              : fmt(row[key], key === 'position' ? 1 : 0)}
                          </div>
                          <div className="mt-1">
                            <Change value={row[key]} previous={row.previous?.[key]} metric={key} />
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
            </tbody>
          </table>
          {!count && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Sin resultados con estos filtros.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {Math.min(limit, count)} de {count} resultados filtrados ·{' '}
            {tab === 'pages'
              ? report.pages.length + ' de ' + report.pageCount + ' páginas disponibles'
              : (report.searchConsole.data?.keywords.length ?? 0) +
                ' de ' +
                (report.searchConsole.data?.keywordCount ?? 0) +
                ' consultas disponibles'}
            . Variaciones frente al periodo anterior.
          </span>
          {count > limit && (
            <button
              type="button"
              className="rounded-md border px-3 py-1.5 font-medium text-foreground hover:bg-muted"
              onClick={() => setLimit(limit + 15)}
            >
              Ver más
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
