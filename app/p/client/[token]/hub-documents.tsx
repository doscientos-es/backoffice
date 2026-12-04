import { Download, ExternalLink, FileText, Paperclip, Receipt, ShieldCheck } from 'lucide-react'
import type { ReactNode } from 'react'

import { StatusBadge } from '@/components/ui/status-badge'
import type { ClientHubContent, HubFile } from '@/lib/portal/client-hub'
import type { ClientHubCopy } from '@/lib/portal/client-hub-copy'
import { type PortalLanguage, formatPortalDate, formatPortalEUR } from '@/lib/portal/language'
import { INVOICE_STATUS, PROPOSAL_STATUS } from '@/lib/status'

import { SectionHeading, hubCardClass, localizeStatus } from './hub-sections'

function DocumentGroup({
  title,
  icon,
  count,
  children,
}: {
  title: string
  icon: ReactNode
  count: number
  children: ReactNode
}) {
  return (
    <div className="min-w-0">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
        <span className="text-xs font-medium text-zinc-500 tabular-nums">{count}</span>
      </h3>
      <ul className="mt-3 grid gap-2">{children}</ul>
    </div>
  )
}

function DocumentRow({
  href,
  title,
  meta,
  badge,
}: {
  href: string
  title: string
  meta: string
  badge: ReactNode
}) {
  return (
    <li>
      <a
        href={href}
        className={`${hubCardClass} flex items-center justify-between gap-3 rounded-xl p-3.5`}
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {meta}
          </span>
        </span>
        <span className="shrink-0">{badge}</span>
      </a>
    </li>
  )
}

export function DocumentsSection({
  content,
  copy,
  language,
}: {
  content: Pick<ClientHubContent, 'proposals' | 'invoices' | 'ndas'>
  copy: ClientHubCopy
  language: PortalLanguage
}) {
  const proposalMeta = localizeStatus(PROPOSAL_STATUS, copy.proposalStatuses)
  const invoiceMeta = localizeStatus(INVOICE_STATUS, copy.invoiceStatuses)
  const lang = `?lang=${language}`
  return (
    <section id="documents" aria-labelledby="documents-title" className="flex flex-col gap-5">
      <SectionHeading
        id="documents-title"
        icon={<FileText className="size-5 text-violet-700 dark:text-violet-300" aria-hidden />}
        title={copy.documentsTitle}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        {content.proposals.length > 0 ? (
          <DocumentGroup
            title={copy.proposals}
            count={content.proposals.length}
            icon={<FileText className="size-4 text-violet-600" aria-hidden />}
          >
            {content.proposals.map((proposal) => (
              <DocumentRow
                key={proposal.id}
                href={`/p/proposal/${proposal.token}${lang}`}
                title={proposal.number ?? proposal.title ?? copy.proposalFallback}
                meta={
                  proposal.total != null
                    ? formatPortalEUR(proposal.total, language)
                    : (proposal.title ?? '')
                }
                badge={<StatusBadge meta={proposalMeta} value={proposal.status} />}
              />
            ))}
          </DocumentGroup>
        ) : null}
        {content.invoices.length > 0 ? (
          <DocumentGroup
            title={copy.invoices}
            count={content.invoices.length}
            icon={<Receipt className="size-4 text-emerald-600" aria-hidden />}
          >
            {content.invoices.map((invoice) => (
              <DocumentRow
                key={invoice.id}
                href={`/p/invoice/${invoice.token}${lang}`}
                title={invoice.number ?? copy.invoices}
                meta={[
                  invoice.total != null ? formatPortalEUR(invoice.total, language) : null,
                  invoice.issueDate ? formatPortalDate(invoice.issueDate, language) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                badge={<StatusBadge meta={invoiceMeta} value={invoice.status} />}
              />
            ))}
          </DocumentGroup>
        ) : null}
        {content.ndas.length > 0 ? (
          <DocumentGroup
            title={copy.ndas}
            count={content.ndas.length}
            icon={<ShieldCheck className="size-4 text-sky-600" aria-hidden />}
          >
            {content.ndas.map((nda) => (
              <DocumentRow
                key={nda.id}
                href={`/p/nda/${nda.token}`}
                title={nda.name}
                meta={
                  nda.signedAt
                    ? copy.ndaSigned(formatPortalDate(nda.signedAt, language))
                    : copy.ndaPending
                }
                badge={
                  <StatusBadge
                    meta={{
                      signed: { label: copy.ndaSignedBadge, variant: 'success' },
                      pending: { label: copy.ndaPending, variant: 'warning' },
                    }}
                    value={nda.status}
                  />
                }
              />
            ))}
          </DocumentGroup>
        ) : null}
      </div>
    </section>
  )
}

function fileType(file: HubFile): string {
  if (file.source === 'drive') return 'Google Drive'
  return file.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase() ?? 'Archivo'
}

function fileSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1_048_576) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

export function FilesSection({
  files,
  token,
  copy,
}: {
  files: HubFile[]
  token: string
  copy: ClientHubCopy
}) {
  return (
    <section id="files" aria-labelledby="files-title" className="flex flex-col gap-4">
      <SectionHeading
        id="files-title"
        icon={<Paperclip className="size-5 text-zinc-700 dark:text-zinc-300" aria-hidden />}
        title={copy.filesTitle}
        intro={copy.filesIntro}
      />
      <ul className="grid gap-2 sm:grid-cols-2">
        {files.map((file) => {
          const href =
            file.source === 'drive' ? file.driveUrl : `/p/client/${token}/files/${file.id}`
          const Icon = file.source === 'drive' ? ExternalLink : Download
          return (
            <li key={file.id}>
              <a
                href={href ?? undefined}
                {...(file.source === 'drive'
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                className={`${hubCardClass} flex items-center gap-3 rounded-xl p-3.5`}
              >
                <FileText className="size-5 shrink-0 text-zinc-500" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">
                    {[fileType(file), fileSize(file.sizeBytes)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Icon
                  className="size-4 shrink-0 text-zinc-400 transition-colors group-hover:text-zinc-900 dark:group-hover:text-white"
                  aria-hidden
                />
                <span className="sr-only">
                  {file.source === 'drive' ? copy.openDrive : copy.download}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
