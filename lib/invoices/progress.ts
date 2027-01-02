export function invoiceProgress(status: string | null, sent: boolean) {
  const draft = status === 'draft'
  const issued = status === 'issued' || status === 'overdue' || status === 'paid'
  const paid = status === 'paid'

  if (draft) return { issued, paid, next: 'issue', label: 'Por emitir' } as const
  if (!issued) return { issued, paid, next: null, label: 'Cerrada' } as const
  if (!sent) return { issued, paid, next: 'send', label: 'Por enviar' } as const
  if (!paid) return { issued, paid, next: 'payment', label: 'Por cobrar' } as const
  return { issued, paid, next: null, label: 'Completada' } as const
}
