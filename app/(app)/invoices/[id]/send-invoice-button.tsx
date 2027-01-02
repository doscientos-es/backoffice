'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doscientos/ui'
import { LoaderCircle as Loader2, Mail } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

import { WhatsAppIcon } from '@/components/icons/whatsapp-icon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { buildInvoiceWhatsAppMessage, buildWhatsAppUrl } from '@/lib/leads/whatsapp'
import { formatDate } from '@/lib/utils'

import { confirmInvoiceExternalDelivery, previewInvoiceEmail, sendInvoiceEmail } from '../actions'

/**
 * Opens a dialog to share the public portal link of an invoice with the client.
 * The team reviews the exact rendered email and its recipient before delivery,
 * can attach the invoice PDF, or hand the link over to WhatsApp instead.
 * Shown only for issued invoices (the server action also re-validates this).
 *
 * The open state can be controlled from a parent (e.g. to pop it up right
 * after issuing the invoice); when `open`/`onOpenChange` are omitted it falls
 * back to managing its own state, triggered by the rendered button.
 */
export function SendInvoiceButton({
  invoiceId,
  defaultEmail,
  defaultPhone,
  lastSentAt = null,
  iconOnly = false,
  hideTrigger = false,
  primary = false,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  invoiceId: string
  defaultEmail?: string | null
  defaultPhone?: string | null
  /** Timestamp of the most recent delivery, used to offer a re-send. */
  lastSentAt?: string | null
  /** Render the trigger as a square icon-only button (no label text). */
  iconOnly?: boolean
  /** Lets another control (such as a row-actions menu) open the dialog. */
  hideTrigger?: boolean
  primary?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const router = useRouter()
  const feedback = useFormFeedback()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const open = controlledOpen ?? uncontrolledOpen
  const [to, setTo] = useState(defaultEmail ?? '')
  const [phone, setPhone] = useState(defaultPhone ?? '')
  const [clientName, setClientName] = useState<string | null>(null)
  const [invoiceNumber, setInvoiceNumber] = useState('—')
  const [message, setMessage] = useState('')
  const [attachPdf, setAttachPdf] = useState(true)
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null)
  const [portalUrl, setPortalUrl] = useState<string | null>(null)
  const [previewMessage, setPreviewMessage] = useState('')
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [sharingWhatsapp, setSharingWhatsapp] = useState(false)
  const [externalDelivery, setExternalDelivery] = useState<{
    channel: 'email' | 'whatsapp'
    recipient: string
  } | null>(null)

  const loadPreview = async () => {
    setLoadingPreview(true)
    const messageForPreview = message.trim()
    const res = await previewInvoiceEmail({
      id: invoiceId,
      message: messageForPreview || undefined,
    })
    if (res.ok) {
      setPreview({ subject: res.subject, html: res.html })
      setPortalUrl(res.portalUrl)
      setClientName(res.clientName)
      setInvoiceNumber(res.invoiceNumber)
      setPreviewMessage(message)
      if (!to.trim() && res.clientEmail) setTo(res.clientEmail)
      if (!phone.trim() && res.clientPhone) setPhone(res.clientPhone)
    } else {
      feedback.setError(res.error)
    }
    setLoadingPreview(false)
  }

  const onOpenChange = (next: boolean) => {
    if (setControlledOpen) setControlledOpen(next)
    else setUncontrolledOpen(next)
    if (next) void loadPreview()
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!preview || previewMessage !== message) {
      feedback.setError('Actualiza la vista previa antes de enviar el email.')
      return
    }
    feedback.setPending()
    const result = await sendInvoiceEmail({
      id: invoiceId,
      to: to.trim() || undefined,
      message: message.trim() || undefined,
      attachPdf,
    })
    if (result.ok) {
      if (result.recorded === false && !result.mocked) {
        feedback.setError('El correo se envió, pero no se pudo registrar. Confirma el envío aquí.')
        setExternalDelivery({ channel: 'email', recipient: to.trim() })
        return
      }
      feedback.setSuccess(result.mocked ? 'Email simulado (sin Resend)' : 'Email enviado')
      onOpenChange(false)
      router.refresh()
    } else {
      feedback.setError(result.error)
    }
  }

  const openWhatsapp = () => {
    const digits = phone.replace(/\D/g, '')
    if (!digits) {
      feedback.setError('Añade un teléfono para compartir por WhatsApp.')
      return
    }
    if (!portalUrl) {
      feedback.setError('Espera a que cargue la vista previa para obtener el enlace.')
      return
    }
    const note = message.trim()
    const text = note
      ? `${note}\n\n${portalUrl}`
      : buildInvoiceWhatsAppMessage(clientName, invoiceNumber, portalUrl)
    window.open(buildWhatsAppUrl(digits, text), '_blank', 'noopener,noreferrer')
    setExternalDelivery({ channel: 'whatsapp', recipient: phone.trim() })
  }

  const openGmail = () => {
    if (!portalUrl || !preview || !to.trim()) return
    const body = [message.trim(), `Puedes consultar la factura ${invoiceNumber} aquí:`, portalUrl]
      .filter(Boolean)
      .join('\n\n')
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: to.trim(),
      su: preview.subject,
      body,
    })
    window.open(`https://mail.google.com/mail/?${params}`, '_blank', 'noopener,noreferrer')
    setExternalDelivery({ channel: 'email', recipient: to.trim() })
  }

  const confirmDelivery = async () => {
    if (!externalDelivery) return
    setSharingWhatsapp(true)
    const result = await confirmInvoiceExternalDelivery({ id: invoiceId, ...externalDelivery })
    setSharingWhatsapp(false)
    if (result.ok) {
      setExternalDelivery(null)
      feedback.setSuccess('Envío registrado')
      onOpenChange(false)
      router.refresh()
    } else {
      feedback.setError(result.error)
    }
  }

  const triggerLabel = lastSentAt ? 'Reenviar al cliente' : 'Enviar al cliente'

  return (
    <>
      {hideTrigger ? null : iconOnly ? (
        <IconButton variant="outline" label={triggerLabel} onClick={() => onOpenChange(true)}>
          <Mail className="h-4 w-4" />
        </IconButton>
      ) : (
        <Button
          variant={primary ? 'default' : 'outline'}
          size={primary ? 'lg' : 'sm'}
          onClick={() => onOpenChange(true)}
          type="button"
        >
          <Mail className="mr-2 h-4 w-4" />
          {triggerLabel}
        </Button>
      )}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Enviar la factura al cliente</DialogTitle>
            <DialogDescription>
              {lastSentAt
                ? `Ya se envió el ${formatDate(lastSentAt)}. Puedes volver a enviarla cuando quieras.`
                : 'Comprueba el destinatario y el contenido exacto que recibirá el cliente.'}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleSubmit}
            className="grid gap-4 lg:grid-cols-[minmax(15rem,0.7fr)_minmax(0,1.3fr)]"
          >
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="invoice-email-to">Email del cliente</Label>
                <Input
                  id="invoice-email-to"
                  type="email"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder={defaultEmail ?? 'cliente@ejemplo.com'}
                  required
                  autoComplete="email"
                  disabled={feedback.pending}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="invoice-email-message">Mensaje adicional (opcional)</Label>
                <Textarea
                  id="invoice-email-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  maxLength={1000}
                  placeholder="Añade una nota personal para el cliente…"
                  disabled={feedback.pending}
                />
                {previewMessage !== message ? (
                  <p className="text-xs text-amber-700">
                    Actualiza la vista previa para incluir el mensaje.
                  </p>
                ) : null}
              </div>
              <label
                htmlFor="invoice-email-attach-pdf"
                className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-muted/50"
              >
                <Checkbox
                  id="invoice-email-attach-pdf"
                  isSelected={attachPdf}
                  onChange={setAttachPdf}
                  isDisabled={feedback.pending}
                />
                <span className="min-w-0">
                  <span className="block text-sm">Adjuntar el PDF de la factura</span>
                  <span className="block text-xs text-muted-foreground">
                    El email siempre incluye el enlace al portal de pago.
                  </span>
                </span>
              </label>
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadPreview()}
                disabled={loadingPreview || feedback.pending}
              >
                {loadingPreview ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Actualizar vista previa
              </Button>
              <div className="flex flex-col gap-1.5 border-t border-border pt-4">
                <Label htmlFor="invoice-whatsapp-phone">Teléfono para WhatsApp</Label>
                <Input
                  id="invoice-whatsapp-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={defaultPhone ?? '+34600000000'}
                  autoComplete="tel"
                  disabled={feedback.pending || sharingWhatsapp}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={openWhatsapp}
                  disabled={!phone.trim() || !portalUrl || feedback.pending || sharingWhatsapp}
                >
                  <WhatsAppIcon className="mr-2" />
                  Abrir WhatsApp
                </Button>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={openGmail}
                disabled={
                  !to.trim() ||
                  !portalUrl ||
                  !preview ||
                  loadingPreview ||
                  feedback.pending ||
                  sharingWhatsapp
                }
              >
                <Mail className="size-4" aria-hidden />
                Abrir Gmail
              </Button>
              {externalDelivery ? (
                <div className="space-y-2 rounded-md border border-primary/25 bg-primary/5 p-3">
                  <p className="text-sm">
                    Confirma cuando hayas enviado la factura a {externalDelivery.recipient}.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={sharingWhatsapp}
                    onClick={() => void confirmDelivery()}
                  >
                    Confirmar envío
                  </Button>
                </div>
              ) : null}
            </div>
            <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
              <div className="border-b bg-background px-4 py-3">
                <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  Asunto
                </p>
                <p className="mt-1 text-sm font-medium">{preview?.subject ?? 'Cargando email…'}</p>
              </div>
              <div className="h-105 bg-white">
                {loadingPreview ? (
                  <div className="flex h-full items-center justify-center text-muted-foreground">
                    <Loader2 className="animate-spin" aria-label="Cargando vista previa" />
                  </div>
                ) : preview ? (
                  <iframe
                    title="Vista previa del email"
                    srcDoc={preview.html}
                    sandbox=""
                    className="h-full w-full border-0"
                  />
                ) : (
                  <p className="p-4 text-sm text-muted-foreground">
                    No se pudo cargar la vista previa.
                  </p>
                )}
              </div>
            </div>
            <DialogFooter className="lg:col-span-2">
              <FormFeedback state={feedback.state} pendingLabel="Enviando…" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={feedback.pending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={
                  feedback.pending || loadingPreview || !preview || previewMessage !== message
                }
              >
                <Mail className="h-4 w-4" aria-hidden />
                {feedback.pending ? 'Enviando…' : 'Enviar email'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
