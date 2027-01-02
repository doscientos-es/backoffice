import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { requireUser } from '@/lib/auth'
import { listAccessibleProjects, listProjects } from '@/lib/projects/queries'
import { PROJECT_LIST_PAGE_SIZE, PROJECT_SORT_COLUMNS } from '@/lib/projects/types'
import { PROJECT_STATUS } from '@/lib/status'
import { cn, formatDate } from '@/lib/utils'
import {
  parseEnumParam,
  parsePage,
  parseSortParam,
  parseStringParam,
} from '@/lib/utils/search-params'

import { GitHubModeBadge } from './github-mode-badge'
import type { GitHubSyncMode } from './github-sync-section'
import { ProjectsList } from './projects-list'

export const metadata: Metadata = { title: 'Proyectos · doscientos' }
export const dynamic = 'force-dynamic'

const STATUS_OPTIONS = [
  { value: 'open', label: 'Sin finalizar' },
  ...Object.entries(PROJECT_STATUS).map(([value, { label }]) => ({ value, label })),
]
const PROJECT_VIEWS = [
  { status: '', label: 'Todos' },
  { status: 'open', label: 'Sin finalizar' },
  { status: 'done', label: 'Finalizados' },
] as const
const PROJECT_COLUMNS = [
  { key: 'nombre', label: 'Nombre', sortKey: 'name' },
  { key: 'cliente', label: 'Cliente' },
  { key: 'estado', label: 'Estado', sortKey: 'status' },
  { key: 'actualizado', label: 'Actualizado', sortKey: 'updated_at' },
]
function projectCells(project: {
  name: string
  client_name: string | null
  status: string | null
  updated_at: string | null
}) {
  return {
    nombre: { content: project.name, value: project.name },
    cliente: { content: project.client_name ?? '—', value: project.client_name ?? '' },
    estado: {
      content: <StatusBadge meta={PROJECT_STATUS} value={project.status} />,
      value: project.status ?? '',
    },
    actualizado: { content: formatDate(project.updated_at), value: project.updated_at ?? '' },
  }
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requireUser()
  const canEdit = user.role !== 'viewer'
  const sp = await searchParams
  const q = parseStringParam(sp, 'q')
  const status =
    parseEnumParam(
      sp,
      'status',
      STATUS_OPTIONS.map(({ value }) => value),
    ) ?? ''
  const leadId = parseStringParam(sp, 'lead')
  const page = parsePage(sp)
  const assigned = user.role === 'delivery'
  const { sort, dir } = parseSortParam(
    sp,
    PROJECT_SORT_COLUMNS,
    assigned ? 'name' : 'updated_at',
    assigned ? 'asc' : 'desc',
  )
  const projectViews = (
    <nav aria-label="Vistas de proyectos" className="flex flex-wrap gap-1">
      {PROJECT_VIEWS.map((view) => {
        const query = new URLSearchParams()
        if (q) query.set('q', q)
        if (leadId) query.set('lead', leadId)
        if (sp.sort) query.set('sort', sort)
        if (sp.dir) query.set('dir', dir)
        if (view.status) query.set('status', view.status)
        const active = view.status === status
        return (
          <Link
            key={view.status}
            href={query.size ? `/projects?${query}` : '/projects'}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium focus-visible:outline-primary',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {view.label}
          </Link>
        )
      })}
    </nav>
  )

  if (assigned) {
    const { data: assignedProjects, count: assignedCount } = await listAccessibleProjects({
      q,
      status,
      page,
      sort,
      dir,
    })
    return (
      <ProjectsList
        canEdit={false}
        title="Proyectos asignados"
        summary={projectViews}
        empty="Aún no tienes proyectos asignados."
        error={undefined}
        searchKey="q"
        searchPlaceholder="Buscar por nombre…"
        filters={[{ key: 'status', label: 'Estado', options: STATUS_OPTIONS }]}
        sortState={{ sort, dir }}
        pagination={{ page, pageSize: PROJECT_LIST_PAGE_SIZE, total: assignedCount }}
        addHref=""
        addLabel=""
        columns={PROJECT_COLUMNS}
        exportFilename="proyectos-asignados"
        rows={assignedProjects.map((project) => ({
          id: project.id,
          href: `/projects/${project.id}`,
          data: {
            id: project.id,
            name: project.name,
            client_name: project.client_name ?? '—',
            status: project.status,
            description: project.description,
            updated_at: project.updated_at,
            github_sync_mode: project.github_sync_mode as GitHubSyncMode | null,
            github_repo: project.github_repo,
          },
          cells: projectCells(project),
        }))}
      />
    )
  }

  const { data, count } = await listProjects({ q, status, leadId, page, sort, dir })

  return (
    <ProjectsList
      canEdit={canEdit}
      title="Proyectos"
      summary={projectViews}
      empty={q || status || leadId ? 'Sin coincidencias.' : 'Aún no hay proyectos.'}
      error={undefined}
      searchKey="q"
      searchPlaceholder="Buscar por nombre…"
      filters={[{ key: 'status', label: 'Estado', options: STATUS_OPTIONS }]}
      sortState={{ sort, dir }}
      pagination={{ page, pageSize: PROJECT_LIST_PAGE_SIZE, total: count }}
      addHref="/projects/new"
      addLabel="Nuevo proyecto"
      actions={
        <Button asChild size="sm">
          <Link href="/projects/new">
            <Plus className="mr-2 h-4 w-4" />
            Nuevo
          </Link>
        </Button>
      }
      emptyAction={
        <Button asChild size="sm">
          <Link href="/projects/new">
            <Plus className="mr-2 h-4 w-4" />
            Crear primer proyecto
          </Link>
        </Button>
      }
      columns={[...PROJECT_COLUMNS, { key: 'github', label: 'GitHub' }]}
      exportFilename="proyectos"
      rows={data.map((p) => {
        const mode = (p.github_sync_mode as GitHubSyncMode | null) ?? 'none'
        return {
          id: p.id,
          href: `/projects/${p.id}`,
          data: {
            id: p.id,
            name: p.name,
            client_name: p.client_name ?? '—',
            status: p.status,
            description: p.description,
            updated_at: p.updated_at,
            github_sync_mode: mode,
            github_repo: p.github_repo,
          },
          cells: {
            ...projectCells(p),
            github: { content: <GitHubModeBadge key="gh" mode={mode} />, value: mode },
          },
        }
      })}
    />
  )
}
