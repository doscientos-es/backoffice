import {
  ArrowUpRight,
  BriefcaseBusiness,
  CheckSquare,
  Clock as Clock3,
  GitBranch as Github,
  LayoutGrid,
  ListTodo,
  Mail,
  MessageSquare,
  Phone,
  TriangleAlert,
  Users,
  Wallet,
} from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'

import { BackLink } from '@/components/layout/back-link'
import { DetailGrid, DetailRow } from '@/components/layout/detail-grid'
import { PageHeader } from '@/components/layout/page-header'
import { StatCard } from '@/components/layout/stat-card'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty-state'
import { MemberAvatar } from '@/components/ui/member-avatar'
import { StatusBadge } from '@/components/ui/status-badge'
import { type MemberRole, requireUser } from '@/lib/auth'
import { ACTIVE_LEAD_STATUSES } from '@/lib/leads/pipeline'
import { memberPayrollHref, PAYROLL_TAB } from '@/lib/payroll/routes'
import { ROLE_OPTIONS } from '@/lib/permissions'
import { LEAD_STATUS, PROJECT_STATUS, TASK_STATUS } from '@/lib/status'
import { createServerClient } from '@/lib/supabase/server'
import { cn, formatDate, relativeTime } from '@/lib/utils'

import { PayrollTab } from './_components/payroll-tab'

export const metadata: Metadata = { title: 'Detalle del miembro · doscientos' }
export const dynamic = 'force-dynamic'

const ROLE_LABELS = Object.fromEntries(
  ROLE_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<MemberRole, string>

const ROLE_VARIANT: Record<MemberRole, 'default' | 'info' | 'neutral'> = {
  owner: 'default',
  admin: 'info',
  member: 'neutral',
  sales: 'neutral',
  delivery: 'neutral',
  accountant: 'neutral',
  viewer: 'neutral',
}

type Member = {
  id: string
  name: string
  email: string
  role: MemberRole
  created_at: string
  deleted_at: string | null
  avatar_url: string | null
  github_handle: string | null
  job_title: string | null
  phone: string | null
  contact_email: string | null
  email_alias: string | null
  leads_assignable: boolean
}

type ProjectRef = {
  id: string
  name: string
  status: string | null
  client_name: string | null
}

type TaskRow = {
  id: string
  title: string
  status: string | null
  due_date: string | null
  project_id: string | null
  projects: { id: string; name: string; status: string | null } | null
}

type WorkLogRow = {
  id: string
  work_date: string
  hours: number | string
  note: string | null
  project_id: string
  projects: { id: string; name: string; status: string | null } | null
}

type CommercialActivityRow = {
  lead_id: string | null
  lead_name: string | null
  work_date: string
  duration_minutes: number | string | null
  activity_type: string
  already_logged: boolean
}

async function getCommercialActivity(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  memberId: string,
) {
  const rows: CommercialActivityRow[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from('crm_activity_time')
      .select('lead_id, lead_name, work_date, duration_minutes, activity_type, already_logged')
      .eq('member_id', memberId)
      .order('work_date', { ascending: false })
      .order('interaction_id')
      .range(offset, offset + 999)
    if (error) return { rows: [] as CommercialActivityRow[], error: true }
    rows.push(...((data ?? []) as CommercialActivityRow[]))
    if ((data ?? []).length < 1000) return { rows, error: false }
  }
}

type LeadInteractionRow = {
  id: string
  type: string
  subject: string | null
  created_at: string
  leads: { id: string; name: string } | null
}

type TaskCommentRow = {
  id: string
  created_at: string
  tasks: { id: string; title: string } | null
}

type MemberActivity = {
  id: string
  kind: 'interaction' | 'comment' | 'work_log'
  title: string
  detail: string
  created_at: string
  href: string | null
}

const INTERACTION_LABELS: Record<string, string> = {
  call: 'Registró una llamada',
  email_sent: 'Envió un email',
  meeting: 'Registró una reunión',
  note: 'Añadió una nota',
  owner_change: 'Cambió el responsable',
  status_change: 'Cambió el estado',
}

const ACTIVITY_ICONS = {
  interaction: MessageSquare,
  comment: ListTodo,
  work_log: Clock3,
} as const

function hoursLabel(hours: number): string {
  return `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(hours)} h`
}

function mapProject(row: {
  id: unknown
  name: unknown
  status: unknown
  clients: { name: string } | null
}): ProjectRef {
  return {
    id: row.id as string,
    name: row.name as string,
    status: (row.status as string | null) ?? null,
    client_name: row.clients?.name ?? null,
  }
}

function EmptySection({ title, description }: { title: string; description: string }) {
  return (
    <Empty className="border-0 py-8">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export default async function TeamMemberDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; result?: string }>
}) {
  const viewer = await requireUser()
  const { id } = await params
  if (!z.guid().safeParse(id).success) notFound()
  const { tab, result } = await searchParams
  const supabase = await createServerClient()
  const { data: memberData } = await supabase
    .from('team_members')
    .select(
      'id, name, email, role, created_at, deleted_at, avatar_url, github_handle, job_title, phone, contact_email, email_alias, leads_assignable',
    )
    .eq('id', id)
    .maybeSingle()
  if (!memberData) notFound()

  const member = memberData as unknown as Member
  const ownProfile = viewer.id === member.id
  const adminRole = viewer.role === 'owner' || viewer.role === 'admin'
  const showPayroll = !member.deleted_at && (ownProfile || adminRole)
  const tabs = [
    { id: 'resumen', label: 'Resumen', icon: LayoutGrid },
    { id: 'comercial', label: 'Comercial', icon: Users },
    { id: 'proyectos', label: 'Proyectos y tareas', icon: BriefcaseBusiness },
    { id: 'actividad', label: 'Actividad y horas', icon: Clock3 },
    ...(showPayroll ? [{ id: PAYROLL_TAB, label: 'Nóminas', icon: Wallet }] : []),
  ]
  if (tab === PAYROLL_TAB && !showPayroll) notFound()

  const activeTab = tabs.find((item) => item.id === tab)?.id ?? 'resumen'
  const isOverview = activeTab === 'resumen'
  const isCommercial = activeTab === 'comercial'
  const isWork = activeTab === 'proyectos'
  const isActivity = activeTab === 'actividad'
  const memberHref = `/team/${member.id}` as const
  const tabHref = (section: string) =>
    section === 'resumen' ? memberHref : (`${memberHref}?tab=${section}` as const)
  const header = (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <PageHeader
        className="gap-4 px-4 pt-4 pb-5 sm:px-6 sm:pt-5"
        title={member.name}
        titleClassName="sm:text-3xl"
        description={member.job_title || member.email}
        back={
          adminRole ? (
            <BackLink href="/settings/team" label="Volver al equipo" />
          ) : ownProfile ? (
            <BackLink href="/settings/profile" label="Volver a mi cuenta" />
          ) : undefined
        }
        icon={<MemberAvatar member={member} size="lg" className="mr-1 size-12 sm:size-16" />}
        meta={
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant={ROLE_VARIANT[member.role]}>{ROLE_LABELS[member.role]}</Badge>
            <Badge variant={member.deleted_at ? 'danger' : 'success'}>
              {member.deleted_at ? 'Desactivado' : 'Activo'}
            </Badge>
          </div>
        }
      />
      <nav
        aria-label="Secciones de la ficha"
        className="flex gap-1 overflow-x-auto border-t border-border/60 px-3 sm:px-5"
      >
        {tabs.map(({ id: section, label, icon: Icon }) => (
          <Link
            key={section}
            href={section === PAYROLL_TAB ? memberPayrollHref(member.id) : tabHref(section)}
            prefetch={false}
            scroll={false}
            aria-current={section === activeTab ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-3',
              section === activeTab
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  )

  if (activeTab === PAYROLL_TAB) {
    return (
      <div className="flex min-w-0 flex-col gap-5">
        {header}
        <PayrollTab
          db={supabase}
          memberId={member.id}
          ownProfile={ownProfile}
          adminRole={adminRole}
          result={result}
        />
      </div>
    )
  }

  const loadWork = isOverview || isWork
  const loadActivity = isOverview || isActivity
  const loadCommercial = isOverview || isCommercial
  const emptyRows = { data: [] }
  const emptyCount = { count: null }

  const [
    { data: leadsData },
    { count: leadCount },
    { data: directTasksData },
    { data: taskMembersData },
    { data: workLogsData },
    { data: proposalMembersData },
    { data: projectMembersData },
    { data: interactionsData },
    { data: taskCommentsData },
    { count: staleLeadCount },
    commercialActivity,
  ] = await Promise.all([
    isCommercial
      ? supabase
          .from('leads')
          .select('id, name, company, status, estimated_value, updated_at, created_at')
          .eq('assigned_to', id)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
          .limit(12)
      : emptyRows,
    loadCommercial
      ? supabase
          .from('leads')
          .select('id', { count: 'exact', head: true })
          .eq('assigned_to', id)
          .is('deleted_at', null)
      : emptyCount,
    loadWork
      ? supabase
          .from('tasks')
          .select('id, title, status, due_date, project_id, projects(id, name, status)')
          .eq('assignee_id', id)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
      : emptyRows,
    loadWork ? supabase.from('task_members').select('task_id').eq('member_id', id) : emptyRows,
    loadWork || loadActivity
      ? supabase
          .from('work_logs')
          .select('id, work_date, hours, note, project_id, projects(id, name, status)')
          .eq('member_id', id)
          .is('deleted_at', null)
          .order('work_date', { ascending: false })
      : emptyRows,
    loadWork
      ? supabase.from('proposal_team_members').select('proposal_id').eq('member_id', id)
      : emptyRows,
    loadWork
      ? supabase.from('project_team_members').select('project_id').eq('member_id', id)
      : emptyRows,
    loadActivity
      ? supabase
          .from('lead_interactions')
          .select('id, type, subject, created_at, leads(id, name)')
          .eq('performed_by', id)
          .order('created_at', { ascending: false })
          .limit(20)
      : emptyRows,
    loadActivity
      ? supabase
          .from('task_comments')
          .select('id, created_at, tasks(id, title)')
          .eq('author_id', id)
          .order('created_at', { ascending: false })
          .limit(20)
      : emptyRows,
    isOverview
      ? supabase
          .from('leads')
          .select('id', { count: 'exact', head: true })
          .eq('assigned_to', id)
          .in('status', ACTIVE_LEAD_STATUSES as unknown as string[])
          .lt('updated_at', new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString())
          .is('deleted_at', null)
      : emptyCount,
    loadCommercial ? getCommercialActivity(supabase, id) : { rows: [], error: false },
  ])

  const directTasks = (directTasksData ?? []) as unknown as TaskRow[]
  const directTaskIds = new Set(directTasks.map((task) => task.id))
  const collaboratorTaskIds = (taskMembersData ?? [])
    .map((row) => row.task_id as string)
    .filter((taskId) => !directTaskIds.has(taskId))

  const proposalIds = (proposalMembersData ?? []).map((row) => row.proposal_id as string)
  const [{ data: collaboratorTasksData }, { data: proposalRowsData }] = await Promise.all([
    collaboratorTaskIds.length
      ? supabase
          .from('tasks')
          .select('id, title, status, due_date, project_id, projects(id, name, status)')
          .in('id', collaboratorTaskIds)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
      : emptyRows,
    proposalIds.length
      ? supabase.from('proposals').select('project_id').in('id', proposalIds).is('deleted_at', null)
      : emptyRows,
  ])

  const tasks = [...directTasks, ...((collaboratorTasksData ?? []) as unknown as TaskRow[])]
  const workLogs = (workLogsData ?? []) as unknown as WorkLogRow[]
  const interactions = (interactionsData ?? []) as unknown as LeadInteractionRow[]
  const taskComments = (taskCommentsData ?? []) as unknown as TaskCommentRow[]
  const projectIds = [
    ...new Set(
      [
        ...(projectMembersData ?? []).map((row) => row.project_id as string),
        ...tasks.map((task) => task.project_id),
        ...workLogs.map((log) => log.project_id),
        ...(proposalRowsData ?? []).map((row) => row.project_id as string | null),
      ].filter((projectId): projectId is string => Boolean(projectId)),
    ),
  ]

  const { data: projectData } =
    loadWork && projectIds.length
      ? await supabase
          .from('projects')
          .select('id, name, status, clients(name)')
          .in('id', projectIds)
          .is('deleted_at', null)
          .order('updated_at', { ascending: false })
      : { data: [] }

  const projects = (projectData ?? []).map((row) =>
    mapProject(row as unknown as Parameters<typeof mapProject>[0]),
  )
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const totalHours = workLogs.reduce((total, log) => {
    const hours = typeof log.hours === 'string' ? Number.parseFloat(log.hours) : log.hours
    return total + (Number.isFinite(hours) ? hours : 0)
  }, 0)
  const openTasks = tasks.filter((task) => task.status !== 'done' && task.status !== 'cancelled')
  const today = new Date().toISOString().slice(0, 10)
  const overdueTasks = openTasks.filter((task) => task.due_date && task.due_date < today).length
  const weekStart = new Date()
  weekStart.setDate(weekStart.getDate() - 6)
  const weekStartDate = weekStart.toISOString().slice(0, 10)
  const weeklyHours = workLogs.reduce((total, log) => {
    if (log.work_date < weekStartDate) return total
    const hours = typeof log.hours === 'string' ? Number.parseFloat(log.hours) : log.hours
    return total + (Number.isFinite(hours) ? hours : 0)
  }, 0)
  const commercialMinutes = commercialActivity.rows.reduce(
    (sum, row) => sum + Number(row.duration_minutes ?? 0),
    0,
  )
  const additionalMinutes = commercialActivity.rows.reduce(
    (sum, row) => sum + (row.already_logged ? 0 : Number(row.duration_minutes ?? 0)),
    0,
  )
  const additionalWeeklyMinutes = commercialActivity.rows.reduce(
    (sum, row) =>
      sum +
      (!row.already_logged && row.work_date >= weekStartDate
        ? Number(row.duration_minutes ?? 0)
        : 0),
    0,
  )
  const missingDuration = commercialActivity.rows.filter(
    (row) => row.duration_minutes === null,
  ).length
  const byLead = new Map<
    string,
    { id: string | null; name: string; minutes: number; count: number }
  >()
  for (const row of commercialActivity.rows) {
    const key = row.lead_id ?? ''
    const lead = byLead.get(key) ?? {
      id: row.lead_id,
      name: row.lead_name || 'Sin lead',
      minutes: 0,
      count: 0,
    }
    lead.minutes += Number(row.duration_minutes ?? 0)
    lead.count++
    byLead.set(key, lead)
  }
  const topCommercialLeads = [...byLead.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 10)
  const recentActivity: MemberActivity[] = [
    ...interactions.map((interaction) => ({
      id: `interaction-${interaction.id}`,
      kind: 'interaction' as const,
      title: INTERACTION_LABELS[interaction.type] ?? 'Registró una interacción',
      detail: interaction.subject ?? interaction.leads?.name ?? 'Lead',
      created_at: interaction.created_at,
      href: interaction.leads ? `/leads/${interaction.leads.id}` : null,
    })),
    ...taskComments.map((comment) => ({
      id: `comment-${comment.id}`,
      kind: 'comment' as const,
      title: 'Comentó una tarea',
      detail: comment.tasks?.title ?? 'Tarea',
      created_at: comment.created_at,
      href: comment.tasks ? `/tasks/${comment.tasks.id}` : null,
    })),
    ...workLogs.map((log) => ({
      id: `work-log-${log.id}`,
      kind: 'work_log' as const,
      title: `Registró ${hoursLabel(Number(log.hours) || 0)}`,
      detail: projectById.get(log.project_id)?.name ?? log.projects?.name ?? 'Proyecto',
      created_at: log.work_date,
      href: log.project_id ? `/projects/${log.project_id}` : null,
    })),
  ]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 12)

  const activityCard = (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Actividad reciente</CardTitle>
          {isOverview && (
            <Link
              href={tabHref('actividad')}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Ver actividad
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
        <CardDescription>
          Últimas acciones registradas en leads, tareas y partes de horas.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {recentActivity.length === 0 ? (
          <EmptySection
            title="Sin actividad registrada"
            description="Todavía no hay acciones registradas para este miembro."
          />
        ) : (
          <ol className="divide-y divide-border">
            {recentActivity.slice(0, isOverview ? 5 : recentActivity.length).map((activity) => {
              const ActivityIcon = ACTIVITY_ICONS[activity.kind]
              const content = (
                <>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <ActivityIcon className="size-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{activity.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{activity.detail}</p>
                  </div>
                  <time
                    dateTime={activity.created_at}
                    title={formatDate(activity.created_at)}
                    className="shrink-0 text-xs text-muted-foreground"
                  >
                    {relativeTime(activity.created_at)}
                  </time>
                </>
              )
              return (
                <li key={activity.id}>
                  {activity.href ? (
                    <Link
                      href={activity.href}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 px-4 py-3">{content}</div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  )

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {header}

      {isOverview && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Leads asignados"
              value={leadCount ?? leadsData?.length ?? 0}
              icon={Users}
              tone="info"
              href={tabHref('comercial')}
            />
            <StatCard
              label="Proyectos"
              value={projects.length}
              icon={BriefcaseBusiness}
              tone="success"
              href={tabHref('proyectos')}
            />
            <StatCard
              label="Tareas abiertas"
              value={openTasks.length}
              icon={CheckSquare}
              tone={overdueTasks > 0 ? 'warning' : 'default'}
              hint={
                overdueTasks > 0
                  ? `${overdueTasks} vencida${overdueTasks === 1 ? '' : 's'}`
                  : undefined
              }
              href={tabHref('proyectos')}
            />
            <StatCard
              label="Horas últimos 7 días"
              href={tabHref('actividad')}
              value={hoursLabel(weeklyHours + additionalWeeklyMinutes / 60)}
              icon={Clock3}
              hint={
                commercialActivity.error
                  ? 'Actividad CRM no disponible'
                  : `${hoursLabel(weeklyHours)} en proyectos · ${hoursLabel(additionalWeeklyMinutes / 60)} adicionales CRM`
              }
            />
          </div>
          {(overdueTasks > 0 || (staleLeadCount ?? 0) > 0) && (
            <Card className="border-amber-500/20 bg-amber-500/3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TriangleAlert
                    className="size-4 text-amber-600 dark:text-amber-400"
                    aria-hidden
                  />
                  Requiere atención
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {overdueTasks > 0 ? (
                  <Link
                    href={`/tasks?view=list&assignee=${member.id}`}
                    className="rounded-md bg-background px-3 py-2 text-sm font-medium shadow-xs transition-colors hover:bg-muted"
                  >
                    {overdueTasks} tarea{overdueTasks === 1 ? '' : 's'} vencida
                    {overdueTasks === 1 ? '' : 's'}
                  </Link>
                ) : null}
                {(staleLeadCount ?? 0) > 0 ? (
                  <Link
                    href={`/leads?view=list&assignee=${member.id}&attention=stale`}
                    className="rounded-md bg-background px-3 py-2 text-sm font-medium shadow-xs transition-colors hover:bg-muted"
                  >
                    {staleLeadCount} lead{staleLeadCount === 1 ? '' : 's'} estancado
                    {staleLeadCount === 1 ? '' : 's'}
                  </Link>
                ) : null}
              </CardContent>
            </Card>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            {activityCard}
            <Card>
              <CardHeader>
                <CardTitle>Perfil</CardTitle>
              </CardHeader>
              <CardContent>
                <DetailGrid>
                  <DetailRow label="Incorporación">
                    <span title={member.created_at}>{formatDate(member.created_at)}</span>
                  </DetailRow>
                  <DetailRow label="Antigüedad">{relativeTime(member.created_at)}</DetailRow>
                  <DetailRow label="Reparto de leads">
                    {member.leads_assignable ? 'Incluido' : 'Excluido'}
                  </DetailRow>
                  <DetailRow label="Email">
                    <a
                      className="inline-flex items-center gap-1 hover:text-primary"
                      href={`mailto:${member.email}`}
                    >
                      <Mail className="size-3.5" />
                      {member.email}
                    </a>
                  </DetailRow>
                  {member.phone ? (
                    <DetailRow label="Teléfono">
                      <a
                        className="inline-flex items-center gap-1 hover:text-primary"
                        href={`tel:${member.phone}`}
                      >
                        <Phone className="size-3.5" />
                        {member.phone}
                      </a>
                    </DetailRow>
                  ) : null}
                  {member.github_handle ? (
                    <DetailRow label="GitHub">
                      <a
                        className="inline-flex items-center gap-1 hover:text-primary"
                        href={`https://github.com/${member.github_handle}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Github className="size-3.5" />
                        {member.github_handle}
                      </a>
                    </DetailRow>
                  ) : null}
                </DetailGrid>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {isCommercial && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle>Leads asignados</CardTitle>
                <Link
                  href={`/leads?view=list&assignee=${member.id}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Ver todos
                </Link>
              </div>
              <CardDescription>
                {leadCount ?? leadsData?.length ?? 0} {leadCount === 1 ? 'lead' : 'leads'} en total.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {(leadsData ?? []).length === 0 ? (
                <EmptySection
                  title="Sin leads asignados"
                  description="Este miembro todavía no tiene leads a su cargo."
                />
              ) : (
                <div className="divide-y divide-border">
                  {(leadsData ?? []).map((lead) => (
                    <Link
                      key={lead.id as string}
                      href={`/leads/${lead.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{lead.name as string}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {(lead.company as string | null) ?? 'Sin empresa'}
                        </p>
                      </div>
                      <StatusBadge meta={LEAD_STATUS} value={lead.status as string} />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Actividad comercial</CardTitle>
              <CardDescription>
                {commercialActivity.error
                  ? 'No se ha podido consultar la actividad del CRM.'
                  : `${hoursLabel(commercialMinutes / 60)} en llamadas y reuniones · ${hoursLabel(additionalMinutes / 60)} adicionales a los partes de proyecto.`}
              </CardDescription>
            </CardHeader>
            {!commercialActivity.error && (
              <CardContent className="space-y-3">
                {missingDuration > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {missingDuration} interacciones sin duración registrada.
                  </p>
                )}
                {topCommercialLeads.length === 0 ? (
                  <EmptySection
                    title="Sin actividad comercial"
                    description="No hay llamadas ni reuniones registradas."
                  />
                ) : (
                  <div className="divide-y divide-border">
                    {topCommercialLeads.map((lead) => (
                      <div
                        key={lead.id ?? 'unassigned'}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          {lead.id ? (
                            <Link
                              href={`/leads/${lead.id}`}
                              className="font-medium hover:underline"
                            >
                              {lead.name}
                            </Link>
                          ) : (
                            <span>{lead.name}</span>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {lead.count} interacciones
                          </p>
                        </div>
                        <span className="shrink-0 font-medium tabular-nums">
                          {hoursLabel(lead.minutes / 60)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            )}
          </Card>
        </div>
      )}

      {isWork && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card>
            <CardHeader>
              <CardTitle>Proyectos</CardTitle>
              <CardDescription>
                Proyectos relacionados con sus tareas, horas y propuestas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {projects.length === 0 ? (
                <EmptySection
                  title="Sin proyectos todavía"
                  description="Aún no hay actividad de este miembro en proyectos."
                />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {projects.map((project) => (
                    <Link
                      key={project.id}
                      href={`/projects/${project.id}`}
                      className="rounded-lg border border-border/70 p-3 transition-colors hover:border-primary/40 hover:bg-muted/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate font-medium">{project.name}</span>
                        <StatusBadge meta={PROJECT_STATUS} value={project.status} />
                      </div>
                      {project.client_name ? (
                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {project.client_name}
                        </span>
                      ) : null}
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle>Tareas</CardTitle>
                <Link
                  href={`/tasks?view=list&assignee=${member.id}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Ver asignadas
                </Link>
              </div>
              <CardDescription>Asignadas directamente o como colaborador.</CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {tasks.length === 0 ? (
                <EmptySection
                  title="Sin tareas"
                  description="Este miembro todavía no tiene tareas asignadas."
                />
              ) : (
                <div className="divide-y divide-border">
                  {tasks.slice(0, 12).map((task) => {
                    const project = task.project_id
                      ? projectById.get(task.project_id)
                      : task.projects
                    return (
                      <Link
                        key={task.id}
                        href={`/tasks/${task.id}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{task.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {project?.name ?? 'Sin proyecto'}
                            {task.due_date ? ` · ${formatDate(task.due_date)}` : ''}
                          </p>
                        </div>
                        <StatusBadge meta={TASK_STATUS} value={task.status} />
                      </Link>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {isActivity && (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          {activityCard}
          <Card>
            <CardHeader>
              <CardTitle>Últimas horas registradas</CardTitle>
              <CardDescription>
                {hoursLabel(totalHours)} acumuladas en partes de horas.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {workLogs.length === 0 ? (
                <EmptySection
                  title="Sin horas registradas"
                  description="Todavía no hay partes de horas de este miembro."
                />
              ) : (
                <div className="divide-y divide-border">
                  {workLogs.slice(0, 10).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {projectById.get(log.project_id)?.name ??
                            log.projects?.name ??
                            'Proyecto'}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {formatDate(log.work_date)}
                          {log.note ? ` · ${log.note}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 font-medium tabular-nums">
                        {hoursLabel(Number(log.hours) || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
