'use client'

import { ChevronRight } from 'lucide-react'
import { lazy, useState } from 'react'

import { ListPage, type ListPageProps } from '@/components/layout/list-page'
import { DeferredContent } from '@/components/ui/deferred-content'
import { useOptimisticRemoval } from '@/lib/hooks/use-optimistic-removal'

import { deleteProject } from './actions'
import type { QuickProject } from './project-quick-view'

const ProjectQuickView = lazy(() =>
  import('./project-quick-view').then((module) => ({ default: module.ProjectQuickView })),
)

export function ProjectsList({
  canEdit = false,
  ...props
}: ListPageProps<QuickProject> & { canEdit?: boolean }) {
  const [selectedProject, setSelectedProject] = useState<QuickProject | null>(null)
  const { items: rows, remove } = useOptimisticRemoval(props.rows)

  const handleDelete = (id: string) => {
    // Close the drawer immediately; the row vanishes optimistically and
    // reappears (with a toast) if the server rejects the delete.
    setSelectedProject(null)
    remove(id, () => deleteProject({ id }), {
      errorMessage: 'No se pudo eliminar el proyecto',
    })
  }

  return (
    <>
      <ListPage
        {...props}
        rows={rows}
        mobileRow={(row) => (
          <button
            type="button"
            onClick={() => setSelectedProject(row.data ?? null)}
            className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left focus-visible:ring-2 focus-visible:ring-ring"
            disabled={!row.data}
          >
            <span className="min-w-0 flex-1 space-y-1">
              <span className="block break-words text-sm font-semibold">
                {row.cells.nombre?.content}
              </span>
              <span className="block break-words text-xs text-muted-foreground">
                {row.cells.cliente?.content}
              </span>
              <span className="flex flex-wrap items-center gap-2 text-xs">
                {row.cells.estado?.content}
                {row.cells.actualizado?.content}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        )}
        onRowClick={(row) => setSelectedProject(row.data ?? null)}
      />
      <DeferredContent active={selectedProject !== null}>
        <ProjectQuickView
          project={selectedProject}
          canEdit={canEdit}
          onDeleteAction={handleDelete}
          onCloseAction={() => setSelectedProject(null)}
        />
      </DeferredContent>
    </>
  )
}
