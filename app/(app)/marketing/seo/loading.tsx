export default function Loading() {
  return (
    <div role="status" className="space-y-4">
      <h1 className="text-2xl font-semibold">SEO</h1>
      <p className="text-sm text-muted-foreground">Consultando rendimiento orgánico y CRM…</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          'clicks',
          'impressions',
          'ctr',
          'position',
          'sessions',
          'leads',
          'clients',
          'revenue',
        ].map((key) => (
          <div key={key} className="h-24 animate-pulse rounded-lg border bg-muted/40" />
        ))}
      </div>
    </div>
  )
}
