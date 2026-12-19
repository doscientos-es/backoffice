'use client'

import { PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { Logo } from '@/components/branding'
import { CommandPaletteTrigger } from '@/components/layout/command-palette-trigger'
import { NavigationTree } from '@/components/layout/navigation-tree'
import { NotificationsBell } from '@/components/layout/notifications-bell'
import { UserMenu } from '@/components/layout/user-menu'
import { ThemeToggle } from '@/components/theme-toggle'
import { ErrorBoundary } from '@/components/ui/error-boundary'
import { IconButton } from '@/components/ui/icon-button'
import type { CurrentUser } from '@/lib/auth'
import { visibleNavigationGroups } from '@/lib/navigation/navigation'
import { cn } from '@/lib/utils'

export function Sidebar({ user }: { user: CurrentUser }) {
  const pathname = usePathname()
  const [compact, setCompact] = useState(false)
  const preference = `doscientos:sidebar:${user.id}`
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 63.999rem)')
    function applyPreference() {
      let value: string | null = null
      try {
        value = localStorage.getItem(preference)
      } catch {
        /* Optional preference */
      }
      setCompact(value === null ? narrow.matches : value === 'compact')
    }
    applyPreference()
    narrow.addEventListener('change', applyPreference)
    return () => narrow.removeEventListener('change', applyPreference)
  }, [preference])

  function toggle() {
    setCompact(!compact)
    try {
      localStorage.setItem(preference, compact ? 'expanded' : 'compact')
    } catch {
      /* Keep this session usable. */
    }
  }
  const ToggleIcon = compact ? PanelLeftOpen : PanelLeftClose
  const toggleLabel = compact ? 'Ampliar navegación' : 'Plegar navegación'

  const visibleGroups = visibleNavigationGroups(user.role)

  return (
    <aside
      data-compact={compact || undefined}
      className={cn(
        'app-sidebar h-full shrink-0 flex-col border-r border-border bg-card',
        compact ? 'w-[4.25rem]' : 'w-[15.5rem]',
      )}
    >
      <div
        className={cn(
          'flex min-h-16 shrink-0 items-center gap-2',
          compact ? 'justify-center' : 'justify-between pr-3 pl-5',
        )}
      >
        {!compact ? (
          <Link
            href="/inicio"
            aria-label="doscientos · Inicio"
            className="inline-flex rounded-md focus-visible:outline-primary"
          >
            <Logo size="md" />
          </Link>
        ) : null}
        <button
          type="button"
          aria-expanded={!compact}
          aria-label={toggleLabel}
          aria-controls="desktop-navigation"
          title={toggleLabel}
          onClick={toggle}
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-primary"
        >
          <ToggleIcon className="size-[18px]" aria-hidden />
        </button>
      </div>
      <div className={cn('flex justify-center pb-3', compact ? 'px-2' : 'px-3')}>
        <CommandPaletteTrigger variant={compact ? 'icon' : 'field'} />
      </div>
      <nav
        id="desktop-navigation"
        className={cn(
          'app-navigation flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pt-0.5 pb-4',
          compact ? 'px-2.5' : 'px-3',
        )}
        aria-label="Navegación principal"
      >
        <NavigationTree
          userId={user.id}
          compact={compact}
          groups={visibleGroups}
          pathname={pathname}
        />
      </nav>

      <footer className={cn('shrink-0 border-t border-border/80', compact ? 'p-2' : 'p-3')}>
        <ErrorBoundary>
          <div className={cn('flex items-center gap-1', compact ? 'flex-col' : 'justify-between')}>
            <IconButton
              asChild
              variant="ghost"
              className={cn(
                'rounded-lg border-0 text-muted-foreground hover:text-foreground',
                !compact && 'w-auto! gap-2 px-2!',
                pathname.startsWith('/settings') && 'bg-muted text-primary',
              )}
              label="Ajustes"
              aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
            >
              <Link href="/settings" title="Ajustes">
                <Settings className="size-4" aria-hidden />
                {!compact && <span className="text-sm font-medium">Ajustes</span>}
              </Link>
            </IconButton>
            <ThemeToggle />
            <NotificationsBell memberId={user.id} />
            <UserMenu user={user} />
          </div>
        </ErrorBoundary>
      </footer>
    </aside>
  )
}
