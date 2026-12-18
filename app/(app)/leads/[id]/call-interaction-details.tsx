'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@doscientos/ui'
import { AlertTriangle, Eye, FileText, Pencil } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MemberLabel } from '@/components/ui/member-avatar'
import { Select } from '@/components/ui/select'
import { SubmitButton } from '@/components/ui/submit-button'
import { Textarea } from '@/components/ui/textarea'
import { getCallInteractionDetails } from '@/lib/leads/interaction-utils'
import type { LeadDetailInteraction } from '@/lib/leads/types'
import { CALL_OUTCOMES_WITHOUT_DETAILS, type CallOutcome } from '@/lib/schemas/lead'

import { updateLeadCall } from '../actions'
import { CallDateField } from '../call-date-field'
import { DeleteLeadInteractionButton } from './delete-lead-interaction-button'

const CALL_OUTCOME_LABEL = {
  connected: 'Contactado',
  voicemail: 'Buzón de voz',
  no_answer: 'Sin respuesta',
  busy: 'Comunicando',
  wrong_number: 'Número erróneo',
}
function isCallOutcome(value: string | null): value is CallOutcome {
  return value !== null && value in CALL_OUTCOME_LABEL
}

export function CallInteractionDetails({
  interaction,
  leadId,
  canEdit = false,
}: {
  interaction: LeadDetailInteraction
  leadId: string
  canEdit?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const details = getCallInteractionDetails(interaction.payload)
  const relatedContact =
    interaction.payload && typeof interaction.payload === 'object'
      ? (interaction.payload as Record<string, unknown>).related_contact
      : null
  const callContact =
    relatedContact && typeof relatedContact === 'object'
      ? (relatedContact as { id?: string | null; name?: string; role?: string | null })
      : null
  const [outcome, setOutcome] = useState<CallOutcome | ''>(
    isCallOutcome(details.outcome) ? details.outcome : '',
  )
  const [duration, setDuration] = useState(details.durationMinutes?.toString() ?? '')
  const [callDate, setCallDate] = useState(details.callDate ?? interaction.created_at.slice(0, 10))
  const [notes, setNotes] = useState(interaction.body ?? '')
  const [transcript, setTranscript] = useState(details.transcript ?? '')
  const feedback = useFormFeedback()
  const router = useRouter()
  const hasNotes = Boolean(interaction.body?.trim())
  const hasTranscript = Boolean(details.transcript)
  const formattedCallDate = details.callDate
    ? new Date(`${details.callDate}T12:00:00`).toLocaleDateString('es-ES')
    : null

  const startEditing = () => {
    setOutcome(isCallOutcome(details.outcome) ? details.outcome : '')
    setDuration(details.durationMinutes?.toString() ?? '')
    setCallDate(details.callDate ?? interaction.created_at.slice(0, 10))
    setNotes(interaction.body ?? '')
    setTranscript(details.transcript ?? '')
    setEditing(true)
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    feedback.setPending()
    const result = await updateLeadCall({
      interactionId: interaction.id,
      leadId,
      notes: notes || undefined,
      transcript: transcript || undefined,
      durationMinutes: duration ? Number(duration) : undefined,
      outcome: outcome || undefined,
      callDate,
    })
    if (!result.ok) return feedback.setError(result.error)
    feedback.setSuccess('Llamada actualizada')
    setEditing(false)
    router.refresh()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="h-6 shrink-0 gap-1 px-2 text-xs text-muted-foreground"
        >
          <Eye className="size-3" />
          Ver detalles
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{interaction.subject ?? 'Llamada'}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span>
              {formattedCallDate
                ? `Fecha de llamada: ${formattedCallDate}`
                : new Date(interaction.created_at).toLocaleString('es-ES')}
            </span>
            {interaction.performer ? (
              <MemberLabel member={interaction.performer} size="xs" />
            ) : null}
          </DialogDescription>
        </DialogHeader>

        {editing ? (
          <form className="min-h-0 space-y-3 overflow-y-auto pr-1" onSubmit={onSubmit}>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`call-outcome-${interaction.id}`}>Resultado</Label>
                <Select
                  id={`call-outcome-${interaction.id}`}
                  value={outcome}
                  onChange={(event) =>
                    setOutcome(isCallOutcome(event.target.value) ? event.target.value : '')
                  }
                >
                  <option value="">Sin especificar</option>
                  {Object.entries(CALL_OUTCOME_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`call-duration-${interaction.id}`}>Duración (min)</Label>
                <Input
                  id={`call-duration-${interaction.id}`}
                  type="number"
                  min={0}
                  max={600}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                />
              </div>
              <CallDateField
                id={`call-date-${interaction.id}`}
                value={callDate}
                onChange={setCallDate}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`call-notes-${interaction.id}`}>Notas</Label>
              <Textarea
                id={`call-notes-${interaction.id}`}
                rows={5}
                maxLength={8000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`call-transcript-${interaction.id}`}>Transcripción</Label>
              <Textarea
                id={`call-transcript-${interaction.id}`}
                rows={4}
                maxLength={50000}
                value={transcript}
                onChange={(event) => setTranscript(event.target.value)}
              />
            </div>
            <div className="flex items-center justify-end gap-3">
              <FormFeedback state={feedback.state} pendingLabel="Guardando…" />
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
              <SubmitButton isPending={feedback.pending}>Guardar cambios</SubmitButton>
            </div>
          </form>
        ) : (
          <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap gap-2">
              {details.outcome ? (
                <Badge variant="neutral">
                  {isCallOutcome(details.outcome)
                    ? CALL_OUTCOME_LABEL[details.outcome]
                    : details.outcome}
                </Badge>
              ) : null}
              {details.durationMinutes != null ? (
                <Badge variant="outline">{details.durationMinutes} min</Badge>
              ) : null}
            </div>

            {hasNotes ? (
              <section className="space-y-1.5">
                <h3 className="text-xs font-medium text-muted-foreground">Notas</h3>
                <p className="rounded-md border bg-muted/30 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                  {interaction.body}
                </p>
              </section>
            ) : null}

            {hasTranscript ? (
              <section className="space-y-1.5">
                <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileText className="size-3.5" />
                  Transcripción completa
                </h3>
                <p className="max-h-[50vh] overflow-y-auto rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {details.transcript}
                </p>
              </section>
            ) : null}
            {callContact?.id && callContact.name ? (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="text-xs font-medium text-muted-foreground">Atendió la llamada</p>
                <Link
                  href={`/leads/${leadId}?tab=actividad#related-contact-${callContact.id}`}
                  className="mt-1 inline-flex min-h-10 items-center font-medium text-primary hover:underline"
                >
                  {callContact.name}
                  {callContact.role ? ` · ${callContact.role}` : ''}
                </Link>
              </div>
            ) : callContact?.name ? (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="text-xs font-medium text-muted-foreground">Atendió la llamada</p>
                <p className="mt-1 font-medium">
                  {callContact.name}
                  {callContact.role ? ` · ${callContact.role}` : ''}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Esta persona no se pudo vincular como contacto.
                </p>
              </div>
            ) : null}

            {!hasNotes && !hasTranscript ? (
              <p className="text-sm text-muted-foreground">
                Esta llamada no tiene notas ni transcripción.
              </p>
            ) : null}
            {canEdit ? (
              <div className="flex justify-end gap-1 border-t pt-3">
                <Button type="button" variant="ghost" size="sm" onClick={startEditing}>
                  <Pencil className="size-3.5" />
                  Editar
                </Button>
                <DeleteLeadInteractionButton
                  leadId={leadId}
                  interactionId={interaction.id}
                  label="llamada"
                />
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function CallInteractionWarning({ interaction }: { interaction: LeadDetailInteraction }) {
  const details = getCallInteractionDetails(interaction.payload)
  const unanswered = CALL_OUTCOMES_WITHOUT_DETAILS.has(details.outcome as CallOutcome)
  const missingNotes = !unanswered && !interaction.body?.trim()
  const missingOutcome = !details.outcome?.trim()

  if (!missingNotes && !missingOutcome) return null

  let message: string
  if (missingNotes && missingOutcome) {
    message = 'Faltan las notas y el resultado de la llamada.'
  } else if (missingNotes) {
    message = 'Faltan las notas de la llamada.'
  } else {
    message = 'Falta el resultado de la llamada.'
  }

  return (
    <p
      role="status"
      className="mt-1 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400"
    >
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      {message}
    </p>
  )
}
