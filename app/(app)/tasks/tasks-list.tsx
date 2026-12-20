'use client'

import { CheckCircle2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { ListPage, type ListPageProps } from '@/components/layout/list-page'

import { bulkCompleteTasks } from './actions'

type TasksListProps = Omit<ListPageProps, 'bulkActions'>

export function TasksList(props: TasksListProps) {
  const router = useRouter()

  return (
    <ListPage
      {...props}
      mobileRow={(row) => (
        <article className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex flex-wrap items-center gap-2">
            {row.cells.estado?.content}
            {row.cells.prioridad?.content}
          </div>
          {row.href ? (
            <Link
              href={row.href}
              className="flex min-h-11 items-center break-words text-sm font-semibold hover:underline"
            >
              {row.cells.titulo?.content}
            </Link>
          ) : (
            <div className="text-sm font-semibold">{row.cells.titulo?.content}</div>
          )}
          <div className="space-y-1 break-words text-xs text-muted-foreground">
            {row.cells.contexto?.content}
            <p>Asignada: {row.cells.asignada?.content}</p>
            <p>Vence: {row.cells.vence?.content}</p>
          </div>
          <div className="flex justify-end">{row.cells.actions?.content}</div>
        </article>
      )}
      bulkActions={[
        {
          label: 'Completar',
          icon: CheckCircle2,
          onAction: async (ids) => {
            const result = await bulkCompleteTasks({ ids })
            if (!result.ok) throw new Error(result.error)
            router.refresh()
          },
        },
      ]}
    />
  )
}
