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

import {
  generateExtraSubscriptionInvoiceDraft,
  generateNextSubscriptionInvoiceDraft,
  generateSubscriptionInvoicesNow,
} from '../actions'

type Props = {
  subscriptionId: string
  rows: PeriodRow[]
  /** The user may create drafts (not a viewer). */
  canEdit: boolean
  canEditInvoiceDraft: boolean
  /** Subscription is active, so drafts can be generated. */
  isActive: boolean
  canGenerateExtra: boolean
  overdueCount: number
}

export function SubscriptionPeriods({
  subscriptionId,
  rows,
  canEdit,
  canEditInvoiceDraft,
  isActive,
  canGenerateExtra,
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
  const extraDraft = rows.find(
    ({ invoice }) => invoice?.status === 'draft' && !invoice.subscription_period_start,
  )?.invoice

  const extraDraftHref = (id: string) => `/invoices/${id}${canEditInvoiceDraft ? '/edit' : ''}`

  function generateExtra() {
    setError(null)
    startTransition(async () => {
      const result = await generateExtraSubscriptionInvoiceDraft({ id: subscriptionId })
      if (!result.ok) setError(result.error)
      else router.push(extraDraftHref(result.invoiceId))
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Facturas de la suscripción</CardTitle>
        <CardDescription>
          Consulta los borradores recurrentes y crea una factura adicional para recargar la bolsa de
          horas sin adelantar el próximo período.
        </CardDescription>
        {canGenerateExtra || (canEdit && isActive && overdueCount > 1) ? (
          <CardAction className="flex flex-wrap justify-end gap-2 max-sm:col-span-2 max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-3 max-sm:justify-self-start">
            {canEdit && isActive && overdueCount > 1 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={generateAll}
              >
                Generar {overdueCount} pendientes
              </Button>
            ) : null}
            {canGenerateExtra &&
              (extraDraft ? (
                <Button asChild size="sm">
                  <Link href={extraDraftHref(extraDraft.id)}>
                    {canEditInvoiceDraft ? 'Editar borrador adicional' : 'Abrir borrador adicional'}
                  </Link>
                </Button>
              ) : (
                <Button type="button" size="sm" disabled={pending} onClick={generateExtra}>
                  Crear factura adicional
                </Button>
              ))}
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {canEdit && !isActive ? (
          <p className="text-sm text-muted-foreground">
            La suscripción no está activa: no se generarán facturas hasta que la actives.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <RecordTable
          title="Facturas de la suscripción"
          view="subscription-periods"
          placeholder="Buscar por período o factura…"
          columns={[
            { key: 'period', label: 'Período o fecha' },
            { key: 'number', label: 'Factura' },
            { key: 'status', label: 'Estado', filter: true },
            { key: 'total', label: 'Total', format: 'money', total: 'sum' },
          ]}
          rows={rows.map((row) => {
            const invoice = row.invoice
            const name = invoice?.full_number ?? 'Borrador'
            const date = formatDate(row.start)
            const period =
              invoice && !invoice.subscription_period_start ? `${date} · Adicional` : date
            return {
              id: invoice?.id ?? row.start,
              cells: {
                period: {
                  value: row.start,
                  content: period,
                  search: period,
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
