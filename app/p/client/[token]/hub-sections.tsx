import { ArrowRight, CalendarDays, CircleCheck, FolderKanban, Hourglass } from 'lucide-react'
import type { ReactNode } from 'react'

import { StatusBadge } from '@/components/ui/status-badge'
import type { HubProject } from '@/lib/portal/client-hub'
import type { ClientHubCopy } from '@/lib/portal/client-hub-copy'
import type { PendingItem } from '@/lib/portal/client-hub-model'
import { type PortalLanguage, formatPortalDate, formatPortalEUR } from '@/lib/portal/language'
import { PROJECT_STATUS, type StatusMeta } from '@/lib/status'

const CARD =
  'group rounded-2xl border border-zinc-200/80 bg-zinc-50/60 transition-all hover:-translate-y-0.5 hover:border-zinc-300 hover:bg-white hover:shadow-sm motion-reduce:transform-none dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/20 dark:hover:bg-white/[0.045]'

/** Swaps the internal (Spanish) labels of a status map for the portal language. */
export function localizeStatus<T extends string>(
  meta: StatusMeta<T>,
  labels: Record<string, string>,
): StatusMeta<T> {
  return Object.fromEntries(
    Object.entries(meta).map(([key, value]) => [
      key,
      { ...(value as object), label: labels[key] ?? (value as { label: string }).label },
    ]),
  ) as StatusMeta<T>
}

export function SectionHeading({
  id,
  icon,
  title,
  intro,
}: {
  id: string
  icon: ReactNode
  title: string
  intro?: string
}) {
  return (
    <div>
      <div className="flex items-center gap-2.5">
        {icon}
        <h2 id={id} className="text-xl font-semibold">
          {title}
        </h2>
      </div>
      {intro ? <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{intro}</p> : null}
    </div>
  )
}

export function PendingSection({
  items,
  copy,
  language,
}: {
  items: PendingItem[]
  copy: ClientHubCopy
  language: PortalLanguage
}) {
  if (items.length === 0) {
    return (
      <section
        id="pending"
        aria-labelledby="pending-title"
        className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 dark:border-emerald-400/20 dark:bg-emerald-400/10"
      >
        <CircleCheck className="mt-0.5 size-5 text-emerald-700 dark:text-emerald-300" aria-hidden />
        <div>
          <h2
            id="pending-title"
            className="text-sm font-semibold text-emerald-950 dark:text-emerald-100"
          >
            {copy.allDoneTitle}
          </h2>
          <p className="mt-0.5 text-sm text-emerald-900/80 dark:text-emerald-100/70">
            {copy.allDoneBody}
          </p>
        </div>
      </section>
    )
  }
  return (
    <section id="pending" aria-labelledby="pending-title" className="flex flex-col gap-4">
      <SectionHeading
        id="pending-title"
        icon={<Hourglass className="size-5 text-amber-700 dark:text-amber-300" aria-hidden />}
        title={copy.pendingTitle}
        intro={copy.pendingIntro}
      />
      <ul className="grid gap-2.5">
        {items.map((item) => (
          <li key={`${item.kind}-${item.id}`}>
            <a
              href={`${item.href}?lang=${language}`}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3.5 transition-all hover:-translate-y-0.5 hover:shadow-sm motion-reduce:transform-none dark:border-amber-400/25 dark:bg-amber-400/10"
            >
              <span className="min-w-0 text-sm font-medium text-amber-950 dark:text-amber-50">
                {copy.pendingAction[item.kind](item.label)}
                {item.overdue ? (
                  <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-400/20 dark:text-red-200">
                    {copy.overdue}
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-amber-950 tabular-nums dark:text-amber-50">
                {item.amount != null ? formatPortalEUR(item.amount, language) : null}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ProjectsSection({
  projects,
  copy,
  language,
}: {
  projects: HubProject[]
  copy: ClientHubCopy
  language: PortalLanguage
}) {
  const statusMeta = localizeStatus(PROJECT_STATUS, copy.projectStatuses)
  return (
    <section id="projects" aria-labelledby="projects-title" className="flex flex-col gap-4">
      <SectionHeading
        id="projects-title"
        icon={<FolderKanban className="size-5 text-sky-700 dark:text-sky-300" aria-hidden />}
        title={copy.projectsTitle}
        intro={copy.projectsIntro}
      />
      <ul className="grid gap-3 md:grid-cols-2">
        {projects.map(({ id, name, status, token, progress }) => (
          <li key={id}>
            <a href={`/p/project/${token}?lang=${language}`} className={`${CARD} block p-5`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base leading-snug font-semibold text-balance">{name}</h3>
                <StatusBadge meta={statusMeta} value={status} className="shrink-0" />
              </div>
              <div className="mt-4 flex items-end justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  {progress.total > 0
                    ? copy.progressOf(progress.done, progress.total)
                    : copy.noTasks}
                </p>
                <strong className="text-lg font-semibold tabular-nums">{progress.percent}%</strong>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10"
                role="progressbar"
                aria-label={name}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress.percent}
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-700 motion-reduce:transition-none"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              {progress.next ? (
                <div className="mt-4 flex items-start gap-2.5 border-t border-zinc-200/80 pt-3 text-sm dark:border-white/[0.08]">
                  <CalendarDays className="mt-0.5 size-4 shrink-0 text-zinc-500" aria-hidden />
                  <p className="min-w-0">
                    <span className="block text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      {copy.nextStep}
                      {' · '}
                      {progress.next.dueDate
                        ? formatPortalDate(progress.next.dueDate, language)
                        : copy.noDate}
                    </span>
                    <span className="mt-0.5 block font-medium break-words">
                      {progress.next.title}
                    </span>
                  </p>
                </div>
              ) : null}
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold">
                {copy.openProject}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

export { CARD as hubCardClass }
