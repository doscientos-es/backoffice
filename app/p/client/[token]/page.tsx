import { Sparkles } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PortalPasswordGate } from '@/components/portal/password-gate'
import { getCurrentUser } from '@/lib/auth'
import { isPortalUnlocked } from '@/lib/portal/access'
import { findHubClient, loadHubContent } from '@/lib/portal/client-hub'
import { getClientHubCopy } from '@/lib/portal/client-hub-copy'
import { resolvePortalLanguage } from '@/lib/portal/language'

import { unlockClientPortal } from './actions'
import { DocumentsSection, FilesSection } from './hub-documents'
import { PendingSection, ProjectsSection } from './hub-sections'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Tu espacio · doscientos',
  robots: { index: false, follow: false },
}

export default async function ClientHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ lang?: string }>
}) {
  const { token } = await params
  const { lang } = await searchParams
  const client = await findHubClient(token)
  if (!client) notFound()

  const language = resolvePortalLanguage(client.language, lang)
  const copy = getClientHubCopy(language)
  const isTeam = (await getCurrentUser()).ok

  if (!isTeam) {
    if (!client.isVisible) notFound()
    if (!(await isPortalUnlocked(token, client.passwordHash))) {
      return <PortalPasswordGate token={token} action={unlockClientPortal} language={language} />
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const content = await loadHubContent(client, today)
  const hasDocuments = content.proposals.length + content.invoices.length + content.ndas.length > 0
  const nav = [
    { id: 'pending', label: copy.nav.pending, show: true },
    { id: 'projects', label: copy.nav.projects, show: content.projects.length > 0 },
    { id: 'documents', label: copy.nav.documents, show: hasDocuments },
    { id: 'files', label: copy.nav.files, show: content.files.length > 0 },
  ].filter((item) => item.show)
  const stats = [
    content.projects.length > 0 ? copy.stats.projects(content.projects.length) : null,
    content.pending.length > 0 ? copy.stats.pending(content.pending.length) : null,
    content.files.length > 0 ? copy.stats.files(content.files.length) : null,
  ].filter(Boolean) as string[]

  return (
    <div className="flex flex-col gap-6 px-4 py-5 sm:gap-8 sm:px-6 sm:py-9">
      {isTeam && !client.isVisible ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 shadow-sm dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"
        >
          <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>{copy.preview}</strong> {copy.hidden}
          </p>
        </div>
      ) : null}

      <header className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#172416] px-5 py-8 text-white sm:px-8 sm:py-10">
        <div
          aria-hidden="true"
          className="absolute -top-36 -right-24 -z-10 size-80 rounded-full bg-[#bdff7b]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 [background-image:radial-gradient(circle_at_center,white_1px,transparent_1px)] [background-size:20px_20px] opacity-[0.035]"
        />
        <p className="text-sm font-medium text-[#bdff7b]">{copy.tagline}</p>
        <h1 className="mt-3 max-w-3xl text-3xl leading-[1.08] font-semibold text-balance sm:text-4xl lg:text-5xl">
          {client.displayName}
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-6 text-white/65 sm:text-base">{copy.intro}</p>
        {stats.length > 0 ? (
          <ul className="mt-6 flex flex-wrap gap-2">
            {stats.map((stat) => (
              <li
                key={stat}
                className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90"
              >
                {stat}
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      {nav.length > 2 ? (
        <nav
          aria-label={copy.tagline}
          className="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-black/[0.07] bg-white/90 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0 dark:border-white/[0.09] dark:bg-zinc-950/90"
        >
          {nav.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {item.label}
            </a>
          ))}
        </nav>
      ) : null}

      <PendingSection items={content.pending} copy={copy} language={language} />
      {content.projects.length > 0 ? (
        <ProjectsSection projects={content.projects} copy={copy} language={language} />
      ) : null}
      {hasDocuments ? <DocumentsSection content={content} copy={copy} language={language} /> : null}
      {content.files.length > 0 ? (
        <FilesSection files={content.files} token={token} copy={copy} />
      ) : null}
    </div>
  )
}
