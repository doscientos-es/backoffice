'use client'

import { Building2, Mail, Phone, UserRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { normalizeLeadSearchText } from '@/lib/leads/search'
import type { ProjectLeadOption } from '@/lib/projects/lead-options'

export function ProjectLeadPicker({
  id,
  leads,
  defaultValue = '',
}: {
  id: string
  leads: ProjectLeadOption[]
  defaultValue?: string
}) {
  const [selectedId, setSelectedId] = useState(defaultValue)
  const selected = leads.find((lead) => lead.id === selectedId) ?? null
  const rootRef = useRef<HTMLDivElement>(null)
  const previousId = useRef(selectedId)
  useEffect(() => {
    const root = rootRef.current
    root
      ?.querySelector<HTMLInputElement>('input[role="combobox"]')
      ?.setCustomValidity(selected ? '' : 'Selecciona un lead de la lista.')
    if (previousId.current !== selectedId) {
      // Native server-action forms and dirty guards must observe the committed ID.
      const field = root?.querySelector<HTMLInputElement>('input[name="lead_id"]') ?? root
      field?.dispatchEvent(new Event('change', { bubbles: true }))
      previousId.current = selectedId
    }
  }, [selectedId, selected])
  const duplicates = useMemo(() => {
    const counts = new Map<string, number>()
    for (const lead of leads) {
      const name = normalizeLeadSearchText(lead.name)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return new Set([...counts].filter(([, count]) => count > 1).map(([name]) => name))
  }, [leads])
  return (
    <div ref={rootRef} className="min-w-0 space-y-2">
      <Combobox
        items={leads}
        value={selected}
        onValueChange={(lead) => setSelectedId(lead?.id ?? '')}
        name="lead_id"
        required
        itemToStringLabel={(lead) =>
          [lead.name, lead.company || lead.alias].filter(Boolean).join(' · ')
        }
        itemToStringValue={(lead) => lead.id}
        isItemEqualToValue={(a, b) => a.id === b.id}
        filter={(lead, query) => {
          const text = normalizeLeadSearchText(
            [
              lead.name,
              lead.company,
              lead.alias,
              lead.email,
              lead.phone,
              lead.phone?.replace(/\D/g, ''),
              lead.id,
            ]
              .filter(Boolean)
              .join(' '),
          )
          return normalizeLeadSearchText(query)
            .trim()
            .split(/\s+/)
            .every((term) => text.includes(term))
        }}
      >
        <ComboboxInput
          id={id}
          placeholder="Buscar contacto o empresa…"
          showClear={Boolean(selected)}
          className="min-h-10 w-full sm:min-h-9"
        />
        <ComboboxContent>
          <ComboboxEmpty>No hay leads que coincidan</ComboboxEmpty>
          <ComboboxList>
            {(lead: ProjectLeadOption) => (
              <ComboboxItem key={lead.id} value={lead} className="items-start py-2.5">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <UserRound size={15} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{lead.name}</span>
                    {duplicates.has(normalizeLeadSearchText(lead.name)) && (
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        #{lead.id.slice(0, 8)}
                      </span>
                    )}
                  </span>
                  {lead.company && (
                    <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <Building2 size={12} aria-hidden />
                      {lead.company}
                    </span>
                  )}
                  {(lead.email || lead.phone) && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {[lead.email, lead.phone].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {selected && (selected.email || selected.phone) && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {selected.email && (
            <span className="inline-flex min-w-0 items-center gap-1.5 break-all">
              <Mail size={12} aria-hidden />
              {selected.email}
            </span>
          )}
          {selected.phone && (
            <span className="inline-flex items-center gap-1.5">
              <Phone size={12} aria-hidden />
              {selected.phone}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
