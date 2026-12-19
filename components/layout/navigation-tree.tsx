'use client'

import { ChevronDown, Pin, PinOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { IntentLink } from '@/components/layout/intent-link'
import { startNavProgress } from '@/components/layout/nav-progress'
import { NavigationPendingIndicator } from '@/components/layout/navigation-pending-indicator'
import type { NavigationGroup, NavigationItem } from '@/lib/navigation/navigation'
import { mergeRecentItems, RECENTS_STORAGE_KEY, type RecentItem } from '@/lib/navigation/shortcuts'
import { cn } from '@/lib/utils'

type VisibleNavigationGroup = NavigationGroup & { items: NavigationItem[] }

const NAVIGATION_PINS_STORAGE_KEY = 'doscientos:navigation-pins'

function readStringList(key: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

function saveStringList(key: string, values: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values))
  } catch {
    // La navegación sigue funcionando si el almacenamiento no está disponible.
  }
}

function trackRecent(item: NavigationItem) {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(RECENTS_STORAGE_KEY) ?? '[]')
    const current = Array.isArray(raw) ? (raw as RecentItem[]) : []
    const next = mergeRecentItems(current, { href: item.href, label: item.label })
    window.localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // La navegación no depende de que se puedan guardar recientes.
  }
}

export function isNavigationItemActive(
  pathname: string,
  href: string,
  groups: VisibleNavigationGroup[],
) {
  if (pathname === href) return true
  if (!pathname.startsWith(`${href}/`)) return false
  return !groups.some((group) =>
    group.items.some(
      (item) =>
        item.href !== href &&
        item.href.startsWith(`${href}/`) &&
        (pathname === item.href || pathname.startsWith(`${item.href}/`)),
    ),
  )
}

function NavigationLink({
  item,
  active,
  pinned,
  compact,
  onNavigate,
  onTogglePin,
}: {
  item: NavigationItem
  active: boolean
  pinned: boolean
  compact: boolean
  onNavigate?: () => void
  onTogglePin: () => void
}) {
  const Icon = item.icon
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!active) return
    const current = ref.current
    const container = current?.closest('nav')
    if (!current || !container) return
    const box = current.getBoundingClientRect()
    const frame = container.getBoundingClientRect()
    if (box.top < frame.top || box.bottom > frame.bottom) {
      container.scrollTop += box.top - frame.top - (frame.height - box.height) / 2
    }
  }, [active])
  return (
    <div ref={ref} className="group relative">
      <IntentLink
        href={item.href}
        aria-current={active ? 'page' : undefined}
        title={compact ? item.label : undefined}
        onNavigate={() => {
          startNavProgress(item.href)
          trackRecent(item)
          onNavigate?.()
        }}
        className={cn(
          'relative flex min-h-11 items-center gap-2.5 rounded-lg text-sm transition-colors focus-visible:outline-primary md:min-h-9',
          compact ? 'mx-auto size-10 justify-center' : 'py-1.5 pr-8 pl-2.5',
          active
            ? 'bg-primary font-medium text-primary-foreground shadow-xs'
            : 'text-foreground/80 hover:bg-muted hover:text-foreground',
        )}
      >
        <Icon
          className={cn(
            'size-[17px] shrink-0',
            active
              ? 'text-accent dark:text-primary-foreground'
              : 'text-muted-foreground group-hover:text-foreground',
          )}
        />
        <span className={compact ? 'sr-only' : 'truncate'}>{item.label}</span>
        <span className={cn('empty:hidden', compact ? 'absolute top-0 right-0' : 'ml-auto flex')}>
          <NavigationPendingIndicator />
        </span>
      </IntentLink>
      {!compact ? (
        <button
          type="button"
          onClick={onTogglePin}
          aria-label={`${pinned ? 'Desfijar' : 'Fijar'} ${item.label}`}
          className={cn(
            'absolute top-1/2 right-0.5 grid size-8 -translate-y-1/2 place-items-center rounded-md transition-opacity focus-visible:opacity-100 md:size-7',
            active
              ? 'text-primary-foreground hover:bg-primary-foreground/15'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
            !pinned &&
              'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
          )}
        >
          {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        </button>
      ) : null}
    </div>
  )
}

export function NavigationTree({
  groups,
  pathname,
  onNavigate,
  compact = false,
  userId,
}: {
  groups: VisibleNavigationGroup[]
  pathname: string
  onNavigate?: () => void
  compact?: boolean
  userId?: string
}) {
  const pinsKey = userId ? `${NAVIGATION_PINS_STORAGE_KEY}:${userId}` : NAVIGATION_PINS_STORAGE_KEY
  const [pins, setPins] = useState<string[]>([])
  const [closed, setClosed] = useState<string[]>([])
  useEffect(() => {
    let key = pinsKey
    try {
      if (localStorage.getItem(key) == null) key = NAVIGATION_PINS_STORAGE_KEY
    } catch {
      /* Optional preference */
    }
    setPins(readStringList(key))
  }, [pinsKey])
  const routes = groups.flatMap((group) => group.items)
  const pinnedItems = routes.filter((item) => pins.includes(item.href))
  const sections = [
    ...(pinnedItems.length ? [{ label: 'Fijados', items: pinnedItems }] : []),
    ...groups.map((group) => ({
      ...group,
      items: group.items.filter((item) => !pins.includes(item.href)),
    })),
  ].filter((group) => group.items.length)
  function togglePin(href: string) {
    const next = pins.includes(href) ? pins.filter((p) => p !== href) : [...pins, href]
    setPins(next)
    saveStringList(pinsKey, next)
  }
  return (
    <>
      {sections.map(({ label, items }, index) => {
        const section = label ?? ''
        const open = compact || !label || !closed.includes(label)
        return (
          <div
            key={label ?? 'root'}
            className={cn(
              'flex flex-col gap-0.5',
              index > 0 && (compact ? 'mt-2 border-t border-border pt-2' : 'mt-3'),
            )}
          >
            {label && !compact ? (
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setClosed((old) => (open ? [...old, section] : old.filter((v) => v !== section)))
                }
                className="group flex min-h-9 w-full items-center justify-between rounded-md px-2.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-primary md:min-h-7"
              >
                {label}
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-3.5 opacity-65 transition-transform motion-reduce:transition-none',
                    !open && '-rotate-90',
                  )}
                />
              </button>
            ) : null}
            {open
              ? items.map((item) => (
                  <NavigationLink
                    key={item.href}
                    item={item}
                    active={isNavigationItemActive(pathname, item.href, groups)}
                    pinned={pins.includes(item.href)}
                    compact={compact}
                    onNavigate={onNavigate}
                    onTogglePin={() => togglePin(item.href)}
                  />
                ))
              : null}
          </div>
        )
      })}
    </>
  )
}
