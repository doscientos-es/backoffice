'use client'
import { useMemo, useRef, useState } from 'react'

import { DateField } from '@/components/ui/date-field'
import { EntityCombobox } from '@/components/ui/entity-combobox'
import { FormRow } from '@/components/ui/form-row'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FORM_DEFAULTS,
  EXPENSE_PAYMENT_SOURCE_LABELS,
  EXPENSE_PAYMENT_SOURCES,
  EXPENSE_RECURRENCE_LABELS,
  EXPENSE_RECURRENCES,
  EXPENSE_STATUS_LABELS,
  EXPENSE_STATUSES,
} from '@/lib/finance'
import { expenseTaxTotals, type ExpenseTaxLine } from '@/lib/finance/expense-tax'
import { formatEUR } from '@/lib/utils'

export type VendorSuggestion = {
  vendor: string
  vendor_nif: string | null
  category: string
  payment_source: string
}

export type ExpenseFormDefaults = {
  vendor?: string
  description?: string | null
  category?: string
  status?: string
  recurrence?: string
  expense_date?: string
  due_date?: string | null
  paid_at?: string | null
  currency?: string
  subtotal?: number | string
  tax_rate?: number | string
  tax_breakdown?: ExpenseTaxLine[] | null
  vat_deductible_percent?: number | string
  vendor_nif?: string | null
  invoice_reference?: string | null
  project_id?: string | null
  notes?: string | null
  payment_source?: string | null
  paid_by_member_id?: string | null
}

interface Props {
  defaults?: ExpenseFormDefaults
  /** Avoids `id` collisions when create and edit forms coexist on the page. */
  idPrefix?: string
  autoFocusVendor?: boolean
  projects?: Array<{ id: string; name: string; clientName?: string | null }>
  teamMembers?: Array<{ id: string; name: string }>
  /** Previously used vendors to power the vendor/NIF autocomplete. */
  vendorSuggestions?: VendorSuggestion[]
  onProjectIdChange?: () => void
}

/**
 * Shared field block for the expense create and edit forms. Server actions
 * own validation/computation (totals from subtotal + tax_rate).
 */
export function ExpenseFormFields({
  defaults,
  idPrefix = 'expense',
  autoFocusVendor = false,
  projects = [],
  teamMembers = [],
  vendorSuggestions = [],
  onProjectIdChange,
}: Props) {
  const d = defaults ?? {}
  const [paymentSource, setPaymentSource] = useState(
    d.payment_source ?? EXPENSE_FORM_DEFAULTS.payment_source,
  )
  const [vendor, setVendor] = useState(d.vendor ?? '')
  const [vendorNif, setVendorNif] = useState(d.vendor_nif ?? '')
  const [category, setCategory] = useState(d.category ?? EXPENSE_FORM_DEFAULTS.category)
  const [projectId, setProjectId] = useState(d.project_id ?? '')
  const [autofilled, setAutofilled] = useState(false)
  const [items, setItems] = useState<Array<ExpenseTaxLine & { id: number }>>(() =>
    (
      d.tax_breakdown ?? [
        {
          base: Number(d.subtotal ?? EXPENSE_FORM_DEFAULTS.subtotal),
          rate: Number(d.tax_rate ?? EXPENSE_FORM_DEFAULTS.tax_rate),
        },
      ]
    ).map((line, id) => ({ ...line, id })),
  )
  const nextTaxId = useRef(items.length)
  const [deductible, setDeductible] = useState(() => Number(d.vat_deductible_percent ?? 100))
  const lines = items.map(({ id: _id, ...line }) => line)
  const totals = expenseTaxTotals(lines, deductible)
  const changeLine = (id: number, patch: Partial<ExpenseTaxLine>) => {
    setItems((old) =>
      old.map((line) => {
        if (line.id !== id) return line
        const next = { ...line, ...patch }
        if (next.base !== line.base || next.rate !== line.rate) delete next.tax_amount
        return next
      }),
    )
    onProjectIdChange?.()
  }

  // Lookup of known vendors (case-insensitive) and the list of distinct NIFs
  // for the native <datalist> autocomplete.
  const vendorByName = useMemo(() => {
    const map = new Map<string, VendorSuggestion>()
    for (const s of vendorSuggestions) map.set(s.vendor.trim().toLowerCase(), s)
    return map
  }, [vendorSuggestions])

  const nifOptions = useMemo(
    () =>
      Array.from(
        new Set(
          vendorSuggestions.map((s) => s.vendor_nif?.trim()).filter((n): n is string => Boolean(n)),
        ),
      ),
    [vendorSuggestions],
  )

  /**
   * When the typed/picked vendor matches a previous one, pre-fill its fiscal
   * data without clobbering values the user already entered. Reveals the
   * optional details so the user can see what got filled.
   */
  function handleVendorChange(value: string) {
    setVendor(value)
    const match = vendorByName.get(value.trim().toLowerCase())
    if (!match) {
      setAutofilled(false)
      return
    }
    let didFill = false
    if (match.vendor_nif && !vendorNif.trim()) {
      setVendorNif(match.vendor_nif)
      didFill = true
    }
    if (didFill) {
      setCategory(match.category)
      setShowDetails(true)
    }
    setAutofilled(didFill)
  }
  const [showDetails, setShowDetails] = useState(
    !!(
      d.vendor_nif ||
      d.invoice_reference ||
      d.project_id ||
      d.description ||
      d.notes ||
      d.due_date ||
      d.paid_at ||
      d.recurrence !== 'none'
    ),
  )

  const hasOptionalValues = !!(
    d.vendor_nif ||
    d.invoice_reference ||
    d.project_id ||
    d.description ||
    d.notes
  )

  return (
    <>
      {/* ── Legend ── */}
      <p className="text-xs text-muted-foreground">
        Los campos marcados con <span className="text-destructive">*</span> son obligatorios. El
        resto tienen valores por defecto y puedes dejarlos como están.
      </p>

      {/* ── Required fields ── */}
      <div className="grid gap-5 sm:grid-cols-2">
        <FormRow
          label="Proveedor"
          htmlFor={`${idPrefix}-vendor`}
          required
          description={
            autofilled ? 'NIF y categoría rellenados desde un gasto anterior' : undefined
          }
        >
          <Input
            id={`${idPrefix}-vendor`}
            name="vendor"
            required
            maxLength={160}
            autoFocus={autoFocusVendor}
            placeholder="Meta, Notion, Google…"
            list={vendorSuggestions.length ? `${idPrefix}-vendor-options` : undefined}
            value={vendor}
            onChange={(e) => handleVendorChange(e.target.value)}
          />
          {vendorSuggestions.length > 0 && (
            <datalist id={`${idPrefix}-vendor-options`}>
              {vendorSuggestions.map((s) => (
                <option key={s.vendor} value={s.vendor} />
              ))}
            </datalist>
          )}
        </FormRow>
        <FormRow label="Fecha del gasto" htmlFor={`${idPrefix}-expense_date`} required>
          <DateField
            id={`${idPrefix}-expense_date`}
            name="expense_date"
            required
            defaultValue={d.expense_date ?? new Date().toISOString().slice(0, 10)}
          />
        </FormRow>
        <FormRow label="Pagado desde" htmlFor={`${idPrefix}-payment_source`} required>
          <Select
            id={`${idPrefix}-payment_source`}
            name="payment_source"
            value={paymentSource}
            onChange={(e) => setPaymentSource(e.target.value)}
            required
          >
            {EXPENSE_PAYMENT_SOURCES.map((s) => (
              <option key={s} value={s}>
                {EXPENSE_PAYMENT_SOURCE_LABELS[s]}
              </option>
            ))}
          </Select>
        </FormRow>
        {paymentSource === 'member' && (
          <FormRow
            label="Socio que pagó"
            htmlFor={`${idPrefix}-paid_by_member_id`}
            required
            className="sm:col-span-2"
          >
            <Select
              id={`${idPrefix}-paid_by_member_id`}
              name="paid_by_member_id"
              defaultValue={d.paid_by_member_id ?? ''}
              required
            >
              <option value="">— Selecciona —</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </FormRow>
        )}
        {paymentSource === 'company' && (
          /* hidden sentinel so the field is always submitted */
          <input type="hidden" name="paid_by_member_id" value="" />
        )}
      </div>

      {/* ── Defaults (optional, with sensible values) ── */}
      <div className="mt-2 grid gap-5 sm:grid-cols-2">
        <FormRow
          label="Categoría"
          htmlFor={`${idPrefix}-category`}
          description="Por defecto: Servicio"
        >
          <Select
            id={`${idPrefix}-category`}
            name="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow label="Estado" htmlFor={`${idPrefix}-status`} description="Por defecto: Pagado">
          <Select
            id={`${idPrefix}-status`}
            name="status"
            defaultValue={d.status ?? EXPENSE_FORM_DEFAULTS.status}
          >
            {EXPENSE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {EXPENSE_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </FormRow>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Partidas</h3>
          <button
            type="button"
            className="text-sm font-medium text-primary"
            disabled={items.length >= 20}
            onClick={() => {
              const id = nextTaxId.current++
              setItems((old) => [...old, { base: 0, rate: 21, id }])
              onProjectIdChange?.()
            }}
          >
            + Añadir partida
          </button>
        </div>
        <input type="hidden" name="subtotal" value={totals.subtotal} />
        <input type="hidden" name="tax_rate" value={lines.length === 1 ? lines[0]!.rate : 0} />
        <input type="hidden" name="tax_breakdown" value={JSON.stringify(lines)} />
        {items.map((line, index) => {
          const calculatedVat = expenseTaxTotals([{ base: line.base, rate: line.rate }]).taxAmount
          const tolerance = line.base > 0 && line.rate > 0 ? 1 : 0
          const calculatedCents = Math.round(calculatedVat * 100)
          return (
            <div key={line.id} className="space-y-3 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Concepto de partida ${index + 1}`}
                  placeholder="Concepto (opcional)"
                  maxLength={400}
                  defaultValue={line.description ?? ''}
                  onChange={(e) =>
                    changeLine(line.id, { description: e.target.value || undefined })
                  }
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    className="text-sm text-destructive"
                    aria-label={`Quitar partida ${index + 1}`}
                    onClick={() => {
                      setItems((old) => old.filter((item) => item.id !== line.id))
                      onProjectIdChange?.()
                    }}
                  >
                    Quitar
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
                <FormRow label="Base imponible" htmlFor={`${idPrefix}-base-${line.id}`}>
                  <Input
                    id={`${idPrefix}-base-${line.id}`}
                    type="number"
                    step="0.01"
                    min="0"
                    max="9999999999.99"
                    inputMode="decimal"
                    required
                    defaultValue={line.base}
                    onChange={(e) => changeLine(line.id, { base: Number(e.target.value) || 0 })}
                  />
                </FormRow>
                <FormRow label="IVA %" htmlFor={`${idPrefix}-rate-${line.id}`}>
                  <Input
                    id={`${idPrefix}-rate-${line.id}`}
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    inputMode="decimal"
                    required
                    defaultValue={line.rate}
                    onChange={(e) => changeLine(line.id, { rate: Number(e.target.value) || 0 })}
                  />
                </FormRow>
                <FormRow label="IVA factura (opcional)" htmlFor={`${idPrefix}-vat-${line.id}`}>
                  <Input
                    id={`${idPrefix}-vat-${line.id}`}
                    type="number"
                    step="0.01"
                    min={Math.max(0, calculatedCents - tolerance) / 100}
                    max={(calculatedCents + tolerance) / 100}
                    inputMode="decimal"
                    placeholder={calculatedVat.toFixed(2)}
                    value={line.tax_amount ?? ''}
                    onChange={(e) =>
                      changeLine(line.id, {
                        tax_amount: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                  />
                </FormRow>
                <div className="col-span-1 text-right">
                  <p className="text-xs text-muted-foreground">Total partida</p>
                  <p className="text-sm font-medium tabular-nums">
                    {formatEUR(expenseTaxTotals([line]).total)}
                  </p>
                </div>
              </div>
            </div>
          )
        })}
        <FormRow
          label="IVA deducible (%)"
          htmlFor={`${idPrefix}-deductible`}
          description="0 % si no es deducible; el gasto y su pago se registran igualmente."
        >
          <Input
            id={`${idPrefix}-deductible`}
            name="vat_deductible_percent"
            type="number"
            min="0"
            max="100"
            step="0.01"
            required
            value={deductible}
            onChange={(e) => setDeductible(Number(e.target.value) || 0)}
          />
        </FormRow>
      </section>
      <div
        role="status"
        aria-label="Resumen de importes"
        aria-live="polite"
        className="rounded-md border border-border bg-muted/30 px-3 py-2.5"
      >
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span>{formatEUR(totals.subtotal)}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">IVA soportado</span>
          <span>{formatEUR(totals.taxAmount)}</span>
        </div>
        {deductible !== 100 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">IVA deducible</span>
            <span>{formatEUR(totals.deductibleTax)}</span>
          </div>
        )}
        <div className="mt-2 flex items-center justify-between border-t border-border pt-2 font-semibold">
          <span>Total</span>
          <span>{formatEUR(totals.total)}</span>
        </div>
      </div>

      {/* ── Optional details ── */}
      <div className="mt-4 border-t pt-3">
        <button
          type="button"
          className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setShowDetails((v) => !v)}
        >
          <span>{showDetails ? '▾' : '▸'}</span>
          Más detalles (opcional)
          {hasOptionalValues && !showDetails && (
            <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs">con datos</span>
          )}
        </button>
        {/*
          Always mounted, only hidden via CSS when collapsed. Conditionally
          rendering (mount/unmount) would drop these names from FormData, and on
          edit the server action would overwrite the existing columns with null,
          silently wiping data the user never touched.
        */}
        <div className={`mt-4 grid gap-5 sm:grid-cols-2 ${showDetails ? '' : 'hidden'}`}>
          <FormRow label="Vencimiento" htmlFor={`${idPrefix}-due_date`}>
            <DateField
              id={`${idPrefix}-due_date`}
              name="due_date"
              defaultValue={d.due_date ?? ''}
            />
          </FormRow>
          <FormRow label="Fecha de pago" htmlFor={`${idPrefix}-paid_at`}>
            <DateField id={`${idPrefix}-paid_at`} name="paid_at" defaultValue={d.paid_at ?? ''} />
          </FormRow>
          <FormRow label="Recurrencia" htmlFor={`${idPrefix}-recurrence`}>
            <Select
              id={`${idPrefix}-recurrence`}
              name="recurrence"
              defaultValue={d.recurrence ?? EXPENSE_FORM_DEFAULTS.recurrence}
            >
              {EXPENSE_RECURRENCES.map((r) => (
                <option key={r} value={r}>
                  {EXPENSE_RECURRENCE_LABELS[r]}
                </option>
              ))}
            </Select>
          </FormRow>
          <FormRow label="NIF proveedor" htmlFor={`${idPrefix}-vendor_nif`}>
            <Input
              id={`${idPrefix}-vendor_nif`}
              name="vendor_nif"
              maxLength={20}
              placeholder="ESBxxxxxxxx"
              list={nifOptions.length ? `${idPrefix}-nif-options` : undefined}
              value={vendorNif}
              onChange={(e) => setVendorNif(e.target.value)}
            />
            {nifOptions.length > 0 && (
              <datalist id={`${idPrefix}-nif-options`}>
                {nifOptions.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            )}
          </FormRow>
          <FormRow label="Nº factura proveedor" htmlFor={`${idPrefix}-invoice_reference`}>
            <Input
              id={`${idPrefix}-invoice_reference`}
              name="invoice_reference"
              maxLength={80}
              defaultValue={d.invoice_reference ?? ''}
            />
          </FormRow>
          <FormRow label="Proyecto" htmlFor={`${idPrefix}-project_id`}>
            <EntityCombobox
              id={`${idPrefix}-project_id`}
              name="project_id"
              items={projects.map((p) => ({
                id: p.id,
                label: p.name,
                sublabel: p.clientName,
              }))}
              value={projectId}
              onChange={(id) => {
                setProjectId(id)
                onProjectIdChange?.()
              }}
              placeholder="Buscar proyecto…"
            />
          </FormRow>
          <FormRow label="Moneda" htmlFor={`${idPrefix}-currency`} className="sm:col-span-1">
            <Input
              id={`${idPrefix}-currency`}
              name="currency"
              maxLength={3}
              defaultValue={d.currency ?? EXPENSE_FORM_DEFAULTS.currency}
            />
          </FormRow>
          <div className="sm:col-span-2">
            <FormRow label="Descripción" htmlFor={`${idPrefix}-description`}>
              <Input
                id={`${idPrefix}-description`}
                name="description"
                maxLength={400}
                placeholder="Hosting mensual, dominio anual…"
                defaultValue={d.description ?? ''}
              />
            </FormRow>
          </div>
          <div className="sm:col-span-2">
            <FormRow label="Notas" htmlFor={`${idPrefix}-notes`}>
              <Textarea
                id={`${idPrefix}-notes`}
                name="notes"
                rows={3}
                maxLength={4000}
                defaultValue={d.notes ?? ''}
              />
            </FormRow>
          </div>
        </div>
      </div>
    </>
  )
}
