'use client'

import {
  Check,
  CircleDollarSign,
  Download,
  FileCheck,
  FilePenLine,
  Pencil,
  Send,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { IconButton } from '@/components/ui/icon-button'
import { invoiceProgress } from '@/lib/invoices/progress'
import { cn, formatDate, formatEUR } from '@/lib/utils'

import type { InvoiceActionInvoice } from './invoice-action-contracts'
import { aeatDeliveryLabel, getInvoiceActionPolicy } from './invoice-action-policy'
import { InvoiceIssuanceAction } from './invoice-issuance-action'
import { InvoiceMoreActions } from './invoice-more-actions'
import { InvoicePaymentActions } from './invoice-payment-actions'
import { RegularizeAeatButton } from './regularize-aeat-button'
import { SendAeatButton } from './send-aeat-button'
import { SendInvoiceButton } from './send-invoice-button'
import { useInvoiceStatusVerification } from './use-invoice-status-verification'

interface Props {
  invoice: InvoiceActionInvoice
  clientEmail?: string | null
  clientPhone?: string | null
  /** Timestamp of the most recent delivery to the client, if any. */
  lastSentAt?: string | null
  recipientFiscalReady?: boolean
  issuedAt?: string | null
  paidAt?: string | null
  number?: string | null
  hasItems?: boolean
}

/**
 * Composition root for invoice actions. Policy, security checks and individual
 * financial workflows live in focused modules so this component only declares
 * the visible action surface.
 */
export function InvoiceActions({
  invoice,
  clientEmail,
  clientPhone,
  lastSentAt = null,
  recipientFiscalReady,
  issuedAt,
  paidAt,
  number,
  hasItems = true,
}: Props) {
  const router = useRouter()
  const feedback = useFormFeedback()
  const policy = getInvoiceActionPolicy(invoice)
  const { challenge, verifyStatusChange } = useInvoiceStatusVerification(invoice.id, feedback)
  const progress = invoiceProgress(invoice.status, Boolean(lastSentAt))
  const needsItems = progress.next === 'issue' && !hasItems
  const remaining = Math.max(0, invoice.total - invoice.amountPaid)
  const steps = [
    {
      label: 'Borrador',
      note: 'Datos y conceptos',
      done: true,
      icon: FilePenLine,
      active: needsItems,
    },
    {
      label: 'Emitida',
      note: number ?? 'Número y fecha',
      done: progress.issued || Boolean(number),
      icon: FileCheck,
      active: progress.next === 'issue' && !needsItems,
    },
    {
      label: 'Enviada',
      note: lastSentAt ? formatDate(lastSentAt) : 'Correo o WhatsApp',
      done: Boolean(lastSentAt),
      icon: Send,
      active: progress.next === 'send',
    },
    {
      label: 'Cobrada',
      note:
        progress.paid && paidAt
          ? formatDate(paidAt)
          : invoice.amountPaid > 0 && !progress.paid
            ? `${formatEUR(remaining)} pendientes`
            : 'Registro del pago',
      done: progress.paid,
      icon: CircleDollarSign,
      active: progress.next === 'payment',
    },
  ]
  const nextDetail =
    progress.next === 'issue'
      ? needsItems
        ? 'Añade los conceptos y sus importes para poder emitir.'
        : 'Revisa los conceptos y los datos fiscales. Al emitir se asignan el número y la fecha.'
      : progress.next === 'send'
        ? [number, issuedAt && formatDate(issuedAt)].filter(Boolean).join(' · ')
        : progress.next === 'payment'
          ? `${formatEUR(remaining)} pendientes de cobro`
          : null
  const nextLabel =
    progress.next === 'issue' && !policy.canIssue
      ? 'Borrador rectificativo'
      : needsItems
        ? 'Borrador por completar'
        : progress.label

  return (
    <section
      aria-label="Seguimiento de la factura"
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-card"
    >
      {challenge}
      <ol
        aria-label="Pasos de la factura"
        className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:gap-3 sm:p-4"
      >
        {steps.map(({ label, note, done, icon: Icon, active }) => (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-3',
              active ? 'border-primary/40 bg-primary/8' : 'border-transparent bg-muted/45',
            )}
          >
            <span
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full',
                done
                  ? 'bg-primary/12 text-primary'
                  : active
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground',
              )}
            >
              {done ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Icon className="size-4" aria-hidden />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-tight font-semibold">{label}</span>
              <span className="mt-1 block text-xs wrap-break-word text-muted-foreground">
                {note}
              </span>
              <span className="sr-only">
                {done ? 'Completado' : active ? 'Siguiente paso' : 'Pendiente'}
              </span>
            </span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-3 border-t border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-base font-semibold">{nextLabel}</p>
          {nextDetail ? <p className="mt-0.5 text-sm text-muted-foreground">{nextDetail}</p> : null}
          {feedback.state.status !== 'idle' ? <FormFeedback state={feedback.state} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <IconButton variant="outline" label="Descargar PDF" className="shrink-0" asChild>
            <a href={`/api/invoices/${invoice.id}/pdf`}>
              <Download className="h-4 w-4" />
            </a>
          </IconButton>
          {policy.canEdit ? (
            <Button
              variant={needsItems ? 'default' : 'outline'}
              size={needsItems ? 'lg' : 'sm'}
              className="shrink-0"
              asChild
            >
              <Link href={`/invoices/${invoice.id}/edit`}>
                <Pencil className="size-4" aria-hidden />
                Editar factura
              </Link>
            </Button>
          ) : null}
          {policy.canSendEmail ? (
            <SendInvoiceButton
              invoiceId={invoice.id}
              defaultEmail={clientEmail}
              defaultPhone={clientPhone}
              lastSentAt={lastSentAt}
              primary={progress.next === 'send'}
            />
          ) : null}
          <InvoiceMoreActions
            invoiceId={invoice.id}
            canCancel={policy.canCancel}
            canDelete={policy.canDelete}
            canRectify={policy.canRectify}
            canMarkUncollectible={policy.canMarkUncollectible}
            feedback={feedback}
            verifyStatusChange={verifyStatusChange}
          />
          {policy.canIssue && hasItems ? (
            <InvoiceIssuanceAction
              invoiceId={invoice.id}
              feedback={feedback}
              verifyStatusChange={verifyStatusChange}
              onIssued={() => router.refresh()}
            />
          ) : null}
          <InvoicePaymentActions
            invoiceId={invoice.id}
            total={invoice.total}
            amountPaid={invoice.amountPaid}
            canRecordPayment={policy.canRecordPayment && progress.issued}
            primary={progress.next === 'payment'}
            canRevertPayment={policy.canRevertPayment}
            feedback={feedback}
            verifyStatusChange={verifyStatusChange}
            onChanged={() => router.refresh()}
          />
          {policy.shouldSendToAeat ? (
            <SendAeatButton
              invoiceId={invoice.id}
              isRegularization={invoice.is_regularization_pending}
              label={
                invoice.is_regularization_pending
                  ? 'Enviar regularización a AEAT'
                  : aeatDeliveryLabel(invoice.verifactu_status)
              }
            />
          ) : null}
          {policy.shouldRegularizeAeat ? (
            <RegularizeAeatButton
              invoiceId={invoice.id}
              recipientFiscalReady={recipientFiscalReady}
            />
          ) : null}
        </div>
      </div>
    </section>
  )
}
