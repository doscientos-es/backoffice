import Link from 'next/link'
import { notFound } from 'next/navigation'

import { RemindersSection } from '@/app/(app)/inicio/_components/reminders-section'
import { DetailGrid, DetailRow } from '@/components/layout/detail-grid'
import { PageHeader } from '@/components/layout/page-header'
import { BlockerBadge } from '@/components/tasks/blocker-badge'
import { type AttachmentItem, AttachmentSection } from '@/components/ui/attachment-section'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CopySummaryButton } from '@/components/ui/copy-summary-button'
import { StatusBadge } from '@/components/ui/status-badge'
import { canViewFinance, requireUser } from '@/lib/auth'
import { githubDefaultInstallationId, isAIEnabled } from '@/lib/env'
import { computeProjectProfitability } from '@/lib/finance'
import { can, PROJECT_CREATION_ROLES } from '@/lib/permissions'
import { getProjectWorkspace } from '@/lib/projects/queries'
import { INVOICE_STATUS, PROJECT_STATUS, PROPOSAL_STATUS } from '@/lib/status'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate, formatEUR } from '@/lib/utils'

import { ScheduleReminderDialog } from '../../reminders/schedule-reminder-dialog'
import { TaskCreateDialog } from '../../tasks/task-create-dialog'
import { GitHubModeBadge } from '../github-mode-badge'
import type { GitHubSyncMode } from '../github-sync-section'
import { type ChecklistItemRow, ChecklistSection } from './checklist-section'
import { ClientUpdatePanel } from './client-update-panel'
import { DeleteProjectButton } from './delete-project-button'
import { LinkProposalButton } from './link-proposal-button'
import { MonthlyInvoiceSection } from './monthly-invoice-section'
import { ProjectEditDialog } from './project-edit-dialog'
import { ProjectFinishDialog } from './project-finish-dialog'
import { ProjectPortalSection } from './project-portal-section'
import { ProjectTasksViewToggle } from './project-tasks-view-toggle'
import { ProjectTeamSection } from './project-team-section'
import { RepositoryLinkPanel } from './repository-link-panel'
import { type KanbanTask, TasksKanban } from './tasks/tasks-kanban'
import { type WorkLogRow, WorkLogSection } from './work-log-section'
import { WorkspacePathsForm } from './workspace-paths-form'

export const dynamic = 'force-dynamic'

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tasks_view?: string }>
}) {
  const { id } = await params
  const { tasks_view } = await searchParams
  const isBoard = tasks_view === 'board'
  const user = await requireUser()
  const canEdit = can(user.role, 'projects.write')
  const canSeeProposalPrices = can(user.role, 'proposals.prices')
  const canSeeFinance = canViewFinance(user.role)
  const workspace = await getProjectWorkspace(id, {
    includeLeadOptions: canEdit,
    tasksView: isBoard ? 'board' : 'list',
  })
  if (!workspace) notFound()
  const {
    project,
    client,
    lead,
    leadId,
    leadOptions,
    tasks,
    proposals,
    invoices,
    members,
    attachments,
    workLogsData,
    invoiceTotals,
    expenseTotals,
    settings,
    checklistData,
    unlinkedProposals,
    reminders,
    clientRequests,
    projectTeamMemberIds,
  } = workspace
  const githubConnected = Boolean(
    project.github_repo_owner && project.github_repo_name && project.github_installation_id,
  )
  const githubEstimates =
    canEdit && githubConnected
      ? await (
          await createServerClient()
        )
          .from('project_github_work_estimates')
          .select('member_id, work_date, hours, note')
          .eq('project_id', id)
          .order('work_date', { ascending: false })
          .order('member_id')
          .limit(10)
      : null
  const recipientName = lead?.name ?? client?.name
  const assignableMembers =
    user.role === 'delivery'
      ? (members ?? []).filter((member) => projectTeamMemberIds.includes(member.id as string))
      : (members ?? [])

  const pendingReminders = ((reminders ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: r.id as string,
    title: r.title as string,
    remind_at: r.start_at as string,
  }))

  const workLogs: WorkLogRow[] = ((workLogsData ?? []) as Array<Record<string, unknown>>).map(
    (w) => {
      const m = w.team_members as {
        id: string
        name: string
        avatar_url: string | null
        github_handle: string | null
      } | null
      return {
        id: w.id as string,
        work_date: w.work_date as string,
        start_time: ((w.start_time as string | null) ?? null)?.slice(0, 5) ?? null,
        end_time: ((w.end_time as string | null) ?? null)?.slice(0, 5) ?? null,
        hours: Number(w.hours) || 0,
        note: (w.note as string | null) ?? null,
        member: m
          ? {
              id: m.id,
              name: m.name,
              avatar_url: m.avatar_url ?? null,
              github_handle: m.github_handle ?? null,
            }
          : null,
      }
    },
  )
  const linkedInvoices = (invoiceTotals ?? []) as Array<{
    total: number | string | null
    status: string | null
  }>
  const invoicedTotal = linkedInvoices.reduce((sum, r) => sum + Number(r.total ?? 0), 0)

  // Profitability: revenue excludes drafts/cancelled, hours are valued with the
  // company-wide internal hourly cost (Ajustes › Empresa), expenses exclude cancelled.
  const computableRevenue = linkedInvoices
    .filter((r) => r.status !== 'draft' && r.status !== 'cancelled')
    .reduce((sum, r) => sum + Number(r.total ?? 0), 0)
  const expensesTotal = ((expenseTotals ?? []) as Array<{ total: number | string | null }>).reduce(
    (sum, r) => sum + Number(r.total ?? 0),
    0,
  )
  const profitability = computeProjectProfitability({
    revenue: computableRevenue,
    hours: workLogs.reduce((sum, w) => sum + w.hours, 0),
    hourlyCost: Number(
      (settings as { internal_hourly_cost?: number | string | null } | null)
        ?.internal_hourly_cost ?? 0,
    ),
    expenses: expensesTotal,
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={project.name as string}
        description={recipientName}
        breadcrumbs={[
          { label: 'Proyectos', href: '/projects' },
          ...(lead ? [{ label: lead.name, href: `/leads/${lead.id}` }] : []),
          { label: project.name as string },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <CopySummaryButton
              lines={(() => {
                const parts: string[] = []
                parts.push(
                  [`🗂️ ${project.name as string}`, recipientName && `— ${recipientName}`]
                    .filter(Boolean)
                    .join(' '),
                )
                parts.push(
                  [
                    `Estado: ${PROJECT_STATUS[project.status as keyof typeof PROJECT_STATUS]?.label ?? project.status}`,
                    (project.billing_type as string | null) &&
                      `Facturación: ${project.billing_type as string}`,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                )
                const dates = [
                  (project.starts_at as string | null) &&
                    `Inicio: ${formatDate(project.starts_at as string)}`,
                  (project.ends_at as string | null) &&
                    `Fin: ${formatDate(project.ends_at as string)}`,
                ].filter(Boolean)
                if (dates.length) parts.push(dates.join(' · '))
                return parts
              })()}
              urlPath={`/projects/${id}`}
            />
            <GitHubModeBadge mode={(project.github_sync_mode as GitHubSyncMode | null) ?? 'none'} />
            <StatusBadge meta={PROJECT_STATUS} value={project.status as string} />
            {PROJECT_CREATION_ROLES.includes(user.role) && project.status !== 'cancelled' && (
              <ProjectFinishDialog
                projectId={id}
                version={Number(project.version)}
                finished={project.status === 'done'}
                unpaidInvoices={
                  canSeeFinance
                    ? linkedInvoices.filter(
                        ({ status }) => status === 'issued' || status === 'overdue',
                      ).length
                    : 0
                }
              />
            )}
            {user.role === 'owner' || user.role === 'admin' ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/webs/new?project_id=${id}`}>Nueva web</Link>
              </Button>
            ) : null}
            {canEdit ? (
              <ProjectEditDialog
                project={{
                  id: project.id as string,
                  lead_id: leadId,
                  name: project.name as string,
                  status: project.status as string,
                  starts_at: (project.starts_at as string | null) ?? null,
                  ends_at: (project.ends_at as string | null) ?? null,
                  description: (project.description as string | null) ?? null,
                  billing_type: (project.billing_type as 'fixed' | 'hourly' | null) ?? 'fixed',
                  hourly_rate: project.hourly_rate != null ? Number(project.hourly_rate) : null,
                  hourly_vat_rate:
                    project.hourly_vat_rate != null ? Number(project.hourly_vat_rate) : null,
                  github_sync_mode: (project.github_sync_mode as GitHubSyncMode | null) ?? 'none',
                  github_repo: (project.github_repo as string | null) ?? null,
                  github_installation_id: (project.github_installation_id as number | null) ?? null,
                  github_auto_sync: (project.github_auto_sync as boolean | null) ?? true,
                  version: Number(project.version),
                }}
                leads={
                  leadOptions.some((option) => option.id === leadId)
                    ? leadOptions
                    : [{ id: leadId, name: recipientName ?? 'Lead no disponible' }, ...leadOptions]
                }
                orgDefaultInstallationId={githubDefaultInstallationId()}
              />
            ) : null}
            {canEdit ? <DeleteProjectButton projectId={project.id as string} /> : null}
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Detalles</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailGrid>
            <DetailRow label="Lead">
              {lead ? (
                <Link href={`/leads/${lead.id}`} className="hover:underline">
                  {lead.name}
                </Link>
              ) : (
                (recipientName ?? '—')
              )}
            </DetailRow>
            <DetailRow label="Estado">
              <StatusBadge meta={PROJECT_STATUS} value={project.status as string} />
            </DetailRow>
            <DetailRow label="Inicio">{formatDate(project.starts_at as string | null)}</DetailRow>
            <DetailRow label="Fin previsto">
              {formatDate(project.ends_at as string | null)}
            </DetailRow>
            {project.github_repo ? (
              <DetailRow label="Repositorio">
                <a
                  href={project.github_repo as string}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-primary hover:underline"
                >
                  {project.github_repo as string}
                </a>
              </DetailRow>
            ) : null}
          </DetailGrid>
          {project.description ? (
            <div className="mt-4 border-t border-border pt-3">
              <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Descripción
              </p>
              <p className="text-sm whitespace-pre-wrap">{project.description as string}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {(user.role === 'owner' || user.role === 'admin') && (
        <Card>
          <CardHeader>
            <CardTitle>Equipo del proyecto</CardTitle>
          </CardHeader>
          <CardContent>
            <ProjectTeamSection
              projectId={id}
              members={(members ?? []) as Array<{ id: string; name: string; role: string }>}
              assignedMemberIds={projectTeamMemberIds}
            />
          </CardContent>
        </Card>
      )}

      {(project.portal_token as string | null) && canEdit ? (
        <ProjectPortalSection
          projectId={project.id as string}
          projectName={project.name as string}
          portalToken={project.portal_token as string}
          visible={Boolean(project.is_client_visible)}
          hasPassword={Boolean(project.portal_password_hash)}
          inviteSentAt={(project.portal_invite_sent_at as string | null) ?? null}
          clientEmail={client?.email ?? lead?.email ?? null}
          clientPhone={client?.phone ?? lead?.phone ?? null}
          canEdit={canEdit}
          canPublish={user.role === 'owner' || user.role === 'admin'}
        />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Código y GitHub</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-5">
            <RepositoryLinkPanel
              key={Number(project.version)}
              projectId={id}
              version={Number(project.version)}
              repository={(project.github_repo as string | null) ?? null}
              syncMode={(project.github_sync_mode as string | null) ?? 'none'}
              canEdit={canEdit}
            />
            <WorkspacePathsForm
              projectId={project.id as string}
              version={Number(project.version)}
              paths={
                Array.isArray(project.workspace_paths) ? (project.workspace_paths as string[]) : []
              }
              canEdit={canEdit}
            />
          </div>
        </CardContent>
      </Card>

      {user.role === 'owner' || user.role === 'admin' || pendingReminders.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Próximos avisos</CardTitle>
            {(user.role === 'owner' || user.role === 'admin') && (
              <ScheduleReminderDialog
                projectId={id}
                members={(members ?? []) as Array<{ id: string; name: string }>}
                trigger={
                  <Button size="sm" variant="outline">
                    Agendar aviso
                  </Button>
                }
              />
            )}
          </CardHeader>
          <CardContent>
            {pendingReminders.length > 0 ? (
              <RemindersSection reminders={pendingReminders} />
            ) : (
              <p className="text-sm text-muted-foreground">Sin avisos programados.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Tareas</CardTitle>
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <ProjectTasksViewToggle view={isBoard ? 'board' : 'list'} />
            {can(user.role, 'tasks.write') ? (
              <TaskCreateDialog
                projectId={id}
                members={assignableMembers as Array<{ id: string; name: string }>}
                currentUserId={user.id}
              />
            ) : null}
          </div>
        </CardHeader>
        <CardContent className={isBoard ? 'px-4 pt-0 pb-4' : 'px-0'}>
          {!tasks || tasks.length === 0 ? (
            <p className="px-6 py-2 text-sm text-muted-foreground">Sin tareas.</p>
          ) : isBoard ? (
            <TasksKanban
              projectId={id}
              members={(members ?? []) as Array<{ id: string; name: string }>}
              currentUserId={user.id}
              tasks={(
                tasks as unknown as Array<{
                  id: string
                  title: string
                  status: KanbanTask['status']
                  priority: KanbanTask['priority']
                  blocked_reason: string | null
                  due_date: string | null
                  kanban_order: string
                  team_members: { id: string; name: string } | null
                }>
              ).map((t) => ({
                id: t.id,
                title: t.title,
                status: t.status,
                priority: t.priority,
                blocked_reason: t.blocked_reason,
                due_date: t.due_date,
                kanban_order: t.kanban_order,
                assignee: t.team_members,
              }))}
            />
          ) : (
            <ul className="divide-y divide-border">
              {tasks.map((t) => (
                <li
                  key={t.id as string}
                  className="flex flex-col items-start gap-1.5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-2.5"
                >
                  <Link
                    href={`/tasks/${t.id as string}`}
                    className="w-full min-w-0 truncate font-medium hover:underline sm:w-auto"
                  >
                    {t.title as string}
                  </Link>
                  <BlockerBadge reason={(t.blocked_reason as string | null) ?? null} />
                  <span className="text-xs text-muted-foreground sm:shrink-0">
                    {t.status as string}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {user.role === 'owner' || user.role === 'admin' ? (
        <Card>
          <CardHeader>
            <CardTitle>Solicitudes del cliente</CardTitle>
          </CardHeader>
          <CardContent>
            {!clientRequests || clientRequests.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin solicitudes recibidas.</p>
            ) : (
              <ul className="divide-y divide-border">
                {clientRequests.map((request) => (
                  <li key={request.id as string} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{request.subject as string}</p>
                      <span className="text-xs text-muted-foreground">
                        {request.status as string} · {formatDate(request.created_at as string)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">
                      {request.body as string}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {request.requester_name as string} · {request.category as string}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {user.role === 'owner' || user.role === 'admin' ? (
        <Card>
          <CardHeader>
            <CardTitle>Update para cliente</CardTitle>
          </CardHeader>
          <CardContent>
            <ClientUpdatePanel projectId={id} aiEnabled={isAIEnabled()} />
          </CardContent>
        </Card>
      ) : null}

      <WorkLogSection
        projectId={id}
        logs={workLogs}
        invoicedTotal={canSeeFinance ? invoicedTotal : 0}
        billingType={(project.billing_type as 'fixed' | 'hourly' | null) ?? 'fixed'}
        hourlyRate={project.hourly_rate != null ? Number(project.hourly_rate) : null}
        canEdit={canEdit || projectTeamMemberIds.includes(user.id)}
        githubConnected={githubConnected}
        githubEstimates={githubEstimates?.data ?? null}
        members={(
          (members ?? []) as Array<{ id: string; name: string; github_handle?: string | null }>
        ).map((member) => ({
          id: member.id,
          name: member.name,
          github_handle: member.github_handle ?? null,
        }))}
        currentUserId={user.id}
        canAssignGithubHoursToOthers={user.role === 'owner' || user.role === 'admin'}
      />

      {(user.role === 'owner' || user.role === 'admin') &&
      project.billing_type === 'hourly' &&
      Number(project.hourly_rate ?? 0) > 0 ? (
        <MonthlyInvoiceSection
          projectId={id}
          hourlyRate={Number(project.hourly_rate)}
          hourlyVatRate={Number(project.hourly_vat_rate ?? 0)}
        />
      ) : null}

      {user.role === 'owner' || user.role === 'admin' ? (
        <ChecklistSection
          projectId={id}
          items={(checklistData as ChecklistItemRow[] | null) ?? []}
          canEdit={canEdit}
        />
      ) : null}

      {canSeeFinance ? (
        <Card>
          <CardHeader>
            <CardTitle>Rentabilidad</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              <ProfitStat label="Ingresos" value={formatEUR(profitability.revenue)} />
              <ProfitStat
                label="Horas"
                value={
                  Number.isInteger(profitability.hours)
                    ? `${profitability.hours} h`
                    : `${profitability.hours.toFixed(2)} h`
                }
              />
              <ProfitStat label="Coste/h interno" value={formatEUR(profitability.hourlyCost)} />
              <ProfitStat label="Coste horas" value={formatEUR(profitability.laborCost)} />
              <ProfitStat label="Gastos" value={formatEUR(profitability.expenses)} />
              <ProfitStat label="Coste total" value={formatEUR(profitability.totalCost)} />
            </dl>
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
              <div>
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Margen
                </dt>
                <dd
                  className={`mt-1 text-2xl font-semibold tabular-nums ${
                    profitability.margin >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatEUR(profitability.margin)}
                  {profitability.marginPct !== null ? (
                    <span className="ml-2 text-sm font-medium text-muted-foreground">
                      {profitability.marginPct}%
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  €/h efectivo
                </dt>
                <dd className="mt-1 text-lg font-medium tabular-nums">
                  {profitability.effectiveRate !== null
                    ? `${formatEUR(profitability.effectiveRate)}/h`
                    : '—'}
                </dd>
              </div>
            </div>
            {profitability.hourlyCost === 0 ? (
              <p className="text-xs text-muted-foreground">
                Configura el{' '}
                <Link href="/settings/company" className="text-primary hover:underline">
                  coste/hora interno
                </Link>{' '}
                para valorar las horas en el margen.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Proposals */}
        {canSeeFinance && (
          <Card>
            <CardHeader className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>Propuestas</CardTitle>
              <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
                <LinkProposalButton
                  projectId={id}
                  unlinkdProposals={
                    (unlinkedProposals ?? []) as {
                      id: string
                      number: string | null
                      title: string | null
                    }[]
                  }
                />
                {lead ? (
                  <Button asChild size="sm">
                    <Link href={`/proposals/new?lead_id=${leadId}&project_id=${id}`}>Nueva</Link>
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="px-0">
              {!proposals || proposals.length === 0 ? (
                <p className="px-6 py-2 text-sm text-muted-foreground">Sin propuestas.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {proposals.map((p) => (
                    <li
                      key={p.id as string}
                      className="flex items-center justify-between gap-3 px-6 py-2.5 text-sm"
                    >
                      <Link
                        href={`/proposals/${p.id}`}
                        className="truncate font-medium hover:underline"
                      >
                        {p.number as string}
                      </Link>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge meta={PROPOSAL_STATUS} value={p.status as string} />
                        {canSeeProposalPrices && p.total !== null ? (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatEUR(Number(p.total))}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        {/* Invoices */}
        {canSeeFinance && (
          <Card>
            <CardHeader>
              <CardTitle>Facturas</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {!invoices || invoices.length === 0 ? (
                <p className="px-6 py-2 text-sm text-muted-foreground">Sin facturas.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {invoices.map((inv) => (
                    <li
                      key={inv.id as string}
                      className="flex items-center justify-between gap-3 px-6 py-2.5 text-sm"
                    >
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="truncate font-medium hover:underline"
                      >
                        {(inv.full_number as string | null) ??
                          (inv.status === 'draft' ? 'Borrador' : '—')}
                      </Link>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge meta={INVOICE_STATUS} value={inv.status as string} />
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatEUR(Number(inv.total ?? 0))}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        <AttachmentSection
          entityType="project"
          entityId={id}
          attachments={(attachments ?? []) as AttachmentItem[]}
          canEdit={canEdit}
        />
      </div>
    </div>
  )
}

function ProfitStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums">{value}</dd>
    </div>
  )
}
