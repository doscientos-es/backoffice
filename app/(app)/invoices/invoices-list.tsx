'use client'

import { CheckCircle2, ChevronRight } from 'lucide-react'
import Link from 'next/link'

import { ListPage, type ListPageProps } from '@/components/layout/list-page'

import { bulkMarkInvoicesPaid } from './actions'

type InvoicesListProps = Omit<ListPageProps, 'bulkActions'>

export function InvoicesList(props: InvoicesListProps) {
  return (
    <ListPage
      {...props}
      mobileRow={(row) => {
        if (!row.href) return null
        const hasConcepts = row.cells.conceptos?.content != null
        return (
          <article className="min-w-0 overflow-hidden rounded-md border border-border">
            <Link
              href={row.href}
              className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            >
              <span className="min-w-0 text-sm font-medium wrap-break-word">
                {row.cells.n?.content}
              </span>
              <span className="whitespace-nowrap tabular-nums">{row.cells.importe?.content}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
            <div className="min-w-0 space-y-0.5 px-3 pb-2 text-sm wrap-break-word">
              {row.cells.cliente?.content}
              {hasConcepts ? <div>{row.cells.conceptos?.content}</div> : null}
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border px-3">
              <div className="flex flex-wrap items-center gap-1.5 py-1 text-xs text-muted-foreground">
                {row.cells.estado?.content}
                {row.cells.verifactu?.content}
                {row.cells.emision?.content}
              </div>
              {row.rowActions}
            </div>
          </article>
        )
      }}
      bulkActions={[
        {
          label: 'Marcar cobradas · transferencia',
          icon: CheckCircle2,
          onAction: async (ids) => {
            const result = await bulkMarkInvoicesPaid({ ids })
            if (!result.ok) throw new Error(result.error)
          },
        },
      ]}
    />
  )
}
