'use client'

// Compartido entre el drawer de la lista de leads y la ficha del lead.
// Acciones rápidas de comunicación, nota y agenda
// con opción de agendar follow-up. Todas refrescan el router tras éxito.

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@doscientos/ui'
import { FileText, LoaderCircle as Loader2, Phone, Sparkles, UserRound } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type SubmitEvent, useEffect, useState } from 'react'
import { sileo } from 'sileo'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { SubmitButton } from '@/components/ui/submit-button'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_MEETING_DURATION, type MeetingDuration } from '@/lib/calendar/date-presets'
import { publicEnv } from '@/lib/env'
import { meetingRecordingWarning } from '@/lib/leads/meeting-warning'
import { buildLeadWhatsAppMessage } from '@/lib/leads/whatsapp'
import { buildBookingUrl } from '@/lib/recovery/utils'
import { defaultFollowUpDateTime } from '@/lib/reminders/date-presets'
import type { CallOutcome } from '@/lib/schemas/lead'
import { cn } from '@/lib/utils'
import { todayIsoLocal } from '@/lib/utils/date'
import { addMinutesToDatetimeLocal, datetimeLocalToIso } from '@/lib/utils/date-time'

import { createReminder } from '../reminders/actions'
import { EmailComposer } from './[id]/email-composer'
import type { MomTestValues } from './[id]/mom-test-checklist'
import { MomTestQuickDialog } from './[id]/mom-test-quick-dialog'
import { logLeadCall, scheduleLeadMeeting } from './actions'
import { CallDateField } from './call-date-field'
import { CallDigestDialog } from './call-digest-dialog'
import { NextCallSection } from './next-call-section'
import { QuickActionTile } from './quick-action-tile'
import { WhatsAppComposer } from './whatsapp-composer'

const CALL_NOTES_MAX_LENGTH = 8_000

function LastAttemptDialog({
  leadId,
  leadName,
  leadAlias,
  leadCompany,
  leadEmail,
  leadPhone,
  leadLanguage,
  senderName,
  aiEnabled,
  open,
  onOpenChange,
}: {
  leadId: string
  leadName: string
  leadAlias?: string | null
  leadCompany?: string | null
  leadEmail: string | null
  leadPhone: string | null
  leadLanguage?: string | null
  senderName: string
  aiEnabled?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp')
  const message = buildLeadWhatsAppMessage(
    { id: leadId, name: leadName, email: leadEmail },
    senderName,
    publicEnv.NEXT_PUBLIC_CAL_LINK,
    leadLanguage === 'ca' || leadLanguage === 'en' ? leadLanguage : 'es',
  )
  const firstName = leadName.split(' ')[0] || leadName
  const bookingUrl = buildBookingUrl(publicEnv.NEXT_PUBLIC_CAL_LINK, {
    id: leadId,
    name: leadName,
    email: leadEmail,
  })
  const emailSubject =
    leadLanguage === 'ca'
      ? `Parlem del que necessites, ${firstName}?`
      : leadLanguage === 'en'
        ? `Shall we talk about what you need, ${firstName}?`
        : `¿Hablamos sobre lo que necesitas, ${firstName}?`
  const emailBody =
    leadLanguage === 'ca'
      ? [
          `Hola ${firstName},`,
          `\nSoc ${senderName || 'l’equip'}, de Doscientos.`,
          '\nEns vas deixar les teves dades en un formulari d’un dels nostres anuncis de Meta. T’escric perquè he intentat trucar-te diverses vegades, però no t’he pogut localitzar.',
          '\nEns agradaria entendre què necessites i veure si et podem ajudar.',
          bookingUrl
            ? `\nPots respondre aquest correu o, si et va millor, reservar una reunió aquí: ${bookingUrl}`
            : '\nPots respondre aquest correu i busquem un moment per parlar.',
          '\nQuina opció et va millor?',
          '\nUna salutació,',
          senderName || 'L’equip de Doscientos',
        ].join('\n')
      : leadLanguage === 'en'
        ? [
            `Hi ${firstName},`,
            `\nI’m ${senderName || 'the team'} from Doscientos.`,
            '\nYou shared your details in a form on one of our Meta ads. I’m writing because I’ve tried calling a few times but haven’t been able to reach you.',
            '\nWe’d like to understand what you need and see how we can help.',
            bookingUrl
              ? `\nYou can reply to this email or, if it’s easier, book a meeting here: ${bookingUrl}`
              : '\nYou can reply to this email and we can find a time to talk.',
            '\nWhich option works best for you?',
            '\nBest,',
            senderName || 'The Doscientos team',
          ].join('\n')
        : [
            `Hola ${firstName},`,
            `\nSoy ${senderName || 'el equipo'}, de Doscientos.`,
            '\nNos dejaste tus datos al completar un formulario en uno de nuestros anuncios de Meta. Te escribo porque he intentado llamarte varias veces, pero no he conseguido localizarte.',
            '\nNos gustaría entender qué necesitas y ver si podemos ayudarte.',
            bookingUrl
              ? `\nPuedes responderme a este email o, si te va mejor, agendar directamente una reunión aquí: ${bookingUrl}`
              : '\nPuedes responderme a este email y buscamos un momento para hablar.',
            '\n¿Qué opción te resulta más cómoda?',
            '\nUn saludo,',
            senderName || 'El equipo de Doscientos',
          ].join('\n')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Último intento de contacto</DialogTitle>
          <DialogDescription>
            Has registrado 3 llamadas seguidas sin respuesta. Revisa y corrige el mensaje que
            prefieras usar. No se envía nada automáticamente.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => setChannel('whatsapp')}
            className={cn(
              'rounded-md px-3 py-2 text-sm font-medium transition-colors',
              channel === 'whatsapp' ? 'bg-background shadow-sm' : 'text-muted-foreground',
            )}
          >
            WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setChannel('email')}
            className={cn(
              'rounded-md px-3 py-2 text-sm font-medium transition-colors',
              channel === 'email' ? 'bg-background shadow-sm' : 'text-muted-foreground',
            )}
          >
            Email
          </button>
        </div>
        {channel === 'whatsapp' ? (
          <WhatsAppComposer
            leadId={leadId}
            leadName={leadName}
            leadAlias={leadAlias}
            leadCompany={leadCompany}
            leadEmail={leadEmail}
            leadPhone={leadPhone}
            defaultLanguage={leadLanguage ?? undefined}
            senderName={senderName}
            aiEnabled={aiEnabled}
            defaultMessage={message}
            draftKind="no_answer_recovery"
            draftInstructions="El lead no ha respondido a tres llamadas. Escribe un mensaje breve, humano y no insistente. Explica el origen del contacto y ofrece responder o agendar una reunión."
            onSuccess={() => onOpenChange(false)}
          />
        ) : (
          <EmailComposer
            leadId={leadId}
            defaultTo={leadEmail ?? ''}
            defaultLanguage={leadLanguage ?? undefined}
            defaultSubject={emailSubject}
            defaultBody={emailBody}
            draftKind="no_answer_recovery"
            draftInstructions="El lead no ha respondido a tres llamadas. Mantén un tono breve, humano y no insistente. Explica que sus datos proceden de un formulario de un anuncio de Meta y ofrece responder o agendar una reunión."
            disabled={!leadEmail}
            disabledReason="Este lead no tiene email registrado."
            aiEnabled={aiEnabled}
            onSuccess={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FollowUpSection({
  idPrefix,
  enabled,
  onEnabledChange,
  remindAt,
  onRemindAtChange,
  label = 'Crear aviso de seguimiento',
}: {
  idPrefix: string
  enabled: boolean
  onEnabledChange: (v: boolean) => void
  remindAt: string
  onRemindAtChange: (v: string) => void
  label?: string
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/30 p-2.5">
      <label
        htmlFor={`${idPrefix}-followup`}
        className="flex items-center gap-2 text-xs font-medium"
      >
        <Checkbox id={`${idPrefix}-followup`} isSelected={enabled} onChange={onEnabledChange} />
        {label}
      </label>
      {enabled && (
        <Input
          id={`${idPrefix}-followup-at`}
          type="datetime-local"
          value={remindAt}
          onChange={(e) => onRemindAtChange(e.target.value)}
          className="h-8 text-xs"
        />
      )}
    </div>
  )
}

export function QCallDialog({
  leadId,
  leadName,
  leadAlias,
  leadCompany,
  leadPhone,
  leadEmail,
  leadLanguage,
  senderName,
  aiEnabled,
  googleEnabled,
  openInitially = false,
  defaultDurationMinutes = null,
  defaultOutcome = 'connected',
  callSessionId,
}: {
  leadId: string
  leadName: string
  leadAlias?: string | null
  leadCompany?: string | null
  leadPhone: string | null
  leadEmail: string | null
  leadLanguage?: string | null
  senderName: string
  aiEnabled?: boolean
  googleEnabled?: boolean
  openInitially?: boolean
  defaultDurationMinutes?: number | null
  defaultOutcome?: CallOutcome
  callSessionId?: string
}) {
  const [open, setOpen] = useState(false)
  const [digestOpen, setDigestOpen] = useState(false)
  const [digestKey, setDigestKey] = useState(0)
  const [momTestOpen, setMomTestOpen] = useState(false)
  const [digestAfterMomTest, setDigestAfterMomTest] = useState(false)
  const [momTestValues, setMomTestValues] = useState<MomTestValues | null>(null)
  const [whatsappOpen, setWhatsappOpen] = useState(false)
  const [outcome, setOutcome] = useState<CallOutcome>('connected')
  const [duration, setDuration] = useState(() => defaultDurationMinutes?.toString() ?? '')
  const [callDate, setCallDate] = useState(todayIsoLocal)
  const [notes, setNotes] = useState('')
  const [transcript, setTranscript] = useState('')
  const [followUpEnabled, setFollowUpEnabled] = useState(false)
  const [followUpAt, setFollowUpAt] = useState(defaultFollowUpDateTime)
  const [nextCallEnabled, setNextCallEnabled] = useState(false)
  const [nextCallAt, setNextCallAt] = useState(defaultFollowUpDateTime)
  const [nextCallKind, setNextCallKind] = useState<'call' | 'meet'>('call')
  const [nextMeetDuration, setNextMeetDuration] =
    useState<MeetingDuration>(DEFAULT_MEETING_DURATION)
  // Meet notes import
  const [showImport, setShowImport] = useState(false)
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [summarizingNotes, setSummarizingNotes] = useState(false)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const [differentContact, setDifferentContact] = useState(false)
  const [contactName, setContactName] = useState('')
  const [contactRole, setContactRole] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [saveContact, setSaveContact] = useState(false)
  const feedback = useFormFeedback()
  const router = useRouter()

  useEffect(() => {
    if (openInitially) setOpen(true)
  }, [openInitially])

  useEffect(() => {
    if (!open) return
    setDuration(defaultDurationMinutes?.toString() ?? '')
    setOutcome(defaultOutcome)
  }, [defaultDurationMinutes, defaultOutcome, open])

  async function handleImportNotes() {
    setImporting(true)
    setImportError(null)
    try {
      const res = await fetch('/api/crm/meet-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drive_url: importUrl }),
      })
      const json = (await res.json()) as { text?: string; error?: string }
      if (!res.ok) throw new Error(json.error ?? 'Error al importar')
      setNotes(json.text ?? '')
      setShowImport(false)
      setImportUrl('')
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Error al importar')
    } finally {
      setImporting(false)
    }
  }

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (notes.length > CALL_NOTES_MAX_LENGTH) {
      feedback.setError(
        aiEnabled
          ? 'Las notas superan 8.000 caracteres. Revísalas o utiliza «Resumir con IA».'
          : 'Las notas superan el límite de 8.000 caracteres. Reduce su extensión para guardarlas.',
      )
      return
    }
    if (nextCallEnabled && !(new Date(nextCallAt).getTime() > Date.now())) {
      feedback.setError('Elige una fecha y hora futuras para el próximo seguimiento.')
      return
    }
    if (nextCallEnabled && nextCallKind === 'meet' && !googleEnabled) {
      feedback.setError('Google Workspace no está configurado.')
      return
    }
    if (outcome === 'connected' && differentContact && saveContact && !contactName.trim()) {
      feedback.setError('Añade el nombre de la persona antes de guardarla como contacto.')
      return
    }
    feedback.setPending()
    const res = await logLeadCall({
      leadId,
      notes: notes || undefined,
      transcript: transcript || undefined,
      callSessionId,
      durationMinutes: duration ? Number(duration) : undefined,
      outcome,
      callDate,
      relatedContact:
        outcome === 'connected' && differentContact && saveContact
          ? {
              name: contactName.trim(),
              email: contactEmail || undefined,
              phone: contactPhone || undefined,
              role: contactRole || undefined,
            }
          : undefined,
    })
    if (!res.ok) return feedback.setError(res.error)
    if (followUpEnabled && followUpAt) {
      await createReminder({
        leadId,
        title: `Llamar a ${leadName}`,
        remindAt: datetimeLocalToIso(followUpAt),
      })
    }
    let scheduleError: string | null = null
    if (nextCallEnabled && nextCallAt) {
      try {
        const scheduled =
          nextCallKind === 'meet'
            ? await scheduleLeadMeeting({
                leadId,
                title: `Consultoría ${leadName} - Doscientos`,
                start: datetimeLocalToIso(nextCallAt),
                end: datetimeLocalToIso(addMinutesToDatetimeLocal(nextCallAt, nextMeetDuration)),
                attendeeEmails: leadEmail ? [leadEmail] : undefined,
                withMeet: true,
              })
            : await createReminder({
                leadId,
                title: `Llamar a ${leadName}`,
                actionType: 'call',
                remindAt: datetimeLocalToIso(nextCallAt),
              })
        if (!scheduled.ok) scheduleError = scheduled.error || 'Error inesperado'
        else if ('interactionRecorded' in scheduled) {
          const warning = meetingRecordingWarning(scheduled)
          if (warning)
            sileo.error({ title: 'Reunión creada con incidencias', description: warning })
        }
      } catch (error) {
        scheduleError = error instanceof Error ? error.message : 'Error inesperado'
      }
    }
    if (scheduleError) {
      sileo.error({
        title: 'Llamada registrada, pero no se pudo agendar el seguimiento',
        description: scheduleError,
      })
    }
    const successMessage = res.relatedContactError
      ? `Llamada registrada, pero el contacto no se pudo guardar: ${res.relatedContactError}`
      : res.relatedContactSaved
        ? 'Llamada y contacto relacionado registrados'
        : 'Llamada registrada'
    feedback.setSuccess(successMessage)
    setNotes('')
    setTranscript('')
    setDuration(defaultDurationMinutes?.toString() ?? '')
    setOutcome(defaultOutcome)
    setCallDate(todayIsoLocal())
    setFollowUpEnabled(false)
    setNextCallEnabled(false)
    setNextCallKind('call')
    setNextMeetDuration(DEFAULT_MEETING_DURATION)
    setDifferentContact(false)
    setContactName('')
    setContactRole('')
    setContactPhone('')
    setContactEmail('')
    setSaveContact(false)
    setDigestKey((key) => key + 1)
    router.refresh()
    setOpen(false)
    if (res.showMomTestPrompt) {
      setMomTestValues(res.momTestValues)
      setDigestAfterMomTest(true)
      setMomTestOpen(true)
    } else if (outcome === 'connected') {
      setDigestOpen(true)
    } else if (res.noAnswerStreak === 3) {
      setWhatsappOpen(true)
    }
  }

  async function handleSummarizeNotes() {
    if (!aiEnabled || notes.length <= CALL_NOTES_MAX_LENGTH) return
    setSummarizingNotes(true)
    setSummaryError(null)
    try {
      const res = await fetch('/api/crm/ai/summarize-call-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: notes }),
      })
      const json = (await res.json()) as { text?: string; error?: string }
      if (!res.ok || !json.text) throw new Error(json.error ?? 'No se pudo resumir las notas.')
      setNotes(json.text)
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'No se pudo resumir las notas.')
    } finally {
      setSummarizingNotes(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <QuickActionTile
            icon={<Phone className="size-3.5 text-muted-foreground" />}
            label="Registrar llamada"
          />
        </DialogTrigger>
        <DialogContent className="flex max-h-[90vh] w-full max-w-md flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Registrar llamada</DialogTitle>
            {leadPhone && <DialogDescription>{leadPhone}</DialogDescription>}
          </DialogHeader>
          <form className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" onSubmit={onSubmit}>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`qa-call-outcome-${leadId}`} className="text-xs font-medium">
                  Resultado
                </Label>
                <Select
                  id={`qa-call-outcome-${leadId}`}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as CallOutcome)}
                >
                  <option value="connected">Contactado</option>
                  <option value="no_answer">Sin respuesta</option>
                  <option value="wrong_number">Número erróneo</option>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`qa-call-duration-${leadId}`} className="text-xs font-medium">
                  Duración (min)
                </Label>
                <Input
                  id={`qa-call-duration-${leadId}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={600}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="0"
                />
              </div>
              <CallDateField
                id={`qa-call-date-${leadId}`}
                value={callDate}
                onChange={setCallDate}
              />
            </div>
            {outcome === 'connected' ? (
              <div className="rounded-lg border bg-muted/20 p-3">
                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={differentContact}
                    onChange={(event) => {
                      setDifferentContact(event.target.checked)
                      if (event.target.checked && !contactName) setContactName('')
                    }}
                    className="size-4 accent-primary"
                  />
                  <UserRound className="size-4 text-muted-foreground" />
                  Me atendió otra persona
                </label>
                {differentContact ? (
                  <div className="mt-2 space-y-2 border-t pt-3">
                    <p className="text-xs text-muted-foreground">
                      Si quieres vincular a esta persona al lead, activa Guardar contacto y completa
                      su nombre.
                    </p>
                    <Input
                      value={contactName}
                      onChange={(event) => setContactName(event.target.value)}
                      placeholder="Nombre de la persona"
                      aria-label="Nombre de quien atendió"
                      maxLength={160}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={contactRole}
                        onChange={(event) => setContactRole(event.target.value)}
                        placeholder="Cargo o relación"
                        aria-label="Cargo o relación"
                        maxLength={120}
                      />
                      <Input
                        value={contactPhone}
                        onChange={(event) => setContactPhone(event.target.value)}
                        placeholder="Teléfono"
                        aria-label="Teléfono de contacto"
                        type="tel"
                        inputMode="tel"
                        maxLength={40}
                      />
                    </div>
                    <Input
                      value={contactEmail}
                      onChange={(event) => setContactEmail(event.target.value)}
                      placeholder="Email (opcional)"
                      aria-label="Email del contacto"
                      type="email"
                      inputMode="email"
                      maxLength={254}
                    />
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={saveContact}
                        onChange={(event) => setSaveContact(event.target.checked)}
                        className="size-4 accent-primary"
                      />
                      Guardar como contacto relacionado de este lead
                    </label>
                    {saveContact && !contactName.trim() ? (
                      <p className="text-xs text-muted-foreground">
                        El nombre será obligatorio para guardar el contacto.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`qa-call-notes-${leadId}`} className="text-xs font-medium">
                  Notas{' '}
                  <span className="text-muted-foreground/60">
                    (o transcripción; opcionales si no hubo contacto)
                  </span>
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    setShowImport(!showImport)
                    setImportError(null)
                  }}
                  className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <FileText className="size-3" />
                  Importar desde Meet
                </button>
              </div>
              {showImport && (
                <div className="flex flex-col gap-1.5 rounded-md border bg-muted/30 p-2">
                  <p className="text-xs text-muted-foreground">
                    Pega la URL del documento de notas de Google Meet
                  </p>
                  <div className="flex gap-2">
                    <Input
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      placeholder="https://docs.google.com/document/d/…"
                      className="h-8 text-xs"
                      autoFocus
                    />
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 shrink-0"
                      onClick={handleImportNotes}
                      disabled={importing || !importUrl.trim()}
                    >
                      {importing ? <Loader2 className="size-3 animate-spin" /> : 'Importar'}
                    </Button>
                  </div>
                  {importError && <p className="text-xs text-destructive">{importError}</p>}
                </div>
              )}
              <Textarea
                id={`qa-call-notes-${leadId}`}
                rows={5}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value)
                  setSummaryError(null)
                }}
                placeholder="Puntos clave, próximos pasos…"
              />
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span
                  className={notes.length > CALL_NOTES_MAX_LENGTH ? 'text-destructive' : undefined}
                >
                  {notes.length.toLocaleString('es-ES')} /{' '}
                  {CALL_NOTES_MAX_LENGTH.toLocaleString('es-ES')}
                </span>
                {notes.length > CALL_NOTES_MAX_LENGTH && aiEnabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 text-xs"
                    onClick={handleSummarizeNotes}
                    disabled={summarizingNotes}
                  >
                    {summarizingNotes ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Sparkles className="size-3" />
                    )}
                    {summarizingNotes ? 'Resumiendo…' : 'Resumir con IA'}
                  </Button>
                ) : null}
              </div>
              {notes.length > CALL_NOTES_MAX_LENGTH ? (
                <p className="text-xs text-destructive" role="alert">
                  Las notas superan el límite de 8.000 caracteres.{' '}
                  {aiEnabled
                    ? 'Puedes resumirlas con IA antes de guardar.'
                    : 'Reduce su extensión para poder guardarlas.'}
                </p>
              ) : null}
              {summaryError ? (
                <p className="text-xs text-destructive" role="alert">
                  {summaryError}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`qa-call-transcript-${leadId}`} className="text-xs font-medium">
                Transcripción <span className="text-muted-foreground/60">(opcional)</span>
              </Label>
              <Textarea
                id={`qa-call-transcript-${leadId}`}
                rows={4}
                maxLength={50000}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Pega aquí la transcripción si la tienes…"
                className="font-mono text-xs"
              />
            </div>
            <FollowUpSection
              idPrefix={`qa-call-${leadId}`}
              enabled={followUpEnabled}
              onEnabledChange={setFollowUpEnabled}
              remindAt={followUpAt}
              onRemindAtChange={setFollowUpAt}
            />
            <NextCallSection
              idPrefix={`qa-call-next-${leadId}`}
              enabled={nextCallEnabled}
              onEnabledChange={setNextCallEnabled}
              value={nextCallAt}
              onChange={setNextCallAt}
              kind={nextCallKind}
              onKindChange={setNextCallKind}
              googleEnabled={googleEnabled}
              leadEmail={leadEmail}
              duration={nextMeetDuration}
              onDurationChange={setNextMeetDuration}
            />
            <div className="flex shrink-0 items-center justify-end gap-3">
              <FormFeedback state={feedback.state} pendingLabel="Guardando…" />
              <SubmitButton isPending={feedback.pending}>Registrar</SubmitButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <CallDigestDialog
        leadId={leadId}
        leadName={leadName}
        leadEmail={leadEmail}
        leadPhone={leadPhone}
        leadLanguage={leadLanguage}
        senderName={senderName}
        aiEnabled={aiEnabled}
        open={digestOpen}
        onOpenChange={setDigestOpen}
        draftKey={digestKey}
      />
      <MomTestQuickDialog
        leadId={leadId}
        open={momTestOpen}
        onOpenChange={(nextOpen) => {
          setMomTestOpen(nextOpen)
          if (!nextOpen && digestAfterMomTest) {
            setDigestAfterMomTest(false)
            setDigestOpen(true)
          }
        }}
        initialValues={momTestValues}
      />
      <LastAttemptDialog
        leadId={leadId}
        leadName={leadName}
        leadAlias={leadAlias}
        leadCompany={leadCompany}
        leadEmail={leadEmail}
        leadPhone={leadPhone}
        leadLanguage={leadLanguage}
        senderName={senderName}
        aiEnabled={aiEnabled}
        open={whatsappOpen}
        onOpenChange={setWhatsappOpen}
      />
    </>
  )
}
