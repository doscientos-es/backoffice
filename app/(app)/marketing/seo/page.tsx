import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { StatCard } from '@/components/layout/stat-card'
import { Card, CardContent } from '@/components/ui/card'
import { requirePermission } from '@/lib/auth'
import { serverEnv } from '@/lib/env'
import { getSeoReport } from '@/lib/seo/report'
import { createServerClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const metadata = { title: 'SEO · doscientos' }

const number = (value: number | null | undefined, digits = 0) =>
  value == null ? '—' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value)
const euro = (value: number | null | undefined) =>
  value == null ? '—' : new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(value)
const pct = (value: number | null | undefined) => value == null ? '—' : number(value * 100, 1) + '%'
const statusText = (status: string) => status === 'ok' ? 'Disponible' : status === 'not_configured' ? 'Sin configurar' : status === 'not_requested' ? 'No solicitada' : 'No disponible'
const labelClass = 'whitespace-nowrap px-3 py-2 text-left font-medium'
const cellClass = 'whitespace-nowrap px-3 py-2 tabular-nums'
const actionLabels = {
  near_first_page: 'Cerca de primera página', low_ctr: 'CTR bajo', decline: 'Caída de clics',
  query_overlap: 'Solapamiento de consultas', technical: 'Revisión técnica', conversion_review: 'Revisión de conversión',
}

export default async function SeoPage({ searchParams }: { searchParams: Promise<{ days?: string; audit?: string }> }) {
  const user = await requirePermission('marketing.read')
  // Only disclose the configured account identifier (not credentials) to MFA-verified administrators.
  const configuredEmail = user.role === 'owner' || user.role === 'admin'
    ? serverEnv().GOOGLE_SA_CLIENT_EMAIL
    : ''
  const accountEmail = /^[\w.+-]+@[\w.-]+\.iam\.gserviceaccount\.com$/.test(configuredEmail)
    ? configuredEmail
    : null
  const params = await searchParams
  const days = params.days === '90' ? 90 : 28
  const audit = params.audit === 'true'
  const report = await getSeoReport(await createServerClient(), days, audit)
  const { searchConsole: gsc, analytics: ga4, crm } = report
  const metrics = gsc.data?.total
  const prior = gsc.data?.previous
  const maxClicks = Math.max(1, ...(gsc.data?.daily.map(point => point.clicks) ?? []))
  const change = metrics && prior && prior.clicks > 0 ? (metrics.clicks - prior.clicks) / prior.clicks : null
  return (
    <div className="space-y-5">
      <PageHeader title="SEO" description={report.period.from + ' — ' + report.period.to}
        actions={<div className="flex flex-wrap gap-2 text-sm">
          {[28, 90].map(value => <Link key={value} href={'/marketing/seo?days=' + value + (audit ? '&audit=true' : '')} className={'rounded-md border px-3 py-2 ' + (value === days ? 'bg-muted font-semibold' : '')} aria-current={value === days ? 'page' : undefined}>{value} días</Link>)}
          <Link href={'/marketing/seo?days=' + days + '&audit=true'} className="rounded-md border px-3 py-2 hover:bg-muted">Auditoría técnica</Link>
        </div>}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <a href={report.links.searchConsole} target="_blank" rel="noreferrer" className="underline underline-offset-4">Search Console: {statusText(gsc.status)}</a>
        <a href={report.links.analytics} target="_blank" rel="noreferrer" className="underline underline-offset-4">GA4: {statusText(ga4.status)}</a>
        <span>CRM: {statusText(crm.status)}</span>
        {gsc.data && <span>Datos consultados: {new Date(gsc.data.fetchedAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</span>}
      </div>
      {(gsc.status !== 'ok' || ga4.status !== 'ok') && <Card><CardContent className="space-y-2">
        <h2 className="font-semibold">Conexión de Google</h2>
        {accountEmail && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Cuenta de servicio configurada</p>
            <code className="block select-all break-all rounded-md bg-muted px-3 py-2 text-sm">{accountEmail}</code>
            <p className="text-xs text-muted-foreground">Añade esta dirección como usuario de lectura en Search Console y GA4. No necesitas una clave nueva.</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">Comprueba los permisos de la cuenta de servicio existente, las APIs en Google Cloud y las variables GOOGLE_SEARCH_CONSOLE_SITE_URL y GOOGLE_ANALYTICS_PROPERTY_ID. No se muestran valores ficticios si faltan datos.</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <a href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noreferrer" className="underline underline-offset-4">Cuentas de servicio</a>
          <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer" className="underline underline-offset-4">Search Console</a>
          <a href="https://analytics.google.com/" target="_blank" rel="noreferrer" className="underline underline-offset-4">Google Analytics</a>
        </div>
      </CardContent></Card>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Clics orgánicos (Google)" value={number(metrics?.clicks)} hint={change == null ? undefined : pct(change) + ' frente al periodo anterior'} density="compact" />
        <StatCard label="Impresiones" value={number(metrics?.impressions)} density="compact" />
        <StatCard label="CTR" value={pct(metrics?.ctr)} density="compact" />
        <StatCard label="Posición media" value={number(metrics?.position, 1)} density="compact" />
        <StatCard label="Sesiones orgánicas (GA4)" value={number(ga4.data?.total?.sessions)} density="compact" />
        <StatCard label="Leads orgánicos · primera interacción" value={number(crm.data?.firstTouchOrganic)} hint={crm.data ? number(crm.data.qualified) + ' cualificando, con propuesta o ganados' : undefined} density="compact" />
        <StatCard label="Clientes de la cohorte" value={number(crm.data?.customers)} density="compact" />
        <StatCard label="Facturación neta de la cohorte" value={euro(crm.data?.invoicedNetEur)} hint="Acumulada, no caja ni margen" density="compact" />
      </div>
      {gsc.data && <Card><CardContent className="space-y-3">
        <h2 className="font-semibold">Evolución de clics</h2>
        <p className="text-xs text-muted-foreground">Días con datos disponibles · {report.period.from} a {report.period.to}</p>
        <div className="flex h-24 items-end gap-px" role="img" aria-label="Clics diarios de Search Console">
          {gsc.data.daily.map(row => <div key={row.keys?.[0]} className="min-w-0 flex-1 rounded-t bg-primary/70" style={{ height: row.clicks / maxClicks * 100 + '%' }} title={row.keys?.[0] + ': ' + row.clicks + ' clics'} />)}
        </div>
        <p className="text-sm text-muted-foreground">Consultas visibles: {number(gsc.data.brandKnown.clicks)} clics de marca · {number(gsc.data.nonBrandKnown.clicks)} sin marca. No incluyen todas las búsquedas anonimizadas.</p>
      </CardContent></Card>}
      <Card><CardContent className="space-y-3">
        <h2 className="font-semibold">Próximas acciones SEO</h2>
        {report.actions.length === 0 ? <p className="text-sm text-muted-foreground">{gsc.status === 'ok' ? 'No se han detectado oportunidades con los umbrales actuales.' : 'Conecta Search Console para generar recomendaciones basadas en búsquedas reales.'}</p> :
          <ul className="divide-y">{report.actions.map(action => <li key={action.kind + action.page + action.evidence} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-semibold">{actionLabels[action.kind]}</span><span className="text-sm text-muted-foreground break-all">{action.page}</span></div>
            {action.query && <p className="text-sm font-medium">{action.query}</p>}
            <p className="text-xs text-muted-foreground">{action.evidence}</p><p className="text-sm">{action.action}</p>
          </li>)}</ul>}
      </CardContent></Card>
      <Card><CardContent className="space-y-3">
        <h2 className="font-semibold">Rendimiento por página</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b bg-muted/40"><tr>{['Página', 'Clics', 'Impresiones', 'Posición', 'Sesiones', 'Eventos clave', 'Leads', 'Clientes', 'Facturación neta'].map(label => <th key={label} className={labelClass}>{label}</th>)}</tr></thead><tbody className="divide-y">
          {report.pages.map(row => <tr key={row.page}><td className="max-w-64 break-all px-3 py-2">{row.page}</td><td className={cellClass}>{number(row.clicks)}</td><td className={cellClass}>{number(row.impressions)}</td><td className={cellClass}>{number(row.position, 1)}</td><td className={cellClass}>{number(row.sessions)}</td><td className={cellClass}>{number(row.keyEvents)}</td><td className={cellClass}>{number(row.leads)}</td><td className={cellClass}>{number(row.customers)}</td><td className={cellClass}>{euro(row.invoicedNetEur)}</td></tr>)}
        </tbody></table></div>
        {report.pages.length === 0 && <p className="text-sm text-muted-foreground">No hay páginas con datos disponibles.</p>}
        {report.pageCount > report.pages.length && <p className="text-xs text-muted-foreground">Mostrando {report.pages.length} de {report.pageCount} páginas.</p>}
      </CardContent></Card>
      {gsc.data && <Card><CardContent className="space-y-3">
        <h2 className="font-semibold">Búsquedas principales</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="border-b bg-muted/40"><tr>{['Consulta', 'Clics', 'Impresiones', 'CTR', 'Posición'].map(label => <th key={label} className={labelClass}>{label}</th>)}</tr></thead><tbody className="divide-y">{gsc.data.keywords.map(row => <tr key={row.keys?.[0]}><td className="px-3 py-2">{row.keys?.[0]}</td><td className={cellClass}>{number(row.clicks)}</td><td className={cellClass}>{number(row.impressions)}</td><td className={cellClass}>{pct(row.ctr)}</td><td className={cellClass}>{number(row.position, 1)}</td></tr>)}</tbody></table></div>
      </CardContent></Card>}
      {audit && <Card><CardContent className="space-y-3">
        <h2 className="font-semibold">Auditoría de páginas publicadas</h2>
        <p className="text-sm text-muted-foreground">Muestra de hasta cinco páginas · Sitemap HTTP {report.technical.data?.sitemapStatus ?? '—'}</p>
        <ul className="divide-y">{report.technical.data?.pages.map(row => <li key={row.path} className="py-2 text-sm">
          <div className="font-medium">{row.path} · HTTP {row.status ?? '—'}</div>
          <div className="text-muted-foreground">{row.inSitemap == null ? 'Sitemap sin verificar' : row.inSitemap ? 'En sitemap' : 'No encontrada en sitemap'} · {row.status === null ? 'Sin comprobación' : row.issues.join(' · ') || 'Sin incidencias detectadas'}</div>
          <div className="text-muted-foreground">Índice Google: {report.index.data?.find(item => item.path === row.path)?.data?.coverageState ?? 'Sin verificar'}</div>
        </li>)}</ul>
        {report.technical.status !== 'ok' && <p className="text-sm text-muted-foreground">Auditoría no disponible.</p>}
      </CardContent></Card>}
      <details className="rounded-lg border p-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium">Cobertura y criterios de atribución</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {crm.data && <li>{crm.data.unknownFirstTouch} de {crm.data.totalLeads} leads sin origen inicial concluyente · {crm.data.inferredFirstTouchOrganic} orgánicos inferidos por referrer · {crm.data.lastTouchOrganic} con última interacción orgánica.</li>}
          {report.limitations.map(item => <li key={item}>{item}</li>)}
        </ul>
      </details>
    </div>
  )
}
