import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { RecordTable } from '@/components/layout/record-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { requireUser } from '@/lib/auth'
import { getEmailMarketingStepDetails, type RecipientFilter } from '@/lib/marketing/email-marketing'

import { percent } from '../../analytics'

export const metadata: Metadata = { title: 'Actividad de email - doscientos' }
export const dynamic = 'force-dynamic'

function fmtDate(value: string | null): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(new Date(value))
}

function eventBadges(recipient: {
  status: string
  delivered_at: string | null
  opened_at: string | null
  clicked_at: string | null
  unsubscribed_at: string | null
  bounced_at: string | null
  complained_at: string | null
  converted_lead_id: string | null
}) {
  const events: string[] = []
  if (recipient.status === 'queued' || recipient.status === 'sending') events.push('En cola')
  else if (recipient.status === 'failed') events.push('Error')
  else if (recipient.status === 'skipped') events.push('No enviado')
  else events.push('Enviado')
  if (recipient.delivered_at) events.push('Entregado')
  if (recipient.opened_at) events.push('Abierto')
  if (recipient.clicked_at) events.push('Clic')
  if (recipient.converted_lead_id) events.push('Formulario')
  if (recipient.unsubscribed_at) events.push('Baja')
  if (recipient.bounced_at) events.push('Rebotado')
  if (recipient.complained_at) events.push('Spam')
  return events
}

export default async function EmailMarketingStepActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ page?: string; filter?: string }>
}) {
  await requireUser()
  const [{ id }, query] = await Promise.all([params, searchParams])
  const parsedPage = Number(query.page)
  const page =
    Number.isSafeInteger(parsedPage) && parsedPage > 0 && parsedPage <= 100000 ? parsedPage : 1
  const filter: RecipientFilter = ['opened', 'clicked', 'not_opened', 'issues'].includes(
    query.filter ?? '',
  )
    ? (query.filter as RecipientFilter)
    : 'all'
  const details = await getEmailMarketingStepDetails(id, page, filter)

  if (!details) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Actividad del email"
          description="No se encontró este correo planificado."
          breadcrumbs={[{ label: 'Email marketing', href: '/marketing/newsletters' }]}
        />
        <Button asChild variant="outline" className="w-fit">
          <Link href="/marketing/newsletters">Volver a Email marketing</Link>
        </Button>
      </div>
    )
  }

  const totalPages = Math.max(1, Math.ceil(details.total / details.pageSize))
  const sequenceName = details.step.sequence?.name ?? 'Secuencia'

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={details.step.title}
        description={`${sequenceName} · ${details.step.sequence?.list?.name ?? 'Lista'}`}
        breadcrumbs={[
          { label: 'Email marketing', href: '/marketing/newsletters' },
          { label: sequenceName },
          { label: 'Actividad' },
        ]}
        actions={
          <Button asChild variant="outline">
            <Link
              href={
                details.step.sequence
                  ? `/marketing/newsletters?list=${details.step.sequence.list_id}&sequence=${details.step.sequence.id}`
                  : '/marketing/newsletters'
              }
            >
              Volver a secuencia
            </Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{details.step.subject}</CardTitle>
          <CardDescription>
            {details.totalRecipients} contactos · envío{' '}
            {details.step.sent_at
              ? `completado ${fmtDate(details.step.sent_at)}`
              : `previsto ${fmtDate(details.step.scheduled_at)}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {[
            ['Enviados', details.metrics.sent],
            ['Entregados', details.metrics.delivered],
            ['Aperturas', details.metrics.opened],
            ['Clics', details.metrics.clicked],
            ['Formularios', details.metrics.converted],
            ['Bajas', details.metrics.unsubscribed],
            ['Rebotes', details.metrics.bounced],
            ['Quejas spam', details.metrics.complained],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg bg-muted/50 p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
            </div>
          ))}
        </CardContent>
        <div className="px-6 pb-5 text-sm text-muted-foreground">
          Apertura: {percent(details.metrics.opened, details.metrics.delivered)} · Clic:{' '}
          {percent(details.metrics.clicked, details.metrics.delivered)} sobre entregados
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Actividad por contacto</CardTitle>
          <CardDescription>
            Datos por destinatario; los filtros incluyen el historial de Resend. Las aperturas y
            clics pueden incluir actividad automática de privacidad o seguridad.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <nav aria-label="Filtrar destinatarios" className="mb-4 flex flex-wrap gap-2 text-sm">
            {(
              [
                ['all', 'Todos'],
                ['opened', 'Abiertos'],
                ['clicked', 'Con clic'],
                ['not_opened', 'Sin apertura'],
                ['issues', 'Bajas e incidencias'],
              ] as const
            ).map(([value, label]) => (
              <Link
                key={value}
                href={`/marketing/newsletters/steps/${id}?filter=${value}`}
                aria-current={filter === value ? 'page' : undefined}
                className={`rounded-lg border px-3 py-1.5 ${filter === value ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <RecordTable
            view="newsletter-recipients"
            title="Actividad de destinatarios"
            placeholder="Nombre, correo o empresa…"
            empty="No hay destinatarios para este filtro."
            columns={[
              { key: 'contact', label: 'Contacto', minWidth: '11rem' },
              { key: 'delivery', label: 'Envío', filter: true },
              { key: 'opened', label: 'Apertura' },
              { key: 'clicks', label: 'Clics' },
              { key: 'result', label: 'Resultado', filter: true },
            ]}
            rows={details.recipients.map((recipient) => {
              const delivery = recipient.delivered_at
                ? 'Entregado'
                : recipient.status === 'failed'
                  ? 'Error'
                  : recipient.status === 'queued'
                    ? 'En cola'
                    : recipient.status === 'skipped'
                      ? 'No enviado'
                      : 'Enviado'
              return {
                id: recipient.id,
                cells: {
                  contact: {
                    value: recipient.name ?? recipient.email,
                    search: [recipient.email, recipient.company].join(' '),
                    content: (
                      <div>
                        {' '}
                        <div className="font-medium">{recipient.name ?? recipient.email}</div>
                        {recipient.name ? (
                          <div className="text-xs text-muted-foreground">{recipient.email}</div>
                        ) : null}
                        {recipient.company ? (
                          <div className="text-xs text-muted-foreground">{recipient.company}</div>
                        ) : null}
                      </div>
                    ),
                  },
                  delivery: {
                    value: delivery,
                    content: (
                      <div>
                        {delivery}
                        <div className="text-xs text-muted-foreground">
                          {fmtDate(recipient.sent_at)}
                        </div>
                      </div>
                    ),
                  },
                  opened: {
                    value: recipient.opened_at,
                    content: (
                      <div>
                        {' '}
                        {recipient.opened_at ? (
                          <>
                            <span>Abierto</span>
                            <div className="text-xs text-muted-foreground">
                              {fmtDate(recipient.opened_at)}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </div>
                    ),
                  },
                  clicks: {
                    value: recipient.clicked_at,
                    content: (
                      <div className="max-w-xs">
                        {' '}
                        {recipient.clicked_at ? (
                          <>
                            <div>Clic registrado</div>
                            <div className="text-xs text-muted-foreground">
                              {fmtDate(recipient.clicked_at)}
                            </div>
                            {recipient.links.map((link) => (
                              <div
                                key={link}
                                className="mt-1 text-xs break-all text-muted-foreground"
                              >
                                {link}
                              </div>
                            ))}
                            {recipient.links.length === 0 && (
                              <div className="text-xs text-muted-foreground">
                                Enlace no disponible
                              </div>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </div>
                    ),
                  },
                  result: {
                    value: eventBadges(recipient).join(', '),
                    content: (
                      <div className="flex max-w-sm flex-wrap gap-1">
                        {eventBadges(recipient).map((event) => (
                          <Badge
                            key={event}
                            variant={
                              event === 'Error' || event === 'Rebotado' || event === 'Spam'
                                ? 'warning'
                                : 'outline'
                            }
                          >
                            {event}
                          </Badge>
                        ))}
                        {recipient.converted_lead_id ? (
                          <Link
                            className="text-xs font-medium underline underline-offset-2"
                            href={`/leads/${recipient.converted_lead_id}`}
                          >
                            Abrir lead
                          </Link>
                        ) : null}
                      </div>
                    ),
                  },
                },
              }
            })}
          />
          <div className="mt-4 flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">
              Página {page} de {totalPages}
            </span>
            <div className="flex gap-2">
              {page > 1 ? (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/marketing/newsletters/steps/${id}?filter=${filter}&page=${Math.min(page - 1, totalPages)}`}
                  >
                    Anterior
                  </Link>
                </Button>
              ) : null}
              {page < totalPages ? (
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/marketing/newsletters/steps/${id}?filter=${filter}&page=${page + 1}`}
                  >
                    Siguiente
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
