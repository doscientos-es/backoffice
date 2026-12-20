import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { cn } from '@/lib/utils'

export type BreadcrumbEntry = {
  label: string
  href?: string
}

export type PageHeaderProps = {
  title: string
  /** Reference number or other functional context shown with the title. */
  eyebrow?: ReactNode
  description?: ReactNode
  /** Optional secondary metadata rendered below the description. */
  meta?: ReactNode
  /** Optional icon/avatar rendered to the left of the title. */
  icon?: ReactNode
  back?: ReactNode
  breadcrumbs?: BreadcrumbEntry[]
  actions?: ReactNode
  titleClassName?: string
  className?: string
}

export function PageHeader({
  title,
  eyebrow,
  description,
  meta,
  icon,
  back,
  breadcrumbs,
  actions,
  titleClassName,
  className,
}: PageHeaderProps) {
  const hasCrumbs = breadcrumbs && breadcrumbs.length > 0
  return (
    <header className={cn('flex min-w-0 flex-col gap-2', className)}>
      {hasCrumbs ? (
        <Breadcrumb>
          <BreadcrumbList>
            {breadcrumbs.map((entry, i) => {
              const isLast = i === breadcrumbs.length - 1
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: breadcrumbs are a static, ordered trail
                <Fragment key={`${entry.label}:${i}`}>
                  <BreadcrumbItem
                    className={
                      isLast && entry.label === title && breadcrumbs.length > 1
                        ? 'hidden sm:flex'
                        : undefined
                    }
                  >
                    {isLast || !entry.href ? (
                      <BreadcrumbPage className="max-w-[28ch] truncate">
                        {entry.label}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <Link
                          href={entry.href}
                          className="inline-flex max-w-[20ch] items-center gap-1 truncate"
                        >
                          {i === breadcrumbs.length - 2 && breadcrumbs[i + 1]?.label === title ? (
                            <ChevronLeft aria-hidden className="size-3.5 sm:hidden" />
                          ) : null}
                          {entry.label}
                        </Link>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {isLast ? null : (
                    <BreadcrumbSeparator
                      className={
                        i === breadcrumbs.length - 2 && breadcrumbs[i + 1]?.label === title
                          ? 'hidden sm:block'
                          : undefined
                      }
                    />
                  )}
                </Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
      ) : back ? (
        <div className="text-sm">{back}</div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:flex-1">
          {icon ? <div className="shrink-0">{icon}</div> : null}
          <div className="min-w-0 sm:flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1
                className={cn(
                  'min-w-0 text-xl leading-tight font-semibold tracking-tight wrap-break-word text-foreground sm:text-2xl lg:text-[1.75rem]',
                  titleClassName,
                )}
              >
                {title}
              </h1>
              {eyebrow ? (
                <div className="text-sm font-medium text-muted-foreground tabular-nums">
                  {eyebrow}
                </div>
              ) : null}
            </div>
            {description ? (
              <div className="mt-0.5 max-w-[72ch] text-sm leading-snug text-muted-foreground">
                {description}
              </div>
            ) : null}
            {meta ? <div className="mt-1">{meta}</div> : null}
          </div>
        </div>
        {actions ? (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto sm:max-w-1/2 sm:justify-end [&>*]:max-w-full">
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  )
}
