'use client'

import { Button as TriggerButton } from '@doscientos/ui/button'
import { PopoverContent, PopoverTrigger } from '@doscientos/ui/popover'
import { ResponsiveDialog } from '@doscientos/ui/responsive-dialog'
import { Columns3, RotateCcw } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { ListScrollHistory } from './list-scroll'

/** One backoffice per origin. Preferences never contain row data or search terms. */
const TableUser = createContext<string | null>(null)

export function TablePreferences({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <TableUser.Provider value={userId}>
      <ListScrollHistory key={userId}>{children}</ListScrollHistory>
    </TableUser.Provider>
  )
}

const phone = '(max-width: 47.999rem)'
function subscribeViewport(notify: () => void) {
  const match = window.matchMedia(phone)
  match.addEventListener('change', notify)
  return () => match.removeEventListener('change', notify)
}

/** Match the application shell breakpoint without duplicating interactive filters. */
export function useTablePhone() {
  return useSyncExternalStore(
    subscribeViewport,
    () => window.matchMedia(phone).matches,
    () => false,
  )
}

export function TablePopover({
  title,
  label,
  active,
  children,
  align = 'start',
  className,
}: {
  title: string
  label: ReactNode
  active?: boolean
  children: ReactNode
  align?: 'start' | 'end'
  className?: string
}) {
  const isPhone = useTablePhone()
  const trigger = (
    <TriggerButton
      type="button"
      size="sm"
      variant="outline"
      className={cn(
        'h-10 shrink-0 gap-1.5 rounded-md bg-card px-3 text-sm shadow-none md:h-9',
        active && 'border-primary/30 bg-primary/5 text-primary',
        className,
      )}
    >
      {label}
    </TriggerButton>
  )
  if (isPhone) {
    return (
      <ResponsiveDialog title={title} trigger={trigger} closeLabel="Cerrar" expandLabel="Ampliar">
        <div className="pb-2">{children}</div>
      </ResponsiveDialog>
    )
  }
  return (
    <PopoverTrigger>
      {trigger}
      <PopoverContent
        placement={align === 'end' ? 'bottom end' : 'bottom start'}
        aria-label={title}
        className="max-h-[min(34rem,80dvh)] w-[min(21rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-lg p-3"
      >
        <p className="mb-2 text-sm font-semibold">{title}</p>
        {children}
      </PopoverContent>
    </PopoverTrigger>
  )
}

type Column = { key: string; label: string; fixed?: boolean }
type Preferences = { hidden: string[]; compact: boolean; mobileTable: boolean }
const defaults: Preferences = { hidden: [], compact: false, mobileTable: false }

function readPreferences(key: string | null): Preferences {
  if (!key) return defaults
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    return {
      hidden: Array.isArray(saved?.hidden)
        ? saved.hidden.filter((v: unknown) => typeof v === 'string')
        : [],
      compact: saved?.compact === true,
      mobileTable: saved?.mobileTable === true,
    }
  } catch {
    return defaults
  }
}

export function useTableSettings<C extends Column>(view: string, columns: C[], hasCards = false) {
  const user = useContext(TableUser)
  const key = user ? `doscientos:table:v1:${user}:${view}` : null
  const [state, setState] = useState({ key, preferences: defaults })
  useEffect(() => {
    setState({ key, preferences: readPreferences(key) })
  }, [key])

  const preferences = state.key === key ? state.preferences : defaults
  // Always derive choices from the authorized schema, including after a role change.
  const optional = columns.filter(
    (column, i) =>
      i > 0 &&
      column.label.trim() &&
      !column.fixed &&
      column.key !== 'actions' &&
      column.key !== 'acciones',
  )
  const hidden = optional.filter((c) => preferences.hidden.includes(c.key)).map((c) => c.key)
  const visible = columns.filter((c) => !hidden.includes(c.key))
  const changed = hidden.length > 0 || preferences.compact || (hasCards && preferences.mobileTable)

  function update(patch: Partial<Preferences>) {
    const next = { ...preferences, hidden, ...patch }
    setState({ key, preferences: next })
    if (!key) return
    try {
      if (!next.hidden.length && !next.compact && !next.mobileTable) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Private browsing and storage quotas must not block immediate changes.
    }
  }

  const control =
    optional.length > 0 || hasCards ? (
      <TablePopover
        title={hasCards ? 'Configurar vista' : 'Configurar tabla'}
        active={changed}
        align="end"
        label={
          <>
            <Columns3 className="size-4" aria-hidden />
            {hasCards ? 'Vista' : 'Columnas'}
            {changed ? <span className="size-1.5 rounded-full bg-primary" aria-hidden /> : null}
          </>
        }
      >
        <div className="divide-y divide-border">
          {hasCards ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted sm:hidden">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={preferences.mobileTable}
                onChange={(e) => update({ mobileTable: e.target.checked })}
              />
              Mostrar tabla en móvil
            </label>
          ) : null}
          <fieldset
            className={cn('pb-2', hasCards && !preferences.mobileTable && 'hidden sm:block')}
          >
            <legend className="mb-1 text-xs text-muted-foreground">Columnas visibles</legend>
            {optional.map((column) => (
              <label
                key={column.key}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted md:min-h-9"
              >
                <input
                  type="checkbox"
                  checked={!hidden.includes(column.key)}
                  onChange={(event) =>
                    update({
                      hidden: event.target.checked
                        ? hidden.filter((id) => id !== column.key)
                        : [...hidden, column.key],
                    })
                  }
                  className="size-4 shrink-0 accent-primary"
                />
                {column.label}
              </label>
            ))}
          </fieldset>
          <div className={cn('py-2', hasCards && !preferences.mobileTable && 'hidden sm:block')}>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted md:min-h-9">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={preferences.compact}
                onChange={(e) => update({ compact: e.target.checked })}
              />
              Filas compactas
            </label>
          </div>
          <div className="pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-10 w-full justify-start md:min-h-8"
              disabled={!changed}
              onClick={() => update(defaults)}
            >
              <RotateCcw className="size-3.5" aria-hidden /> Restablecer columnas
            </Button>
          </div>
        </div>
      </TablePopover>
    ) : null

  return {
    visible,
    control,
    compact: preferences.compact,
    showCards: hasCards && !preferences.mobileTable,
  }
}
