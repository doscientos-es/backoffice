import { NextResponse } from 'next/server'

import { requireRole } from '@/lib/auth'
import { csvWithBom } from '@/lib/exports/quarterly-invoices'
import { createServerClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 200
const HEADERS = [
  'Referencia interna',
  'Estado',
  'Creación',
  'Fecha operación',
  'Vencimiento',
  'Cliente',
  'NIF',
  'Dirección',
  'Concepto',
  'Cantidad',
  'Precio unitario',
  'IVA (%)',
  'Base documento',
  'IVA documento',
  'Total documento',
  'Cobrado documento',
  'Moneda',
]

// Never permit spreadsheet formulas from customer-supplied descriptions or names.
const safeText = (value: string | null | undefined) =>
  value && /^[\s]*[=+\-@]/.test(value) ? `'${value}` : (value ?? '')

export async function GET(): Promise<NextResponse> {
  try {
    await requireRole(['owner', 'admin'])
  } catch {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }

  const supabase = await createServerClient()
  const rows: Record<string, string | number | null>[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('invoices')
      .select(
        'id, created_at, operation_date, due_date, client_name, client_nif, client_address_street, client_address_zip, client_address_city, client_address_province, client_address_country, subtotal, tax_amount, total, currency, clients(name,nif,billing_address_street,billing_address_zip,billing_address_city,billing_address_province,billing_address_country), invoice_items(position,description,quantity,unit_price,vat_rate), invoice_payments(amount,status)',
      )
      .eq('status', 'draft')
      .is('deleted_at', null)
      .order('id')
      .range(offset, offset + PAGE_SIZE - 1)
    if (error || !data)
      return NextResponse.json({ error: 'No se pudieron cargar los borradores' }, { status: 500 })
    for (const invoice of data) {
      const client = Array.isArray(invoice.clients) ? invoice.clients[0] : invoice.clients
      const address = [
        invoice.client_address_street ?? client?.billing_address_street,
        invoice.client_address_zip ?? client?.billing_address_zip,
        invoice.client_address_city ?? client?.billing_address_city,
        invoice.client_address_province ?? client?.billing_address_province,
        invoice.client_address_country ?? client?.billing_address_country,
      ]
        .filter(Boolean)
        .join(', ')
      const paid = invoice.invoice_payments
        .filter((payment) => payment.status === 'confirmed')
        .reduce((sum, payment) => sum + Number(payment.amount), 0)
      const items = [...invoice.invoice_items].sort((a, b) => a.position - b.position)
      for (const [index, item] of (items.length ? items : [null]).entries()) {
        rows.push({
          'Referencia interna': invoice.id,
          Estado: 'BORRADOR — NO FISCAL',
          Creación: invoice.created_at?.slice(0, 10) ?? '',
          'Fecha operación': invoice.operation_date,
          Vencimiento: invoice.due_date,
          Cliente: safeText(invoice.client_name ?? client?.name),
          NIF: safeText(invoice.client_nif ?? client?.nif),
          Dirección: safeText(address),
          Concepto: safeText(item?.description),
          Cantidad: item?.quantity ?? null,
          'Precio unitario': item?.unit_price ?? null,
          'IVA (%)': item?.vat_rate ?? null,
          'Base documento': index === 0 ? invoice.subtotal : null,
          'IVA documento': index === 0 ? invoice.tax_amount : null,
          'Total documento': index === 0 ? invoice.total : null,
          'Cobrado documento': index === 0 ? Math.round(paid * 100) / 100 : null,
          Moneda: invoice.currency,
        })
      }
    }
    if (data.length < PAGE_SIZE) break
  }
  return new NextResponse(Buffer.from(csvWithBom(rows, HEADERS)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="borradores-para-gestoria-no-fiscal.csv"',
      'Cache-Control': 'private, no-store',
    },
  })
}
