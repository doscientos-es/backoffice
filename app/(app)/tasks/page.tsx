import type { Metadata } from 'next'
import Link from 'next/link'

import { ListControls } from '@/components/layout/list-controls'
import { PageHeader } from '@/components/layout/page-header'
import { BlockerBadge } from '@/components/tasks/blocker-badge'
import { StatusBadge } from '@/components/ui/status-badge'
import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { TASK_PRIORITY, TASK_STATUS, type TaskPriority, type TaskStatus } from '@/lib/status'
import { createServerClient } from '@/lib/supabase/server'
import { listTasksBoard, listTasksList } from '@/lib/tasks/queries'
import { TASK_LIST_PAGE_SIZE, TASK_SORT_COLUMNS } from '@/lib/tasks/types'
import { formatDate } from '@/lib/utils'
import { parsePage, parseSortParam, parseStringParam } from '@/lib/utils/search-params'

import { TaskCreateDialog } from './task-create-dialog'
import { TaskRowActions } from './task-row-actions'
import { type KanbanTask, TasksKanban } from './tasks-kanban'
import { TasksList } from './tasks-list'
import { TasksViewToggle } from './view-toggle'

export const metadata: Metadata = { title: 'Tareas · doscientos' }
export const dynamic = 'force-dynamic'

const STATUS_OPTIONS = (Object.keys(TASK_STATUS) as TaskStatus[]).map((value) => ({
  value,
  label: TASK_STATUS[value].label,
}))

const PRIORITY_ORDER: TaskPriority[] = ['urgent', 'high', 'medium', 'low']
const PRIORITY_OPTIONS = PRIORITY_ORDER.map((value) => ({
  value,
  label: TASK_PRIORITY[value].label,
}))

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requireUser()
  const canCreate = can(user.role, 'tasks.write')
  const sp = await searchParams
  const view: 'board' | 'list' = parseStringParam(sp, 'view') === 'list' ? 'list' : 'board'
  const q = parseStringParam(sp, 'q')
  const status = parseStringParam(sp, 'status')
  const priority = parseStringParam(sp, 'priority')
  const blockedOnly = parseStringParam(sp, 'blocked') === 'yes'
  const projectId = parseStringParam(sp, 'project')
  const assigneeParam = parseStringParam(sp, 'assignee')
  const page = parsePage(sp)
  const { sort, dir } = parseSortParam(sp, TASK_SORT_COLUMNS, 'priority', 'desc')

  const supabase = await createServerClient()

  const membersPromise = Promise.resolve(
    supabase.from('team_members').select('id, name').is('deleted_at', null).order('name'),
  ).then(({ data }) =>
    ((data ?? []) as Array<{ id: string; name: string }>).filter(
      (member) => user.role !== 'delivery' || member.id === user.id,
    ),
  )
  const tasksPromise = (async () => {
    // Without an owner filter, tasks can load before the options finish.
    const members = assigneeParam ? await membersPromise : []
    const assigneeId = members.some((member) => member.id === assigneeParam) ? assigneeParam : ''
    const params = { q, priority, projectId, assigneeId, blockedOnly }
    if (view === 'board') {
      return { view: 'board' as const, ...(await listTasksBoard(params)) }
    }
    return {
      view: 'list' as const,
      ...(await listTasksList({ ...params, status, page, sort, dir })),
    }
  })()

  const leadsQuery = (() => {
    if (user.role === 'delivery') return Promise.resolve({ data: [] })
    return supabase
      .from('leads')
      .select('id, name')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
  })()

  const [{ data: projects }, { data: leads }, { data: clients }, membersList, taskResult] =
    await Promise.all([
      supabase.from('projects').select('id, name').is('deleted_at', null).order('name'),
      leadsQuery,
      user.role === 'delivery'
        ? Promise.resolve({ data: [] })
        : supabase.from('clients').select('id, name').is('deleted_at', null).order('name'),
      membersPromise,
      tasksPromise,
    ])

  const projectsList = (projects ?? []) as Array<{ id: string; name: string }>
  const leadsList = (leads ?? []) as Array<{ id: string; name: string }>
  const clientsList = (clients ?? []) as Array<{ id: string; name: string }>
  const PROJECT_OPTIONS = projectsList.map((p) => ({ value: p.id, label: p.name }))
  const ASSIGNEE_OPTIONS = membersList.map((member) => ({ value: member.id, label: member.name }))
  const assigneeId = membersList.some((member) => member.id === assigneeParam) ? assigneeParam : ''

  if (taskResult.view === 'board') {
    const { items, capped, error: boardErr } = taskResult
    const tasks = items as KanbanTask[]

    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Tareas"
          description="Organiza el trabajo del equipo y relaciónalo opcionalmente con proyectos, leads o clientes."
          actions={
            <div className="flex items-center gap-2">
              <TasksViewToggle view={view} />
              {canCreate ? (
                <TaskCreateDialog
                  projects={projectsList}
                  leads={leadsList}
                  clients={clientsList}
                  members={membersList}
                  currentUserId={user.id}
                />
              ) : null}
            </div>
          }
        />
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <ListControls
            searchKey="q"
            searchPlaceholder="Buscar por título…"
            filters={[
              { key: 'project', label: 'Proyecto', options: PROJECT_OPTIONS, searchable: true },
              { key: 'priority', label: 'Prioridad', options: PRIORITY_OPTIONS },
              {
                key: 'blocked',
                label: 'Bloqueos',
                options: [{ value: 'yes', label: 'Solo bloqueadas' }],
              },
              {
                key: 'assignee',
                label: 'Responsable',
                options: ASSIGNEE_OPTIONS,
                searchable: true,
              },
            ]}
            presentation="panel"
            className="border-b-0"
          />
        </div>
        {boardErr ? (
          <p className="text-sm text-destructive">{boardErr}</p>
        ) : (
          <TasksKanban
            tasks={tasks}
            capped={capped}
            projects={projectsList}
            leads={leadsList}
            clients={clientsList}
            members={membersList}
            currentUserId={user.id}
          />
        )}
      </div>
    )
  }

  const { data, count, error } = taskResult

  const rows = data.map((t) => ({
    id: t.id,
    href: `/tasks/${t.id}`,

    cells: {
      titulo: {
        content: (
          <span className="flex flex-wrap items-center gap-2">
            {t.title}
            <BlockerBadge reason={t.blocked_reason} />
          </span>
        ),
        value: t.title,
      },
      contexto: {
        content:
          t.projects || t.leads || t.clients ? (
            <div key={`context-${t.id}`} className="flex flex-wrap gap-x-2 gap-y-0.5">
              {t.projects ? (
                <Link href={`/projects/${t.projects.id}`} className="hover:underline">
                  {t.projects.name}
                </Link>
              ) : null}
              {t.leads ? (
                <Link href={`/leads/${t.leads.id}`} className="hover:underline">
                  {t.leads.name}
                </Link>
              ) : null}
              {t.clients ? (
                <Link href={`/clients/${t.clients.id}`} className="hover:underline">
                  {t.clients.name}
                </Link>
              ) : null}
            </div>
          ) : (
            <span key={`context-${t.id}`} className="text-muted-foreground">
              Personal
            </span>
          ),
        value: [t.projects?.name, t.leads?.name, t.clients?.name].filter(Boolean).join(' · '),
      },
      estado: {
        content: <StatusBadge key={`s-${t.id}`} meta={TASK_STATUS} value={t.status} />,
        value: t.status,
      },
      prioridad: {
        content: <StatusBadge key={`pr-${t.id}`} meta={TASK_PRIORITY} value={t.priority} />,
        value: t.priority,
      },
      asignada: { content: t.team_members?.name ?? '—', value: t.team_members?.name ?? '' },
      vence: { content: formatDate(t.due_date), value: t.due_date ?? '' },
      actions: { content: <TaskRowActions key={`a-${t.id}`} taskId={t.id} status={t.status} /> },
    },
  }))

  return (
    <TasksList
      title="Tareas"
      description="Organiza el trabajo del equipo y relaciónalo opcionalmente con proyectos, leads o clientes."
      empty={
        q || status || priority || projectId || assigneeId || blockedOnly
          ? 'Sin coincidencias.'
          : 'Aún no hay tareas.'
      }
      error={error ?? undefined}
      searchKey="q"
      searchPlaceholder="Buscar por título…"
      filters={[
        { key: 'project', label: 'Proyecto', options: PROJECT_OPTIONS, searchable: true },
        { key: 'status', label: 'Estado', options: STATUS_OPTIONS },
        { key: 'priority', label: 'Prioridad', options: PRIORITY_OPTIONS },
        {
          key: 'blocked',
          label: 'Bloqueos',
          options: [{ value: 'yes', label: 'Solo bloqueadas' }],
        },
        { key: 'assignee', label: 'Responsable', options: ASSIGNEE_OPTIONS, searchable: true },
      ]}
      sortState={{ sort, dir }}
      pagination={{ page, pageSize: TASK_LIST_PAGE_SIZE, total: count }}
      actions={
        <div className="flex items-center gap-2">
          <TasksViewToggle view={view} />
          {canCreate ? (
            <TaskCreateDialog
              projects={projectsList}
              leads={leadsList}
              clients={clientsList}
              members={membersList}
              currentUserId={user.id}
            />
          ) : null}
        </div>
      }
      emptyAction={
        canCreate ? (
          <TaskCreateDialog
            projects={projectsList}
            leads={leadsList}
            clients={clientsList}
            members={membersList}
            currentUserId={user.id}
          />
        ) : null
      }
      addHref={canCreate ? '/tasks/new' : undefined}
      addLabel={canCreate ? 'Nueva tarea' : undefined}
      columns={[
        { key: 'titulo', label: 'Título', sortKey: 'title' },
        { key: 'contexto', label: 'Contexto' },
        { key: 'estado', label: 'Estado', sortKey: 'status' },
        { key: 'prioridad', label: 'Prioridad', sortKey: 'priority' },
        { key: 'asignada', label: 'Asignada' },
        { key: 'vence', label: 'Vence', sortKey: 'due_date' },
        { key: 'actions', label: '', align: 'right' },
      ]}

      exportFilename="tareas"
      rows={rows}
    />
  )
}
