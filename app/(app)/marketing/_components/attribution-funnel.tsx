import { RecordTable } from '@/components/layout/record-table'
import { getLeadFunnelBySource } from '@/lib/marketing/queries'

export async function AttributionFunnel({ since, until }: { since: string; until: string }) {
  const rows = await getLeadFunnelBySource(since, until)

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">Embudo por canal</h2>
      <RecordTable
        title="Embudo por canal"
        view="channel-funnel"
        placeholder="Buscar canal…"
        empty="Sin datos de leads para el período seleccionado."
        columns={[
          { key: 'source', label: 'Canal', filter: true },
          { key: 'total', label: 'Leads', format: 'number', total: 'sum' },
          { key: 'qualified', label: 'Calificados', format: 'number', total: 'sum' },
          { key: 'won', label: 'Ganados', format: 'number', total: 'sum' },
          {
            key: 'conversion',
            label: 'Conversión',
            format: 'percent',
            total: { numerator: 'won', denominator: 'total', scale: 100 },
          },
          { key: 'pipeline', label: 'Pipeline', format: 'money', total: 'sum' },
        ]}
        rows={rows.map((row) => ({
          id: row.source,
          cells: {
            source: row.source,
            total: row.total,
            qualified: row.qualified,
            won: row.won,
            conversion: row.conversionRate == null ? null : row.conversionRate * 100,
            pipeline: row.pipelineValue,
          },
        }))}
      />
    </section>
  )
}
