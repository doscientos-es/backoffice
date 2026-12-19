'use client'

import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

/** Evento global para abrir el command palette desde cualquier botón. */
export const OPEN_COMMAND_PALETTE_EVENT = 'command-palette:open'

function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))
}

/**
 * Botón discoverable que abre el command palette. Dos variantes:
 * - `field`: caja tipo buscador con atajo (para el sidebar).
 * - `icon`: botón de icono compacto (para el header móvil).
 */
export function CommandPaletteTrigger({
  variant = 'field',
  className,
}: {
  variant?: 'field' | 'icon'
  className?: string
}) {
  const [modifier, setModifier] = useState('Ctrl')
  useEffect(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform)) setModifier('⌘')
  }, [])
  if (variant === 'icon') {
    return (
      <button
        type="button"
        aria-label="Buscar"
        aria-keyshortcuts="Control+k Meta+k"
        title={`Buscar (${modifier} K)`}
        onClick={openCommandPalette}
        className={cn(
          'flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-primary md:size-10',
          className,
        )}
      >
        <Search className="h-5 w-5" />
      </button>
    )
  }

  return (
    <button
      type="button"
      aria-keyshortcuts="Control+k Meta+k"
      onClick={openCommandPalette}
      className={cn(
        'group flex min-h-10 w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-primary',
        className,
      )}
    >
      <Search className="h-4 w-4 shrink-0" />
      <span className="flex-1 text-left">Buscar</span>
      <kbd className="rounded border border-border/80 bg-muted/50 px-1.5 py-0.5 font-sans text-[11px] leading-4 text-muted-foreground">
        {modifier} K
      </kbd>
    </button>
  )
}
