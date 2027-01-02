import { Building2, ChevronDown, Download, FileText, Plus, SlidersHorizontal } from 'lucide-react'
import { type ReactNode, useId } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty-state'
import { IbanInput } from '@/components/ui/iban-input'
import { Input } from '@/components/ui/input'
import { madridDate } from '@/lib/finance/health'
import type { getPayroll, getPayrollExpenseChoices } from '@/lib/payroll/queries'
import { formatEUR } from '@/lib/utils'

import {
  accountPayroll,
  publishPayroll,
  saveOwnPayrollIban,
  savePayrollIban,
  savePayrollTerms,
} from '../payroll-actions'

const money = (value: number | null | undefined) =>
  value == null ? 'Sin confirmar' : formatEUR(Number(value))
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}T00:00:00Z`),
  )
const messages: Record<string, string> = {
  saved: 'Datos guardados.',
  published: 'Nómina publicada. La persona ya tiene una notificación.',
  accounted: 'Gasto de nómina registrado.',
  invalid: 'Revisa los importes, el periodo, el IBAN o el PDF (máximo 3 MB).',
  error: 'No se pudo completar la operación. Revisa si el gasto ya existe o vuelve a intentarlo.',
  duplicate: 'Ya hay una nómina publicada para este mes. No se ha duplicado.',
}
type ExpenseChoices = Awaited<ReturnType<typeof getPayrollExpenseChoices>>

function ExpenseSelect({ expenses }: { expenses: ExpenseChoices }) {
  return (
    <label className="grid gap-1 text-sm">
      Gasto de salario existente (opcional)
      <select
        name="expenseId"
        className="border-input h-10 rounded-md border bg-background px-2 text-sm"
      >
        <option value="">Crear gasto nuevo si se indica coste empresarial</option>
        {expenses.map((expense) => (
          <option key={expense.id} value={expense.id}>
            {expense.expense_date} · {expense.vendor} · {formatEUR(Number(expense.subtotal))}
          </option>
        ))}
      </select>
    </label>
  )
}
function MoneyInput({
  name,
  label,
  value,
  required,
}: {
  name: string
  label: string
  value?: number | null
  required?: boolean
}) {
  const id = useId()
  return (
    <label htmlFor={id} className="grid gap-1 text-sm">
      {label}
      <Input
        id={id}
        type="number"
        name={name}
        defaultValue={value ?? undefined}
        required={required}
        min="0"
        max="9999999999.99"
        step="0.01"
        inputMode="decimal"
      />
    </label>
  )
}

function PayrollDisclosure({
  action,
  children,
  open,
}: {
  action: ReactNode
  children: ReactNode
  open?: boolean
}) {
  return (
    <details open={open} className="group/disclosure rounded-lg border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">{action}</span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground group-open/disclosure:rotate-180"
        />
      </summary>
      <div className="border-t p-3 sm:p-4">{children}</div>
    </details>
  )
}

export function PayrollDetail({
  payroll,
  member,
  admin,
  expenses = [],
  result,
}: {
  payroll: Awaited<ReturnType<typeof getPayroll>>
  member: string
  admin: boolean
  expenses?: ExpenseChoices
  result?: string
}) {
  const today = madridDate(new Date())
  const month = today.slice(0, 7)
  const current = payroll.terms.find((term) => term.effective_month <= today)
  const metrics = current
    ? [
        { label: 'Bruto mensual', value: current.gross_monthly },
        { label: 'Neto mensual previsto', value: current.net_monthly },
        { label: 'Coste mensual previsto', value: current.employer_cost_monthly },
      ]
    : []
  return (
    <div className="@container/payroll grid min-w-0 gap-5">
      {result && messages[result] && (
        <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
          {messages[result]}
        </p>
      )}

      <Card className="bg-primary/5">
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Previsión mensual
          </CardTitle>
          {current && (
            <CardDescription>
              Vigente desde {monthLabel(current.effective_month)} · 12 mensualidades
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {current ? (
            <dl className="grid divide-y divide-border rounded-lg border bg-card @min-[32rem]/payroll:grid-cols-3 @min-[32rem]/payroll:divide-x @min-[32rem]/payroll:divide-y-0">
              {metrics.map(({ label, value }) => (
                <div key={label} className="min-w-0 space-y-1 px-4 py-3.5">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-xl font-semibold tracking-tight tabular-nums">
                    {money(value)}
                  </dd>
                  {value != null && (
                    <dd className="text-xs text-muted-foreground tabular-nums">
                      {money(Number(value) * 12)} al año
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No hay una retribución vigente.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid min-w-0 items-start gap-5 @min-[52rem]/payroll:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Historial de nóminas
            </CardTitle>
            <CardDescription>Importes y documentos de cada nómina publicada.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {admin && (
              <PayrollDisclosure
                action={
                  <>
                    <Plus aria-hidden className="size-4 text-primary" />
                    Publicar nómina
                  </>
                }
                open={result === 'duplicate'}
              >
                <form action={publishPayroll.bind(null, member)} className="grid gap-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label htmlFor="payroll-document-month" className="grid gap-1 text-sm">
                      Mes de nómina
                      <Input
                        id="payroll-document-month"
                        name="month"
                        type="month"
                        required
                        defaultValue={month}
                      />
                    </label>
                    <MoneyInput name="gross" label="Bruto real (€)" required />
                    <MoneyInput name="net" label="Neto real (€)" required />
                    <MoneyInput name="cost" label="Coste real para la empresa (€)" />
                  </div>
                  <label htmlFor="payroll-document-file" className="grid gap-1 text-sm">
                    PDF de nómina (máx. 3 MB)
                    <Input
                      id="payroll-document-file"
                      type="file"
                      name="pdf"
                      accept="application/pdf,.pdf"
                      required
                    />
                  </label>
                  <ExpenseSelect expenses={expenses} />
                  <p className="text-sm text-muted-foreground">
                    Vincula el gasto de nómina si ya existe. Si indicas el coste y no vinculas un
                    gasto, se creará uno pendiente. Puedes publicar el PDF y contabilizarlo más
                    tarde.
                  </p>
                  <Button type="submit" className="w-fit">
                    Publicar y notificar
                  </Button>
                </form>
              </PayrollDisclosure>
            )}
            {payroll.documents.length === 0 ? (
              <Empty className="min-h-40 border bg-muted/20">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileText aria-hidden />
                  </EmptyMedia>
                  <EmptyTitle>Todavía no hay nóminas publicadas</EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : (
              <ul className="divide-y rounded-lg border">
                {payroll.documents.map((doc) => (
                  <li key={doc.id} className="grid gap-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="grid gap-1">
                        <h3 className="font-semibold first-letter:uppercase">
                          {monthLabel(doc.period)}
                        </h3>
                        <p className="text-sm text-muted-foreground tabular-nums">
                          {money(doc.gross)} bruto · {money(doc.net)} neto
                        </p>
                        {admin && (
                          <Badge variant={doc.expense_id ? 'secondary' : 'outline'}>
                            {doc.expense_id ? 'Gasto vinculado' : 'Pendiente de contabilizar'}
                          </Badge>
                        )}
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <a
                          href={`/api/payroll/${doc.id}/pdf`}
                          aria-label={`Descargar PDF de ${monthLabel(doc.period)}`}
                        >
                          <Download aria-hidden />
                          Descargar PDF
                        </a>
                      </Button>
                    </div>
                    {admin && !doc.expense_id && (
                      <PayrollDisclosure action="Contabilizar nómina">
                        <form
                          action={accountPayroll.bind(null, member, doc.id)}
                          className="grid gap-3"
                        >
                          <MoneyInput name="cost" label="Coste real para la empresa (€)" required />
                          <ExpenseSelect expenses={expenses} />
                          <Button type="submit" className="w-fit">
                            Guardar gasto
                          </Button>
                        </form>
                      </PayrollDisclosure>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Configuración de nómina
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {admin ? (
              <PayrollDisclosure
                action={
                  <>
                    <SlidersHorizontal aria-hidden className="size-4 text-muted-foreground" />
                    Cambiar previsión
                  </>
                }
              >
                <form action={savePayrollTerms.bind(null, member)} className="grid gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label htmlFor="payroll-effective-month" className="grid gap-1 text-sm">
                      Mes efectivo
                      <Input
                        id="payroll-effective-month"
                        name="month"
                        type="month"
                        required
                        defaultValue={month}
                      />
                    </label>
                    <MoneyInput
                      name="gross"
                      label="Bruto mensual (€)"
                      value={current?.gross_monthly}
                      required
                    />
                    <MoneyInput name="net" label="Neto previsto (€)" value={current?.net_monthly} />
                    <MoneyInput
                      name="cost"
                      label="Coste previsto (€)"
                      value={current?.employer_cost_monthly}
                    />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Cada mes efectivo tiene su propia previsión. Usa 0 € de bruto para finalizarla a
                    partir del mes elegido.
                  </p>
                  <Button type="submit" className="w-fit">
                    Guardar previsión
                  </Button>
                </form>
              </PayrollDisclosure>
            ) : null}
            {payroll.terms.length > 0 && (
              <PayrollDisclosure action="Historial de previsiones">
                <div className="grid divide-y">
                  {payroll.terms.map((term) => (
                    <div
                      key={term.effective_month}
                      className="grid gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <p className="font-medium first-letter:uppercase">
                        {monthLabel(term.effective_month)}
                      </p>
                      <dl className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                        <div>
                          <dt className="text-muted-foreground">Bruto</dt>
                          <dd>{money(term.gross_monthly)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Neto</dt>
                          <dd>{money(term.net_monthly)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Coste</dt>
                          <dd>{money(term.employer_cost_monthly)}</dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>
              </PayrollDisclosure>
            )}
            <PayrollDisclosure
              action={
                <>
                  <Building2 aria-hidden className="size-4 text-muted-foreground" />
                  Cuenta de abono
                </>
              }
            >
              <form
                action={admin ? savePayrollIban.bind(null, member) : saveOwnPayrollIban}
                className="grid gap-3"
              >
                <label htmlFor="payroll-iban" className="grid gap-1 text-sm">
                  IBAN
                  <IbanInput id="payroll-iban" name="iban" defaultValue={payroll.iban ?? ''} />
                </label>
                <p className="text-sm text-muted-foreground">
                  El IBAN queda disponible para la persona titular y los administradores
                  autorizados.
                </p>
                <Button className="w-fit" type="submit">
                  Guardar IBAN
                </Button>
              </form>
            </PayrollDisclosure>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
