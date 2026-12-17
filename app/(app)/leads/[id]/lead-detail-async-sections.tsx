import { ExternalLink } from 'lucide-react'

import { createTask } from '@/app/(app)/tasks/actions'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { describeEvent } from '@/lib/conversion-events/details'
import { findClarityPlaybackUrl, trafficSource } from '@/lib/conversion-events/journeys'
import { CONVERSION_EVENT_LABEL, CONVERSION_STEP_LABEL } from '@/lib/conversion-events/labels'
import { listLeadConversionEvents } from '@/lib/conversion-events/queries'
import { listLeadDiagnostics } from '@/lib/diagnostics/queries'
import { isGoogleEnabled } from '@/lib/env'
import type { MemberOption } from '@/lib/members/queries'
import { MEETING_PROJECT_STATUSES } from '@/lib/status'
import { createServerClient } from '@/lib/supabase/server'

import { LeadQuickActions } from './quick-actions'

function formatJourneyTime(value: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export async function LeadConversionJourneySection({
  leadId,
  eventId,
}: {
  leadId: string
  eventId: string | null
}) {
  const events = await listLeadConversionEvents({ id: leadId, event_id: eventId })
  const journeyEvents = [...events].reverse()
  const clarityUrl = findClarityPlaybackUrl(events)
  const visits = journeyEvents.filter((event) => event.event_name === 'page_view')
  const entry = visits[0] ?? journeyEvents[0]
  const campaign = journeyEvents.find((event) => event.utm_term)?.utm_term
  const pages = new Set(visits.map((v) => v.landing_path).filter(Boolean))
  const problems = events.filter(
    (event) =>
      event.event_name === 'form_validation_failed' || event.event_name === 'form_submit_failed',
  ).length

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="text-base">Recorrido en la web</CardTitle>
          <p className="mt-1 text-sm font-normal text-muted-foreground">
            {pages.size} páginas distintas · {events.length} eventos
            {problems > 0 && ' · ' + problems + ' errores de formulario'}
          </p>
        </div>
        {clarityUrl ? (
          <a
            href={clarityUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Ver grabación <ExternalLink className="size-3" aria-hidden />
          </a>
        ) : null}
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin eventos de landing vinculados a este lead.
          </p>
        ) : (
          <div className="space-y-4">
            {entry && (
              <dl className="grid gap-3 rounded-lg bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Origen observado</dt>
                  <dd className="break-all">
                    {entry.utm_source || entry.referrer ? trafficSource(entry) : 'Sin referencia'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Primera página registrada</dt>
                  <dd className="break-all">{entry.landing_path || 'Sin datos'}</dd>
                </div>
                {campaign && (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Término de campaña (UTM)</dt>
                    <dd className="break-all">{campaign}</dd>
                  </div>
                )}
              </dl>
            )}
            <ol
              aria-label="Actividad en orden cronológico"
              className="max-h-96 divide-y overflow-y-auto overscroll-contain"
            >
              {journeyEvents.map((event) => {
                const detail = describeEvent(event)
                const step = CONVERSION_STEP_LABEL[event.conversion_step ?? '']
                return (
                  <li key={event.id} className="grid gap-1 py-3 text-sm sm:grid-cols-[8rem_1fr]">
                    <time
                      className="text-xs text-muted-foreground tabular-nums"
                      dateTime={event.created_at}
                    >
                      {formatJourneyTime(event.created_at)}
                    </time>
                    <div className="min-w-0 space-y-1 break-words">
                      <p className="font-medium">
                        {CONVERSION_EVENT_LABEL[event.event_name] ?? event.event_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {[event.landing_path, step, event.utm_campaign].filter(Boolean).join(' · ')}
                      </p>
                      {detail && <p className="text-xs">{detail}</p>}
                    </div>
                  </li>
                )
              })}
            </ol>
            {events.length === 100 && (
              <p className="text-xs text-muted-foreground">Se muestran los últimos 100 eventos.</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export async function LeadDiagnosticsSection({ leadId }: { leadId: string }) {
  const diagnostics = await listLeadDiagnostics(leadId)

  if (diagnostics.length === 0) {
    return null
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Diagnósticos personalizados</CardTitle>
        <p className="mt-1 text-sm font-normal text-muted-foreground">
          {`${diagnostics.length} ${diagnostics.length === 1 ? 'diagnóstico disponible' : 'diagnósticos disponibles'}.`}
        </p>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {diagnostics.map((diagnostic) => (
            <div key={diagnostic.id} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{diagnostic.company || diagnostic.email}</p>
                <Badge variant={diagnostic.report_opened_at ? 'success' : 'neutral'}>
                  {diagnostic.report_opened_at
                    ? 'Informe abierto'
                    : diagnostic.report_sent_at
                      ? 'Informe enviado'
                      : 'Completado'}
                </Badge>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {diagnostic.metrics.monthlyHours ?? '—'} h/mes ·{' '}
                {diagnostic.metrics.yearlyHours ?? '—'} h/año · {diagnostic.metrics.risk ?? '—'}
              </p>
              {diagnostic.metrics.primaryOpportunity ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {diagnostic.metrics.primaryOpportunity}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export async function LeadQuickActionsSection({
  lead,
  senderName,
  canEdit,
  openCallInitially,
  openScheduleInitially,
  defaultDurationMinutes,
  defaultCallOutcome,
  callSessionId,
  aiEnabled,
  scheduleMembers,
}: {
  lead: {
    id: string
    name: string
    alias?: string | null
    company?: string | null
    email: string | null
    phone: string | null
    language?: string | null
    assigned_to: string | null
  }
  senderName: string
  canEdit: boolean
  openCallInitially: boolean
  openScheduleInitially: boolean
  defaultDurationMinutes: number | null
  defaultCallOutcome?: 'connected' | 'no_answer'
  callSessionId?: string
  aiEnabled: boolean
  scheduleMembers: MemberOption[]
}) {
  const googleEnabled = isGoogleEnabled()
  const supabase = await createServerClient()
  const projectsRequest = googleEnabled
    ? supabase
        .from('projects')
        .select('id, name')
        .is('deleted_at', null)
        .in('status', MEETING_PROJECT_STATUSES)
        .order('name')
    : Promise.resolve({ data: [] as Array<{ id: string; name: string }>, error: null })
  const membersRequest = googleEnabled
    ? supabase.from('team_members').select('id, name, email').is('deleted_at', null).order('name')
    : Promise.resolve({
        data: [] as Array<{ id: string; name: string; email: string }>,
        error: null,
      })
  const [projectsResult, membersResult] = await Promise.all([projectsRequest, membersRequest])

  if (projectsResult.error) throw new Error(projectsResult.error.message)
  if (membersResult.error) throw new Error(membersResult.error.message)

  return (
    <LeadQuickActions
      leadId={lead.id}
      leadName={lead.name}
      leadAlias={lead.alias}
      leadCompany={lead.company}
      leadEmail={lead.email}
      leadPhone={lead.phone}
      leadLanguage={lead.language}
      senderName={senderName}
      openCallInitially={openCallInitially}
      openScheduleInitially={openScheduleInitially}
      defaultDurationMinutes={defaultDurationMinutes}
      defaultCallOutcome={defaultCallOutcome}
      callSessionId={callSessionId}
      claimable={canEdit && !lead.assigned_to}
      aiEnabled={aiEnabled}
      googleEnabled={googleEnabled}
      projects={projectsResult.data ?? []}
      meetMembers={(membersResult.data ?? []).map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email ?? '',
      }))}
      scheduleMembers={scheduleMembers}
      createTaskAction={createTask}
    />
  )
}
