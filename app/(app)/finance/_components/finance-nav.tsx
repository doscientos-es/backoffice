import Link from 'next/link'

import type { FinanceRange } from '@/lib/finance/range'
import { cn } from '@/lib/utils'

export function FinanceNav({
  current,
  range,
}: {
  current: 'summary' | 'health' | 'tax'
  range?: FinanceRange
}) {
  const query = range && range !== 'quarter' ? `?range=${range}` : ''
  const tabs = [
    { id: 'summary', label: 'Resumen', href: `/finance${query}` as const },
    { id: 'health', label: 'Salud y previsiones', href: `/finance/salud${query}` as const },
    {
      id: 'tax',
      label: 'IVA y cierre trimestral',
      href: `/finance/cierre-trimestral${query}` as const,
    },
  ] as const

  return (
    <nav
      aria-label="Secciones de Finanzas"
      className="flex flex-wrap gap-x-5 border-b border-border"
    >
      {tabs.map(({ id, label, href }) => (
        <Link
          key={id}
          href={href}
          aria-current={current === id ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center border-b-2 px-1 text-sm font-medium underline-offset-4 focus-visible:outline-primary',
            current === id
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
