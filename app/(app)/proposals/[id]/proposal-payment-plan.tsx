'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { RecordTable } from '@/components/layout/record-table'
import { PaymentPlanEditor } from '@/components/proposals/payment-plan-editor'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import type { PaymentPlanItem } from '@/lib/proposals/scope'

import { createInvoiceFromProposalPlanItem } from '../../invoices/actions'
import { updateProposalPaymentPlan } from '../actions'

type InvoiceRef = {
  id: string
  planItemId: string
  number: string
  status: string
  total: number
  paid: number
}
type ExternalPaymentRef = { planItemId: string; amount: number }

type Props = {
  proposalId: string
  initialPlan: PaymentPlanItem[]
  initialVersion: number
  total: number
  canEdit: boolean
  invoices: InvoiceRef[]
  externalPayments: ExternalPaymentRef[]
}

/** Keeps future collection dates editable without reopening the accepted proposal. */
export function ProposalPaymentPlan({
  proposalId,
  initialPlan,
  initialVersion,
  total,
  canEdit,
  invoices,
  externalPayments,
}: Props) {
  const router = useRouter()
  const feedback = useFormFeedback({ successResetMs: 4_000 })
  const [plan, setPlan] = useState(initialPlan)
  const [version, setVersion] = useState(initialVersion)
  const [pending, startTransition] = useTransition()
  const invoiceByItem = new Map(invoices.map((invoice) => [invoice.planItemId, invoice]))
  const externalPaymentByItem = new Map(
    externalPayments.map((payment) => [payment.planItemId, payment]),
  )
  const lockedIds = [
    ...invoices.map((invoice) => invoice.planItemId),
    ...externalPayments.map((payment) => payment.planItemId),
  ]

  const prepareInvoice = (planItemId: string) => {
    feedback.setPending()
    startTransition(async () => {
      const result = await createInvoiceFromProposalPlanItem({ proposalId, planItemId })
      if (!result.ok) return feedback.setError(result.error)
      router.push(`/invoices/${result.id}/edit`)
    })
  }

  const recordExternalPayment = (planItemId: string) => {
    feedback.setPending()
    startTransition(async () => {
      const result = await createInvoiceFromProposalPlanItem({
        proposalId,
        planItemId,
        markPaidExternally: true,
      })
      if (!result.ok) return feedback.setError(result.error)
      feedback.setSuccess('Pago registrado')
      router.refresh()
    })
  }

  const save = () => {
    feedback.setPending()
    startTransition(async () => {
      const result = await updateProposalPaymentPlan({
        id: proposalId,
        expected_version: version,
        payment_plan: plan,
      })
      if (!result.ok) {
        feedback.setError(result.error)
        return
      }
      setVersion(result.version)
      feedback.setSuccess('Calendario de cobros guardado')
      router.refresh()
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Calendario de facturación</CardTitle>
        <p className="text-sm text-muted-foreground">
          Ajusta los próximos cobros sin modificar la propuesta aceptada. Los plazos ya facturados
          se gestionan desde su factura.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PaymentPlanEditor
          plan={plan}
          total={total}
          onChange={setPlan}
          locked={!canEdit}
          lockedItemIds={lockedIds}
        />
        <RecordTable
          title="Plazos de facturación"
          view="proposal-installments"
          placeholder="Buscar por plazo o factura…"
          columns={[
            { key: 'title', label: 'Plazo' },
            { key: 'amount', label: 'Importe', format: 'money', total: 'sum' },
            { key: 'paid', label: 'Cobrado', format: 'money', total: 'sum' },
            { key: 'balance', label: 'Pendiente', format: 'money', total: 'sum' },
            { key: 'status', label: 'Factura y estado', filter: true },
          ]}
          rows={plan.map((item) => {
            const invoice = invoiceByItem.get(item.id)
            const externalPayment = externalPaymentByItem.get(item.id)
            const amount = (total * item.percentage) / 100
            const paid = (invoice?.paid ?? 0) + (externalPayment?.amount ?? 0)
            return {
              id: item.id,
              cells: {
                title: {
                  value: item.title,
                  content: (
                    <span>
                      {item.title}
                      <span className="ml-2 text-xs text-muted-foreground">{item.percentage}%</span>
                    </span>
                  ),
                },
                amount,
                paid,
                balance: Math.max(0, amount - paid),
                status: {
                  value:
                    invoice?.status ??
                    (externalPayment ? 'Pagado fuera del sistema' : 'Sin preparar'),
                  search: invoice?.number,
                  content: invoice ? (
                    <Link href={`/invoices/${invoice.id}`} className="text-primary hover:underline">
                      {invoice.number} · {invoice.status}
                    </Link>
                  ) : externalPayment ? (
                    <span className="text-emerald-700">Pagado fuera del sistema</span>
                  ) : (
                    <span className="text-muted-foreground">Sin preparar</span>
                  ),
                },
              },
              rowActions: lockedIds.includes(item.id) ? null : (
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!canEdit || pending}
                    onClick={() => recordExternalPayment(item.id)}
                  >
                    Marcar pagado
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!canEdit || pending}
                    onClick={() => prepareInvoice(item.id)}
                  >
                    Preparar borrador
                  </Button>
                </div>
              ),
            }
          })}
        />
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={save} disabled={pending}>
              Guardar calendario
            </Button>
            <FormFeedback state={feedback.state} pendingLabel="Guardando…" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
