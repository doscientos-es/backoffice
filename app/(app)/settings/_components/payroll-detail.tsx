import Link from 'next/link'
import { useId } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { IbanInput } from '@/components/ui/iban-input'
import { Input } from '@/components/ui/input'
import { madridDate } from '@/lib/finance/health'
import type { getPayroll, getPayrollExpenseChoices } from '@/lib/payroll/queries'
import { formatEUR } from '@/lib/utils'

import {
  accountPayroll,
  publishPayroll,
  savePayrollIban,
  savePayrollTerms,
} from '../team/[id]/payroll/actions'

const money = (value: number | null | undefined) =>
  value == null ? 'Sin confirmar' : formatEUR(Number(value))
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(month + 'T00:00:00Z'),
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

export function PayrollDetail({
  payroll,
  member,
  admin,
  expenses = [],
  result,
  showAdministration,
}: {
  payroll: Awaited<ReturnType<typeof getPayroll>>
  member: string
  admin: boolean
  expenses?: ExpenseChoices
  result?: string
  showAdministration?: boolean
}) {
  const today = madridDate(new Date())
  const current = payroll.terms.find((term) => term.effective_month <= today)
  return (
    <div className="grid gap-4">
      {result && messages[result] && (
        <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
          {messages[result]}
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Retribución mensual</CardTitle>
          <CardDescription>
            {current
              ? `Vigente desde ${monthLabel(current.effective_month)} · 12 mensualidades`
              : 'Sin sueldo configurado actualmente'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {current && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">Bruto mensual</p>
                <p className="text-xl font-semibold">{money(current.gross_monthly)}</p>
                <p className="text-xs text-muted-foreground">
                  {money(Number(current.gross_monthly) * 12)} bruto/año
                </p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">Neto mensual previsto</p>
                <p className="text-xl font-semibold">{money(current.net_monthly)}</p>
                <p className="text-xs text-muted-foreground">
                  {current.net_monthly == null
                    ? 'Pendiente de confirmar'
                    : `${money(Number(current.net_monthly) * 12)} neto/año`}
                </p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">Coste empresarial mensual</p>
                <p className="text-xl font-semibold">{money(current.employer_cost_monthly)}</p>
                <p className="text-xs text-muted-foreground">
                  {current.employer_cost_monthly == null
                    ? 'El bruto es el mínimo previsto'
                    : `${money(Number(current.employer_cost_monthly) * 12)} al año`}
                </p>
              </div>
            </div>
          )}
          {admin ? (
            <form
              action={savePayrollTerms.bind(null, member)}
              className="grid gap-3 rounded-lg border p-4"
            >
              <h3 className="font-medium">Configurar sueldo o cambio futuro</h3>
              <p className="text-xs text-muted-foreground">
                Indica el mes efectivo. Guardar otro mes conserva el historial; 0 € de bruto
                finaliza la previsión desde ese mes.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label htmlFor="payroll-effective-month" className="grid gap-1 text-sm">
                  Mes efectivo
                  <Input
                    id="payroll-effective-month"
                    name="month"
                    type="month"
                    required
                    defaultValue={today.slice(0, 7)}
                  />
                </label>
                <MoneyInput
                  name="gross"
                  label="Bruto mensual (€)"
                  value={current?.gross_monthly}
                  required
                />
                <MoneyInput name="net" label="Neto mensual (€)" value={current?.net_monthly} />
                <MoneyInput
                  name="cost"
                  label="Coste total empresa (€)"
                  value={current?.employer_cost_monthly}
                />
              </div>
              <Button type="submit" className="w-fit">
                Guardar sueldo
              </Button>
            </form>
          ) : showAdministration ? (
            <Button asChild variant="outline" className="w-fit">
              <Link href={`/settings/team/${member}/payroll` as never}>
                Administrar mis datos de nómina
              </Link>
            </Button>
          ) : null}
          {payroll.terms.length > 0 && (
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                Historial de retribución
              </summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="py-2">Desde</th>
                      <th>Bruto</th>
                      <th>Neto</th>
                      <th>Coste empresa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payroll.terms.map((term) => (
                      <tr key={term.effective_month} className="border-t">
                        <td className="py-2">{monthLabel(term.effective_month)}</td>
                        <td>{money(term.gross_monthly)}</td>
                        <td>{money(term.net_monthly)}</td>
                        <td>{money(term.employer_cost_monthly)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cuenta de abono</CardTitle>
          <CardDescription>
            Solo la persona titular y los administradores autorizados pueden consultarla.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {admin ? (
            <form action={savePayrollIban.bind(null, member)} className="grid max-w-lg gap-3">
              <label htmlFor="payroll-iban" className="text-sm font-medium">
                IBAN
              </label>
              <IbanInput id="payroll-iban" name="iban" defaultValue={payroll.iban ?? ''} />
              <Button className="w-fit" type="submit">
                Guardar IBAN
              </Button>
            </form>
          ) : (
            <p className="font-mono text-sm break-all">
              {payroll.iban ?? 'No se ha configurado ninguna cuenta de abono.'}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            No se ejecutan transferencias desde el backoffice.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Nóminas</CardTitle>
          <CardDescription>Documentos personales descargables, ordenados por mes.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {admin && (
            <form
              action={publishPayroll.bind(null, member)}
              className="grid gap-3 rounded-lg border p-4"
            >
              <h3 className="font-medium">Publicar nómina</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label htmlFor="payroll-document-month" className="grid gap-1 text-sm">
                  Mes de nómina
                  <Input
                    id="payroll-document-month"
                    name="month"
                    type="month"
                    required
                    defaultValue={today.slice(0, 7)}
                  />
                </label>
                <MoneyInput
                  name="gross"
                  label="Bruto real (€)"
                  value={current?.gross_monthly}
                  required
                />
                <MoneyInput
                  name="net"
                  label="Neto real (€)"
                  value={current?.net_monthly}
                  required
                />
                <MoneyInput name="cost" label="Coste empresa real (€)" />
              </div>
              <ExpenseSelect expenses={expenses} />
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
              <p className="text-xs text-muted-foreground">
                La persona recibirá un aviso privado. Si indicas el coste empresarial real, se
                registrará un gasto pendiente sin IVA. Si ya existe, vincúlalo en lugar de crear
                otro. Sin coste confirmado, el PDF quedará publicado pero pendiente de contabilizar.
              </p>
              <Button type="submit" className="w-fit">
                Publicar y notificar
              </Button>
            </form>
          )}
          {payroll.documents.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              Todavía no hay nóminas publicadas.
            </p>
          ) : (
            payroll.documents.map((doc) => (
              <div key={doc.id} className="grid gap-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium capitalize">{monthLabel(doc.period)}</p>
                    <p className="text-sm text-muted-foreground">
                      {money(doc.gross)} bruto · {money(doc.net)} neto
                    </p>
                    {admin && (
                      <Badge variant={doc.expense_id ? 'default' : 'outline'}>
                        {doc.expense_id ? 'Contabilizada' : 'Pendiente de contabilizar'}
                      </Badge>
                    )}
                  </div>
                  <Button asChild variant="outline">
                    <a href={`/api/payroll/${doc.id}/pdf`}>Descargar PDF</a>
                  </Button>
                </div>
                {admin && !doc.expense_id && (
                  <form
                    action={accountPayroll.bind(null, member, doc.id)}
                    className="grid gap-3 border-t pt-3 sm:grid-cols-2"
                  >
                    <MoneyInput name="cost" label="Coste empresa real (€)" required />
                    <ExpenseSelect expenses={expenses} />
                    <Button type="submit" className="w-fit">
                      Contabilizar nómina
                    </Button>
                  </form>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
