'use client'

import { ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { RecordTable } from '@/components/layout/record-table'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/status-badge'
import { INVOICE_STATUS } from '@/lib/status'
import type { PeriodRow } from '@/lib/subscriptions/billing-periods'
import { formatDate } from '@/lib/utils'

import { generateNextSubscriptionInvoiceDraft, generateSubscriptionInvoicesNow } from '../actions'

type Props = {
  subscriptionId: string
  rows: PeriodRow[]
  /** The user may create drafts (not a viewer). */
  canEdit: boolean
  /** Subscription is active, so drafts can be generated. */
  isActive: boolean
  overdueCount: number
}

export function SubscriptionPeriods({
  subscriptionId,
  rows,
  canEdit,
  isActive,
  overdueCount,
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      const res = await action()
      if (!res.ok) setError(res.error ?? 'Algo ha fallado. Inténtalo de nuevo.')
      else router.refresh()
    })
  }

  const generateOne = () => run(() => generateNextSubscriptionInvoiceDraft({ id: subscriptionId }))
  const generateAll = () => run(() => generateSubscriptionInvoicesNow({ id: subscriptionId }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Facturas de la suscripción</CardTitle>
        <CardDescription>
          Las facturas se emiten solas al empezar cada período. Aquí puedes ver el estado de cada
          una y adelantar el borrador si lo necesitas.
        </CardDescription>
        {canEdit && isActive && overdueCount > 1 ? (
          <CardAction>
            <Button type="button" size="sm" disabled={pending} onClick={generateAll}>
              Generar {overdueCount} pendientes
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {canEdit && !isActive ? (
          <p className="text-sm text-muted-foreground">
            La suscripción no está activa: no se generarán facturas hasta que la actives.
          </p>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <RecordTable
          title="Facturas de la suscripción"
          view="subscription-periods"
          placeholder="Buscar por período o factura…"
          columns={[
            { key: 'period', label: 'Período' },
            { key: 'number', label: 'Factura' },
            { key: 'status', label: 'Estado', filter: true },
            { key: 'total', label: 'Total', format: 'money', total: 'sum' },
          ]}
          rows={rows.map((row) => {
            const invoice = row.invoice
            const name = invoice?.full_number ?? 'Borrador'
            return {
              id: row.start,
              cells: {
                period: {
                  value: row.start,
                  content: formatDate(row.start),
                  search: formatDate(row.start),
                },
                number: invoice
                  ? {
                      value: name,
                      content: (
                        <Link
                          href={`/invoices/${invoice.id}`}
                          prefetch={false}
                          className="font-medium text-primary hover:underline"
                        >
                          {name}
                        </Link>
                      ),
                    }
                  : null,
                status: invoice
                  ? {
                      value:
                        INVOICE_STATUS[invoice.status as keyof typeof INVOICE_STATUS]?.label ??
                        invoice.status,
                      content: <StatusBadge meta={INVOICE_STATUS} value={invoice.status} />,
                    }
                  : {
                      value: row.state === 'overdue' ? 'Pendiente' : 'Aún no emitida',
                      content: (
                        <span className="block max-w-64 text-xs">
                          {row.state === 'overdue'
                            ? 'Pendiente de la próxima ejecución.'
                            : `Se generará el ${formatDate(row.start)}.`}
                        </span>
                      ),
                    },
                total: invoice?.total,
              },
              rowActions: invoice ? (
                <Button asChild size="sm" variant="ghost">
                  <Link
                    href={`/invoices/${invoice.id}`}
                    prefetch={false}
                    aria-label={`Ver factura ${name}`}
                  >
                    Ver <ArrowUpRight className="size-3.5" />
                  </Link>
                </Button>
              ) : canEdit && isActive && row.canGenerate ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={generateOne}
                >
                  {pending ? 'Generando…' : 'Generar borrador'}
                </Button>
              ) : null,
            }
          })}
        />
      </CardContent>
    </Card>
  )
}
