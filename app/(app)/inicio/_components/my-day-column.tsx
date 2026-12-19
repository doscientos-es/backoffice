import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

type MyDayColumnProps = {
  icon: ReactNode
  title: string
  count: number
  href: string
  empty: ReactNode
  children: ReactNode
}

export function MyDayColumn({ icon, title, count, href, empty, children }: MyDayColumnProps) {
  return (
    <Card className="flex min-w-0 flex-col gap-0 border-border bg-card py-0 shadow-xs">
      <CardHeader className="flex min-h-12 flex-row items-center justify-between gap-1 border-b border-border/70 px-4 py-1.5">
        <CardTitle className="flex min-w-0 items-center gap-2 text-sm">
          {icon} {title}
          {count > 0 ? <Badge variant="neutral">{count}</Badge> : null}
        </CardTitle>
        <Link
          href={href}
          prefetch={false}
          aria-label={`Ver todos · ${title}`}
          className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-md px-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          Ver <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center px-4 py-0">
        {count === 0 ? (
          <p className="py-6 text-center text-sm text-balance text-muted-foreground">{empty}</p>
        ) : (
          <ul className="flex flex-1 flex-col divide-y divide-border/70 [&>li]:py-2.5">
            {children}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
