import { ChevronDown } from 'lucide-react'

import { getQuarterlyVatForecast } from '@/lib/finance/quarterly-vat-query'
import { formatEUR } from '@/lib/utils'

export async function QuarterlyVatForecast() {
  const forecast = await getQuarterlyVatForecast()
  const date = forecast.today.split('-').reverse().join('/')
  const breakdown = [
    { label: 'IVA facturado', value: forecast.charged },
    { label: 'IVA en gastos', value: forecast.paid },
    { label: 'Saldo acumulado', value: forecast.balance },
  ]

  return (
    <section
      aria-labelledby="quarterly-vat-title"
      className="min-w-0 rounded-lg border border-border bg-card"
    >
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="quarterly-vat-title" className="font-semibold">
            Previsión de IVA
          </h2>
          <p className="text-xs text-muted-foreground">
            {forecast.period.label} · Datos hasta el {date}
          </p>
        </div>
        <div className="rounded-md border border-primary/15 bg-primary/5 p-3">
          <p className="text-sm font-medium">Reserva estimada</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
            {formatEUR(forecast.reserve)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Importe orientativo sujeto a revisión por la gestoría.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {breakdown.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatEUR(value)}</dd>
            </div>
          ))}
        </dl>
        {forecast.excludedCurrencyCount > 0 ||
        forecast.missingTaxCount > 0 ||
        forecast.rectificationCount > 0 ? (
          <ul
            className="space-y-1 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground"
            aria-label="Advertencias de la previsión"
          >
            {forecast.excludedCurrencyCount > 0 && (
              <li>
                {forecast.excludedCurrencyCount} documentos en otra moneda o sin moneda quedan fuera
                del cálculo.
              </li>
            )}
            {forecast.missingTaxCount > 0 && (
              <li>
                {forecast.missingTaxCount} documentos sin IVA válido quedan fuera del cálculo.
              </li>
            )}
            {forecast.rectificationCount > 0 && (
              <li>
                Hay facturas rectificativas. Revisa con la gestoría el tratamiento de los importes
                registrados.
              </li>
            )}
          </ul>
        ) : null}
      </div>
      <details className="group border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-medium hover:bg-muted/40 sm:px-5 [&::-webkit-details-marker]:hidden">
          Cómo se calcula
          <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-2 px-4 pb-4 text-xs leading-relaxed text-muted-foreground sm:px-5">
          <p>
            Proyección lineal del saldo tras {forecast.elapsedDays} de {forecast.totalDays} días. Si
            el saldo previsto es negativo, la reserva estimada es 0 €. La estimación puede variar al
            principio del trimestre.
          </p>
          <p>
            Incluye facturas emitidas y gastos sin cancelar hasta la fecha, con independencia del
            pago. Supone deducible todo el IVA registrado en gastos y excluye fechas futuras,
            ajustes y saldos de trimestres anteriores.
          </p>
        </div>
      </details>
    </section>
  )
}
