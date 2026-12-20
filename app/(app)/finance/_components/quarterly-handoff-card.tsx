'use client'

import { CalendarClock, ChevronDown, Download, Mail } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Select } from '@/components/ui/select'
import type { QuarterlyHandoff } from '@/lib/finance/quarterly-handoff'
import { cn, formatDate, formatDateTime } from '@/lib/utils'

import { QuarterlySendDialog } from './quarterly-send-dialog'

export type HandoffQuarter = {
  year: number
  quarter: number
  label: string
  sentAt: string | null
}

function notice({ status, period, handoffDate, filingDeadline }: QuarterlyHandoff) {
  switch (status) {
    case 'upcoming':
      return `El próximo envío, del ${period.label}, se podrá preparar desde el ${formatDate(handoffDate)}.`
    case 'due':
      return `El ${period.label} está pendiente de envío. Fecha de presentación: ${formatDate(filingDeadline)}.`
    case 'overdue':
      return `El ${period.label} sigue pendiente de envío. La fecha de presentación era el ${formatDate(filingDeadline)}.`
    default:
      return null
  }
}

export function QuarterlyHandoffCard({
  handoff,
  quarters,
  advisorEmail,
  canSend,
}: {
  handoff: QuarterlyHandoff
  quarters: HandoffQuarter[]
  advisorEmail: string
  canSend: boolean
}) {
  const feedback = useFormFeedback()
  const matchingQuarter = quarters.findIndex(
    (quarter) => quarter.year === handoff.period.year && quarter.quarter === handoff.period.quarter,
  )
  const [selected, setSelected] = useState(Math.max(0, matchingQuarter))
  const [dialogOpen, setDialogOpen] = useState(false)
  const current = quarters[selected]
  const banner = notice(handoff)

  return (
    <section
      className="min-w-0 rounded-lg border border-border bg-card"
      aria-labelledby="quarterly-handoff-title"
    >
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <h2 id="quarterly-handoff-title" className="font-semibold">
          Envío a gestoría
        </h2>
        {banner ? (
          <p className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-2.5 text-xs leading-relaxed">
            <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>{banner}</span>
          </p>
        ) : null}
        {current ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label
                htmlFor="quarterly-handoff-quarter"
                className="grid gap-1 text-xs font-medium text-muted-foreground"
              >
                Trimestre cerrado
                <Select
                  id="quarterly-handoff-quarter"
                  className="min-h-10 w-full min-w-32 bg-background sm:min-h-9"
                  value={selected}
                  onChange={(event) => {
                    setSelected(Number(event.target.value))
                    feedback.reset()
                  }}
                >
                  {quarters.map((quarter, index) => (
                    <option key={quarter.label} value={index}>
                      {quarter.label}
                    </option>
                  ))}
                </Select>
              </label>
              <span
                className={cn(
                  'inline-flex min-h-9 items-center gap-1.5 rounded-md bg-muted px-2.5 text-xs font-medium',
                  current.sentAt ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'size-1.5 rounded-full',
                    current.sentAt ? 'bg-primary' : 'bg-muted-foreground',
                  )}
                />
                {current.sentAt ? 'Enviado' : 'Pendiente de envío'}
              </span>
            </div>
            {current.sentAt ? (
              <p className="text-xs text-muted-foreground">
                Último envío · {formatDateTime(current.sentAt)}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Todavía no hay trimestres cerrados.</p>
        )}
      </div>
      {current && canSend ? (
        <div className="space-y-2 border-t border-border px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="min-h-10 sm:min-h-9">
                  <Download className="size-4" aria-hidden /> Descargar{' '}
                  <ChevronDown className="size-3.5" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {(['xlsx', 'csv'] as const).map((format) => (
                  <DropdownMenuItem key={format} asChild>
                    <a
                      download
                      href={`/api/invoices/trimestral?year=${current.year}&quarter=${current.quarter}&format=${format}`}
                    >
                      {format === 'xlsx' ? 'Excel (.xlsx)' : 'CSV (.csv)'}
                    </a>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" className="min-h-10 sm:min-h-9" onClick={() => setDialogOpen(true)}>
              <Mail className="size-4" aria-hidden /> Enviar a gestoría
            </Button>
          </div>
          <FormFeedback state={feedback.state} />
          <QuarterlySendDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            quarter={current}
            advisorEmail={advisorEmail}
            onSent={(message) => feedback.setSuccess(message)}
          />
        </div>
      ) : null}
    </section>
  )
}
