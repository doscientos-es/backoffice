import { ExternalLink } from 'lucide-react'

import { RecordTable, type RecordColumn } from '@/components/layout/record-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getMarketingOverview } from '@/lib/marketing/queries'
import type { MarketingSort, MarketingView } from '@/lib/marketing/range'
import type { ActiveAdRow, CampaignRow } from '@/lib/marketing/types'
import { formatEUR, relativeTime } from '@/lib/utils'

import { AdPreviewDialog } from '../ad-preview-dialog'
import {
  buildAdsManagerUrl,
  buildCampaignManagerUrl,
  cplClass,
  ctrClass,
  numberFmt,
  percentFmt,
} from './marketing-format'

type MarketingTableProps = {
  view: MarketingView
  since: string
  until: string
  sort: MarketingSort
  showPaused: boolean
  accountId: string | null
}

export async function MarketingTable({
  view,
  since,
  until,
  sort,
  showPaused,
  accountId,
}: MarketingTableProps) {
  const overview = await getMarketingOverview(view, since, until, sort, showPaused)
  const { avgCpc, totalImpressions, totalOutboundClicks, totalLandingPageViews, lastSyncAt } =
    overview

  return (
    <>
      {overview.view === 'campaigns' ? (
        <CampaignsTable campaigns={overview.campaigns} accountId={accountId} />
      ) : (
        <AdsTable ads={overview.ads} showPaused={showPaused} accountId={accountId} />
      )}

      <p className="text-xs text-muted-foreground">
        Datos atribuidos por Meta (acciones <code>lead</code> y{' '}
        <code>onsite_conversion.lead_grouped</code>). Clics salientes:{' '}
        {numberFmt.format(totalOutboundClicks)} · Vistas de landing:{' '}
        {numberFmt.format(totalLandingPageViews)} · CPC medio: {formatEUR(avgCpc)} · Impresiones:{' '}
        {numberFmt.format(totalImpressions)}. Las columnas CRM cruzan los leads captados en el
        período con clientes y facturas no anuladas.
        {lastSyncAt ? ` Sincronizado ${relativeTime(lastSyncAt)}.` : ''}
      </p>
    </>
  )
}

const metricColumns: RecordColumn[] = [
  { key: 'spend', label: 'Gasto', format: 'money', total: 'sum' },
  { key: 'leads', label: 'Leads', format: 'number', total: 'sum' },
  {
    key: 'cpl',
    label: 'CPL',
    format: 'money',
    total: { numerator: 'spend', denominator: 'leads' },
  },
  { key: 'invoicedRevenue', label: 'Facturado', format: 'money', total: 'sum' },
  { key: 'impressions', label: 'Impresiones', format: 'number', total: 'sum' },
  { key: 'clicks', label: 'Clics', format: 'number', total: 'sum' },
  { key: 'outboundClicks', label: 'Salientes', format: 'number', total: 'sum' },
  { key: 'landingPageViews', label: 'Landing', format: 'number', total: 'sum' },
  {
    key: 'ctr',
    label: 'CTR',
    format: 'percent',
    total: { numerator: 'clicks', denominator: 'impressions', scale: 100 },
  },
  {
    key: 'cpc',
    label: 'CPC',
    format: 'money',
    total: { numerator: 'spend', denominator: 'clicks' },
  },
  { key: 'crmLeads', label: 'CRM', format: 'number', total: 'sum' },
  { key: 'qualifiedLeads', label: 'Calificados', format: 'number', total: 'sum' },
  { key: 'wonLeads', label: 'Ganados', format: 'number', total: 'sum' },
  { key: 'lostLeads', label: 'Perdidos', format: 'number', total: 'sum' },
  { key: 'customers', label: 'Clientes', format: 'number', total: 'sum' },
]

function metrics(row: ActiveAdRow | CampaignRow) {
  return {
    spend: row.spend,
    leads: row.leads,
    cpl: row.leads
      ? {
          value: row.cpl,
          content: <span className={cplClass(row.cpl, row.leads)}>{formatEUR(row.cpl)}</span>,
        }
      : null,
    invoicedRevenue: row.invoicedRevenue,
    impressions: row.impressions,
    clicks: row.clicks,
    outboundClicks: row.outboundClicks,
    landingPageViews: row.landingPageViews,
    ctr: row.impressions
      ? {
          value: row.ctr,
          content: <span className={ctrClass(row.ctr)}>{percentFmt.format(row.ctr)}%</span>,
        }
      : null,
    cpc: row.clicks ? row.cpc : null,
    crmLeads: row.crmLeads,
    qualifiedLeads: row.qualifiedLeads,
    wonLeads: row.wonLeads,
    lostLeads: row.lostLeads,
    customers: row.customers,
  }
}

function AdsTable({
  ads,
  showPaused,
  accountId,
}: {
  ads: ActiveAdRow[]
  showPaused: boolean
  accountId: string | null
}) {
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-sm font-semibold">
        Anuncios {showPaused ? '(activos y pausados)' : 'activos'}
      </h2>
      <RecordTable
        title="Anuncios"
        view="marketing-ads"
        placeholder="Buscar anuncio o campaña…"
        empty="No hay anuncios con datos en el rango seleccionado."
        columns={[
          { key: 'name', label: 'Anuncio', minWidth: '14rem' },
          { key: 'campaign', label: 'Campaña', filter: true },
          { key: 'status', label: 'Estado', filter: true },
          ...metricColumns,
        ]}
        rows={ads.map((ad) => {
          const adsManagerUrl = buildAdsManagerUrl(ad.id, accountId)
          const isPaused = ad.status !== 'ACTIVE'
          return {
            id: ad.id,
            cells: {
              name: {
                value: ad.name,
                content: (
                  <div className="flex max-w-64 items-center gap-2">
                    {ad.preview_url && (
                      // biome-ignore lint/performance/noImgElement: URL externa de preview del anuncio, no compatible con next/image
                      <img
                        src={ad.preview_url}
                        className="h-8 w-8 rounded object-cover"
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="block truncate">{ad.name}</span>
                      {ad.destinationUrl ? (
                        <a
                          href={ad.destinationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-xs text-primary hover:underline"
                          title={ad.destinationUrl}
                        >
                          {ad.callToActionType ?? 'Destino'}: {ad.destinationUrl}
                        </a>
                      ) : ad.leadFormId ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          Formulario instantáneo: {ad.leadFormId}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ),
              },
              campaign: {
                value: ad.campaignName,
                content: (
                  <span className="block max-w-48 truncate" title={ad.campaignName}>
                    {ad.campaignName}
                  </span>
                ),
              },
              status: {
                value: ad.status,
                content: <Badge variant={isPaused ? 'outline' : 'success'}>{ad.status}</Badge>,
              },
              ...metrics(ad),
            },
            rowActions: (
              <div className="flex justify-end gap-0.5">
                <AdPreviewDialog
                  adId={ad.id}
                  adName={ad.name}
                  campaignName={ad.campaignName}
                  adsManagerUrl={adsManagerUrl}
                />
                {adsManagerUrl ? (
                  <Button asChild variant="ghost" size="icon-sm">
                    <a
                      href={adsManagerUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Abrir en Meta Ads Manager"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  </Button>
                ) : null}
              </div>
            ),
          }
        })}
      />
    </section>
  )
}

function CampaignsTable({
  campaigns,
  accountId,
}: {
  campaigns: CampaignRow[]
  accountId: string | null
}) {
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-sm font-semibold">Campañas</h2>
      <RecordTable
        title="Campañas"
        view="marketing-campaigns"
        placeholder="Buscar campaña…"
        empty="No hay campañas con datos en el rango seleccionado."
        columns={[
          { key: 'name', label: 'Campaña', minWidth: '14rem' },
          { key: 'objective', label: 'Objetivo', filter: true },
          { key: 'status', label: 'Estado', filter: true },
          { key: 'adCount', label: 'Anuncios', format: 'number', total: 'sum' },
          ...metricColumns,
        ]}
        rows={campaigns.map((c) => {
          const url = buildCampaignManagerUrl(c.id, accountId)
          const isPaused = c.status !== 'ACTIVE'
          return {
            id: c.id,
            cells: {
              name: {
                value: c.name,
                content: (
                  <div className="flex max-w-64 flex-col">
                    <span className="truncate">{c.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {c.activeAdCount}/{c.adCount} anuncios activos
                    </span>
                  </div>
                ),
              },
              objective: c.objective,
              adCount: c.adCount,
              status: {
                value: c.status,
                content: <Badge variant={isPaused ? 'outline' : 'success'}>{c.status}</Badge>,
              },
              ...metrics(c),
            },
            rowActions: url ? (
              <Button asChild variant="ghost" size="icon-sm">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Abrir campaña en Meta Ads Manager"
                >
                  <ExternalLink className="size-4" />
                </a>
              </Button>
            ) : null,
          }
        })}
      />
    </section>
  )
}
