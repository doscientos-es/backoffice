'use client'

import { Drawer, DrawerDescription, DrawerHeader, DrawerTitle } from '@doscientos/ui'
import {
  Activity,
  Building2,
  ChevronDown,
  Database as DatabaseBackup,
  History,
  Mail,
  Shield,
  Target,
  User,
  Users,
} from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

import { IntentLink } from '@/components/layout/intent-link'
import { cn } from '@/lib/utils'

import { version } from '../../../package.json'

type Item = {
  href: string
  label: string
  icon: typeof User
  requiresAdmin: boolean
}

type Group = {
  label: string
  items: readonly Item[]
}

const GROUPS: readonly Group[] = [
  {
    label: 'Mi cuenta',
    items: [
      { href: '/settings/profile', label: 'Perfil', icon: User, requiresAdmin: false },
      { href: '/settings/security', label: 'Seguridad', icon: Shield, requiresAdmin: false },
    ],
  },
  {
    label: 'Organización',
    items: [
      { href: '/settings/company', label: 'Empresa', icon: Building2, requiresAdmin: true },
      { href: '/settings/team', label: 'Equipo', icon: Users, requiresAdmin: true },
      { href: '/settings/goals', label: 'Objetivos', icon: Target, requiresAdmin: true },
    ],
  },
  {
    label: 'Comunicación',
    items: [{ href: '/settings/email', label: 'Correo', icon: Mail, requiresAdmin: true }],
  },
  {
    label: 'Sistema',
    items: [
      {
        href: '/settings/backups',
        label: 'Copias y exportaciones',
        icon: DatabaseBackup,
        requiresAdmin: true,
      },
      { href: '/settings/diagnostics', label: 'Diagnóstico', icon: Activity, requiresAdmin: true },
      { href: '/settings/changelog', label: 'Novedades', icon: History, requiresAdmin: false },
    ],
  },
  {
    label: 'Cumplimiento',
    items: [
      { href: '/settings/legal', label: 'Legal y Verifactu', icon: Shield, requiresAdmin: false },
    ],
  },
] as const

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

function visibleGroups(canManageTeam: boolean) {
  return GROUPS.flatMap((group) => {
    const items = group.items.filter((item) => !item.requiresAdmin || canManageTeam)
    return items.length > 0 ? [{ ...group, items }] : []
  })
}

function SettingsLinks({
  groups,
  pathname,
  onNavigate,
}: {
  groups: ReturnType<typeof visibleGroups>
  pathname: string
  onNavigate?: () => void
}) {
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h2 className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{group.label}</h2>
          <div className="flex flex-col gap-0.5">
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href)
              return (
                <IntentLink
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                  className={cn(
                    'group flex min-h-11 items-center gap-2 rounded-md px-2.5 py-2 text-sm transition-colors focus-visible:outline-primary lg:min-h-8',
                    active
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-foreground/80 hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0 transition-colors',
                      active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                    )}
                  />
                  <span className="truncate">{label}</span>
                </IntentLink>
              )
            })}
          </div>
        </section>
      ))}
    </>
  )
}

export function SettingsNav({ canManageTeam }: { canManageTeam: boolean }) {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const groups = visibleGroups(canManageTeam)
  const activeItem = groups
    .flatMap((group) => group.items)
    .find((item) => isActive(pathname, item.href))

  return (
    <aside className="min-w-0 lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-border lg:bg-card">
      <div className="settings-sidebar-desktop h-full flex-col">
        <p className="px-4 pt-5 pb-4 text-sm font-semibold">Ajustes</p>
        <nav
          aria-label="Secciones de ajustes"
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2.5 pb-3"
        >
          <SettingsLinks groups={groups} pathname={pathname} />
          <span className="mt-auto px-2.5 pt-4 text-xs text-muted-foreground">v{version}</span>
        </nav>
      </div>

      <div className="settings-section-picker">
        <Drawer
          trigger={
            <button
              type="button"
              aria-label="Cambiar sección de ajustes"
              className="flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left text-sm shadow-sm transition-colors hover:bg-secondary/60"
            >
              <span className="shrink-0 text-muted-foreground">Ajustes</span>
              <span className="flex min-w-0 items-center justify-end gap-2 font-medium text-foreground">
                <span className="truncate">{activeItem?.label ?? 'Secciones'}</span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </span>
            </button>
          }
          isOpen={mobileOpen}
          onOpenChange={setMobileOpen}
          side="bottom"
          className="max-h-[80svh] overflow-y-auto"
        >
          <DrawerHeader>
            <DrawerTitle>Ajustes</DrawerTitle>
            <DrawerDescription>Elige la sección que quieres gestionar.</DrawerDescription>
          </DrawerHeader>
          <nav aria-label="Secciones de ajustes" className="flex flex-col gap-5 px-3 pb-6">
            <SettingsLinks
              groups={groups}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
            <span className="px-3 text-xs text-muted-foreground">v{version}</span>
          </nav>
        </Drawer>
      </div>
    </aside>
  )
}
