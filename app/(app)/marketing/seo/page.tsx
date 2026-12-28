import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { requirePermission } from '@/lib/auth'
import { serverEnv } from '@/lib/env'
import { getSeoReport } from '@/lib/seo/report'
import { createAdminClient } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'

import { SeoDashboard } from './seo-dashboard'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const metadata = { title: 'SEO · doscientos' }

const statusText = (status: string) =>
  status === 'ok' ? 'Conectado' : status === 'not_configured' ? 'Sin configurar' : 'No disponible'
const statusClass = (status: string) =>
  'inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs ' +
  (status === 'ok'
    ? 'text-emerald-700 dark:text-emerald-400'
    : 'text-amber-700 dark:text-amber-400')
export default async function SeoPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; audit?: string }>
}) {
  const user = await requirePermission('marketing.read')
  // Only disclose the configured account identifier (not credentials) to MFA-verified administrators.
  const configuredEmail =
    user.role === 'owner' || user.role === 'admin' ? serverEnv().GOOGLE_SA_CLIENT_EMAIL : ''
  const accountEmail = /^[\w.+-]+@[\w.-]+\.iam\.gserviceaccount\.com$/.test(configuredEmail)
    ? configuredEmail
    : null
  const params = await searchParams
  const days = params.days === '90' ? 90 : 28
  const audit = params.audit === 'true'
  const report = await getSeoReport(
    await createServerClient(),
    days,
    audit,
    'dashboard',
    createAdminClient(),
  )
  const { searchConsole: gsc, analytics: ga4, crm } = report
  return (
    <div className="space-y-5">
      <PageHeader
        title="Rendimiento SEO"
        description={
          new Date(report.period.from + 'T12:00:00Z').toLocaleDateString('es-ES', {
            timeZone: 'UTC',
          }) +
          ' – ' +
          new Date(report.period.to + 'T12:00:00Z').toLocaleDateString('es-ES', { timeZone: 'UTC' })
        }
        actions={
          <div className="flex flex-wrap gap-2 text-sm">
            {[28, 90].map((value) => (
              <Link
                key={value}
                href={'/marketing/seo?days=' + value + (audit ? '&audit=true' : '')}
                className={
                  'rounded-md border px-3 py-2 ' + (value === days ? 'bg-muted font-semibold' : '')
                }
                aria-current={value === days ? 'page' : undefined}
              >
                {value} días
              </Link>
            ))}
            <Link
              href={'/marketing/seo?days=' + days + '&audit=true'}
              className="rounded-md border px-3 py-2 hover:bg-muted"
            >
              Auditoría técnica
            </Link>
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <a
          href={report.links.searchConsole}
          target="_blank"
          rel="noreferrer"
          className={statusClass(gsc.status)}
        >
          ● Search Console: {statusText(gsc.status)}
        </a>
        <a
          href={report.links.analytics}
          target="_blank"
          rel="noreferrer"
          className={statusClass(ga4.status)}
        >
          ● GA4: {statusText(ga4.status)}
        </a>
        <span className={statusClass(crm.status)}>● CRM: {statusText(crm.status)}</span>
        {gsc.data && (
          <span>
            Datos consultados:{' '}
            {new Date(gsc.data.fetchedAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}
          </span>
        )}
      </div>
      {(gsc.status !== 'ok' || ga4.status !== 'ok') && (
        <Card>
          <CardContent className="space-y-2">
            <h2 className="font-semibold">Conexión de Google</h2>
            {accountEmail && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Cuenta de servicio configurada</p>
                <code className="block select-all break-all rounded-md bg-muted px-3 py-2 text-sm">
                  {accountEmail}
                </code>
                <p className="text-xs text-muted-foreground">
                  Añade esta dirección como usuario de lectura en Search Console y GA4. No necesitas
                  una clave nueva.
                </p>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Comprueba los permisos de la cuenta de servicio existente, las APIs en Google Cloud y
              las variables GOOGLE_SEARCH_CONSOLE_SITE_URL y GOOGLE_ANALYTICS_PROPERTY_ID. No se
              muestran valores ficticios si faltan datos.
            </p>
            <div className="flex flex-wrap gap-3 text-sm">
              <a
                href="https://console.cloud.google.com/iam-admin/serviceaccounts"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                Cuentas de servicio
              </a>
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                Search Console
              </a>
              <a
                href="https://analytics.google.com/"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                Google Analytics
              </a>
            </div>
          </CardContent>
        </Card>
      )}
      <SeoDashboard report={report} />
      {audit && (
        <Card>
          <CardContent className="space-y-3">
            <h2 className="font-semibold">Auditoría de páginas publicadas</h2>
            <p className="text-sm text-muted-foreground">
              Muestra de hasta cinco páginas · Sitemap HTTP{' '}
              {report.technical.data?.sitemapStatus ?? '—'}
            </p>
            <ul className="divide-y">
              {report.technical.data?.pages.map((row) => (
                <li key={row.path} className="py-2 text-sm">
                  <div className="font-medium">
                    {row.path} · HTTP {row.status ?? '—'}
                  </div>
                  <div className="text-muted-foreground">
                    {row.inSitemap == null
                      ? 'Sitemap sin verificar'
                      : row.inSitemap
                        ? 'En sitemap'
                        : 'No encontrada en sitemap'}{' '}
                    ·{' '}
                    {row.status === null
                      ? 'Sin comprobación'
                      : row.issues.join(' · ') || 'Sin incidencias detectadas'}
                  </div>
                  <div className="text-muted-foreground">
                    Índice Google:{' '}
                    {report.index.data?.find((item) => item.path === row.path)?.data
                      ?.coverageState ?? 'Sin verificar'}
                  </div>
                </li>
              ))}
            </ul>
            {report.technical.status !== 'ok' && (
              <p className="text-sm text-muted-foreground">Auditoría no disponible.</p>
            )}
          </CardContent>
        </Card>
      )}
      <details className="rounded-lg border p-3 text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium">
          Cobertura y criterios de atribución
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {crm.data && (
            <li>
              {crm.data.unknownFirstTouch} de {crm.data.totalLeads} leads sin origen inicial
              concluyente · {crm.data.inferredFirstTouchOrganic} orgánicos inferidos por referrer ·{' '}
              {crm.data.lastTouchOrganic} con última interacción orgánica.
            </li>
          )}
          {report.limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </details>
    </div>
  )
}
