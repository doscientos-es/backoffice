'use client'

import { SignaturePad, type SignatureValue, signatureToSvg } from '@doscientos/ui/signature-pad'
import { CircleCheck } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Markdown } from '@/components/ui/markdown'
import { Textarea } from '@/components/ui/textarea'
import { HandwrittenSignatureSchema } from '@/lib/proposals/handwritten-signature'

import { PROPOSAL_ACTION_CLASS } from './_components/primitives'
import { FloatingCta } from './_components/respond-controls'
import { SigningDrawer } from './_components/signing-drawer'
import { acceptProposal, rejectProposal, trackSignIntent } from './actions'

type FiscalForm = {
  name: string
  nif: string
  billing_address: string
  contact_person: string
  email: string
  phone: string
}

type SignatureForm = {
  signer_name: string
  signer_role: string
  accepts_terms: boolean
  client_capacity: 'business' | 'consumer' | ''
  consumer_early_start: boolean
}

type ReviewSummary = {
  title: string
  number: string
  total: string
  totalLabel: string
  validUntil?: string
  deposit?: string
  recurringCharges: readonly { label: string; amount: string }[]
  hasPaymentObligation?: boolean
  floatingTotal: string
  floatingTotalLabel: string
}

type Props = {
  token: string
  documentRevision: number
  /** Null preserves the signer choice for proposals issued before capacity was configured. */
  clientCapacity: 'business' | 'consumer' | null
  /** When true, the visitor must provide fiscal data before accepting. */
  needsFiscal: boolean
  /** Best-effort prefill of the fiscal form from lead/client info. */
  fiscalPrefill: FiscalForm
  /** Best-effort prefill from the contact to make the signature step faster. */
  signerPrefill: string
  /** Complete contractual annex that the signer can review before consenting. */
  legalTerms: string
  review?: ReviewSummary
  language?: 'es' | 'ca' | 'en'
}

export function ProposalActions({
  token,
  documentRevision,
  clientCapacity,
  needsFiscal,
  fiscalPrefill,
  signerPrefill,
  legalTerms,
  review,
  language = 'es',
}: Props) {
  const copy =
    language === 'ca'
      ? {
          acceptError: 'Indica el teu nom complet per signar',
          termsError: 'Has d’acceptar les condicions per signar la proposta',
          fiscalError: 'Completa la raó social, el NIF i l’adreça de facturació',
          accepted: 'Proposta signada i acceptada. Gràcies.',
          answered: 'Resposta registrada.',
          signTitle: 'Signatura i acceptació',

          name: 'Nom complet *',
          role: 'Càrrec (opcional)',
          rolePlaceholder: 'Ex. Administrador/a, CEO o apoderat/da',
          drawingLabel: 'Traç de la signatura',
          drawingDescription:
            'Signa amb el dit, un llapis o el ratolí. També pots acceptar sense dibuixar.',
          drawingClear: 'Esborrar signatura',
          drawingEmpty: 'Signa aquí',
          drawingSigned: 'Signatura dibuixada',
          drawingError: 'La signatura és massa complexa. Esborra-la i torna-ho a provar.',
          fiscalIntro:
            'Necessitem les dades fiscals per emetre la factura quan acceptis la proposta.',
          business: 'Raó social *',
          nif: 'NIF *',
          contact: 'Persona de contacte',
          address: 'Adreça de facturació *',
          phone: 'Telèfon',
          declaration:
            'Accepto la proposta, les seves condicions particulars i l’annex contractual.',
          capacity: 'Contractes com a',
          capacityError: 'Indica si contractes com a empresa/professional o com a consumidor.',
          capacityBusiness: 'Empresa o professional',
          capacityConsumer: 'Particular (consumidor)',
          capacityNoticeBusiness:
            'Aquesta proposta és per a una empresa o professional. Si no és correcte, contacta amb nosaltres abans de signar.',
          capacityNoticeConsumer:
            'Aquesta proposta és per a un consumidor. Si no és correcte, contacta amb nosaltres abans de signar.',
          earlyStart:
            'Sol·licito expressament que els serveis comencin durant el termini de desistiment de 14 dies naturals. Si desisteixo, abonaré la part proporcional ja prestada i perdré el dret de desistiment quan el servei s’hagi executat completament.',
          standardStart:
            'Si no ho sol·licites, els treballs començaran un cop passats els 14 dies naturals de desistiment, durant els quals pots desistir sense indicar el motiu.',
          downloadPdf: 'Descarregar la proposta en PDF',
          downloadSigned: 'Descarregar la proposta signada',
          continueAfterSigning: 'Veure els següents passos',
          readTerms: 'Llegir l’annex contractual complet',
          processing: 'En procés…',
          cancel: 'Cancel·lar',
          signAccept: 'Signar i acceptar la proposta',
          annex: 'Annex contractual',
          annexIntro: 'Aquestes són les condicions completes que acceptaràs en signar la proposta.',
          reject: 'Rebutjar la proposta',
          reason: 'Motiu (opcional)',
          improve: 'Explica’ns què podem millorar',
          sending: 'Enviant…',
          confirmReject: 'Confirmar el rebuig',
          response: 'La teva resposta',
          responseIntro:
            'Pots rebutjar-la o signar-la electrònicament. La signatura és definitiva i genera un registre verificable del document acceptat.',
          sign: 'Signar i acceptar',
          signWithPayment: 'Signar amb obligació de pagament',
          reviewTitle: 'Revisa i signa',
          reviewIntro: 'Comprova la proposta abans de signar-la.',
          continueToSign: 'Afegeix la signatura',
          viewProposal: 'Veure proposta',
          validUntil: 'Vàlida fins al',
          deposit: 'Bestreta després de signar',
          priceWithVat: 'Preu amb IVA',
          initialAmount: 'Inicial',
          goBack: 'Torna a la signatura',
          draw: 'Dibuixa la signatura',
          drawIntro: 'Signa amb el dit, un llapis o el ratolí.',
          signerIntro: 'Confirma qui signa la proposta.',
          roleAction: 'Afegeix el càrrec (opcional)',
          backToSigner: 'Torna a les dades',
          consent:
            'En signar, confirmo que puc representar el client i accepto la proposta i l’annex.',
          drawingRequired: 'Dibuixa la signatura o torna per signar amb el teu nom.',
          submitError:
            'No s’ha pogut confirmar la resposta. Revisa l’estat de la proposta abans de tornar-ho a provar.',
        }
      : language === 'en'
        ? {
            acceptError: 'Enter your full name to sign',
            termsError: 'You must accept the terms to sign the proposal',
            fiscalError: 'Complete the company name, tax ID, and billing address',
            accepted: 'Proposal signed and accepted. Thank you.',
            answered: 'Response recorded.',
            signTitle: 'Signature and acceptance',

            name: 'Full name *',
            role: 'Role (optional)',
            rolePlaceholder: 'E.g. Director, CEO, or attorney-in-fact',
            drawingLabel: 'Handwritten signature',
            drawingDescription:
              'Sign with your finger, a stylus, or a mouse. You can also accept without drawing.',
            drawingClear: 'Clear signature',
            drawingEmpty: 'Sign here',
            drawingSigned: 'Signature drawn',
            drawingError: 'The signature is too complex. Clear it and try again.',
            fiscalIntro:
              'We need your tax details to issue the invoice when you accept the proposal.',
            business: 'Company name *',
            nif: 'Tax ID *',
            contact: 'Contact person',
            address: 'Billing address *',
            phone: 'Phone',
            declaration: 'I accept the proposal, its specific terms, and the contractual annex.',
            capacity: 'You are contracting as',
            capacityError:
              'Select whether you are contracting as a business/professional or consumer.',
            capacityBusiness: 'Business or professional',
            capacityConsumer: 'Individual (consumer)',
            capacityNoticeBusiness:
              'This proposal is for a business or professional. If this is incorrect, contact us before signing.',
            capacityNoticeConsumer:
              'This proposal is for a consumer. If this is incorrect, contact us before signing.',
            earlyStart:
              'I expressly request that the services begin during the 14-calendar-day withdrawal period. If I withdraw, I will pay for the proportion already provided, and I will lose the right of withdrawal once the service has been fully performed.',
            standardStart:
              'If you do not request it, work will begin once the 14-calendar-day withdrawal period has ended, during which you may withdraw without giving a reason.',
            downloadPdf: 'Download the proposal as PDF',
            downloadSigned: 'Download the signed proposal',
            continueAfterSigning: 'See next steps',
            readTerms: 'Read the full contractual annex',
            processing: 'Processing…',
            cancel: 'Cancel',
            signAccept: 'Sign and accept proposal',
            annex: 'Contractual annex',
            annexIntro: 'These are the complete terms you will accept by signing the proposal.',
            reject: 'Decline proposal',
            reason: 'Reason (optional)',
            improve: 'Tell us what we could improve',
            sending: 'Sending…',
            confirmReject: 'Confirm decline',
            response: 'Your response',
            responseIntro:
              'You can decline or sign electronically. The signature is final and creates a verifiable record of the accepted document.',
            sign: 'Sign and accept',
            signWithPayment: 'Sign with obligation to pay',
            reviewTitle: 'Review and sign',
            reviewIntro: 'Check the proposal before signing it.',
            continueToSign: 'Add signature',
            viewProposal: 'Back to proposal',
            validUntil: 'Valid until',
            deposit: 'Deposit after signing',
            priceWithVat: 'Price incl. VAT',
            initialAmount: 'Up front',
            goBack: 'Back to signature',
            draw: 'Draw signature',
            drawIntro: 'Sign with your finger, a stylus, or a mouse.',
            signerIntro: 'Confirm who is signing the proposal.',
            roleAction: 'Add a role (optional)',
            backToSigner: 'Back to details',
            consent:
              'By signing, I confirm I can represent the client and accept the proposal and its annex.',
            drawingRequired: 'Draw your signature or go back to sign with your name.',
            submitError:
              'Your response could not be confirmed. Check the proposal status before trying again.',
          }
        : {
            acceptError: 'Indica tu nombre completo para firmar',
            termsError: 'Debes aceptar las condiciones para firmar la propuesta',
            fiscalError: 'Completa razón social, NIF y dirección de facturación',
            accepted: 'Propuesta firmada y aceptada. Gracias.',
            answered: 'Respuesta registrada.',
            signTitle: 'Firma y aceptación',

            name: 'Nombre completo *',
            role: 'Cargo (opcional)',
            rolePlaceholder: 'Ej. Administrador/a, CEO o apoderado/a',
            drawingLabel: 'Firma manuscrita',
            drawingDescription:
              'Firma con el dedo, un lápiz o el ratón. También puedes aceptar sin dibujar.',
            drawingClear: 'Borrar firma',
            drawingEmpty: 'Firma aquí',
            drawingSigned: 'Firma dibujada',
            drawingError: 'La firma es demasiado compleja. Bórrala y vuelve a intentarlo.',
            fiscalIntro:
              'Necesitamos los datos fiscales para emitir la factura al aceptar la propuesta.',
            business: 'Razón social *',
            nif: 'NIF / CIF *',
            contact: 'Persona de contacto',
            address: 'Dirección de facturación *',
            phone: 'Teléfono',
            declaration:
              'Acepto la propuesta, sus condiciones particulares y el anexo contractual.',
            capacity: 'Contratas como',
            capacityError: 'Indica si contratas como empresa/profesional o como consumidor.',
            capacityBusiness: 'Empresa o profesional',
            capacityConsumer: 'Particular (consumidor)',
            capacityNoticeBusiness:
              'Esta propuesta es para una empresa o profesional. Si no es correcto, contacta con nosotros antes de firmar.',
            capacityNoticeConsumer:
              'Esta propuesta es para un consumidor. Si no es correcto, contacta con nosotros antes de firmar.',
            earlyStart:
              'Solicito expresamente que los servicios comiencen durante el plazo de desistimiento de 14 días naturales. Si desisto, abonaré la parte proporcional ya prestada y perderé el derecho de desistimiento cuando el servicio se haya ejecutado completamente.',
            standardStart:
              'Si no lo solicitas, los trabajos comenzarán una vez transcurridos los 14 días naturales de desistimiento, durante los cuales puedes desistir sin indicar el motivo.',
            downloadPdf: 'Descargar la propuesta en PDF',
            downloadSigned: 'Descargar la propuesta firmada',
            continueAfterSigning: 'Ver los siguientes pasos',
            readTerms: 'Leer el anexo contractual completo',
            processing: 'Procesando…',
            cancel: 'Cancelar',
            signAccept: 'Firmar y aceptar propuesta',
            annex: 'Anexo contractual',
            annexIntro: 'Estas son las condiciones completas que aceptarás al firmar la propuesta.',
            reject: 'Rechazar propuesta',
            reason: 'Motivo (opcional)',
            improve: 'Cuéntanos qué podemos mejorar',
            sending: 'Enviando…',
            confirmReject: 'Confirmar rechazo',
            response: 'Tu respuesta',
            responseIntro:
              'Puedes rechazarla o firmarla electrónicamente. La firma es definitiva y genera un registro verificable del documento aceptado.',
            sign: 'Firmar y aceptar',
            signWithPayment: 'Firmar con obligación de pago',
            reviewTitle: 'Revisa y firma',
            reviewIntro: 'Comprueba la propuesta antes de firmarla.',
            continueToSign: 'Añadir firma',
            viewProposal: 'Ver propuesta',
            validUntil: 'Válida hasta',
            deposit: 'Señal después de firmar',
            priceWithVat: 'Precio con IVA',
            initialAmount: 'Inicial',
            goBack: 'Volver a la firma',
            draw: 'Dibujar firma',
            drawIntro: 'Firma con el dedo, un lápiz o el ratón.',
            signerIntro: 'Confirma quién firma la propuesta.',
            roleAction: 'Añadir cargo (opcional)',
            backToSigner: 'Volver a los datos',
            consent:
              'Al firmar, confirmo que puedo representar al cliente y acepto la propuesta y su anexo.',
            drawingRequired: 'Dibuja tu firma o vuelve para firmar con tu nombre.',
            submitError:
              'No se ha podido confirmar la respuesta. Revisa el estado de la propuesta antes de volver a intentarlo.',
          }
  const feedback = useFormFeedback({ successResetMs: 0 })
  const [showReject, setShowReject] = useState(false)
  const [step, setStep] = useState<'review' | 'sign' | 'draw' | 'terms' | null>(null)
  const [beforeTerms, setBeforeTerms] = useState<'sign' | 'draw'>('sign')
  const [signedDrawing, setSignedDrawing] = useState<SignatureValue | null>(null)
  const submitting = useRef(false)
  const acceptedRef = useRef<HTMLParagraphElement>(null)
  const disclosureId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [accepted, setAccepted] = useState(false)
  const [reason, setReason] = useState('')
  const [fiscal, setFiscal] = useState<FiscalForm>(fiscalPrefill)
  const [drawing, setDrawing] = useState<SignatureValue | null>(null)
  const [signature, setSignature] = useState<SignatureForm>({
    signer_name: signerPrefill,
    signer_role: '',
    accepts_terms: false,
    client_capacity: clientCapacity ?? '',
    consumer_early_start: false,
  })

  useEffect(() => {
    if (!accepted) return
    const frame = requestAnimationFrame(() => acceptedRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [accepted])

  const showFieldError = (message: string, selector: string) => {
    feedback.setError(message)
    formRef.current?.querySelector<HTMLElement>(selector)?.focus()
  }

  const validSigner = () => {
    if (!signature.signer_name.trim()) {
      showFieldError(copy.acceptError, '#signer-name')
      return null
    }
    const missingFiscalField = (['name', 'nif', 'billing_address'] as const).find(
      (key) => !fiscal[key].trim(),
    )
    if (needsFiscal && missingFiscalField) {
      showFieldError(copy.fiscalError, `[name="fiscal-${missingFiscalField}"]`)
      return null
    }
    if (!signature.client_capacity) {
      showFieldError(copy.capacityError, 'input[name="client-capacity"]')
      return null
    }
    if (signature.client_capacity === 'consumer' && !signature.accepts_terms) {
      showFieldError(copy.termsError, 'input[name="accepts-terms"]')
      return null
    }
    return signature.client_capacity
  }

  const onAccept = async (mode: 'name' | 'draw') => {
    if (submitting.current || accepted) return
    const capacity = validSigner()
    if (!capacity) return
    const submittedDrawing = mode === 'draw' ? drawing : null
    if (mode === 'draw' && !submittedDrawing) {
      feedback.setError(copy.drawingRequired)
      return
    }
    if (submittedDrawing && !HandwrittenSignatureSchema.safeParse(submittedDrawing).success) {
      feedback.setError(copy.drawingError)
      return
    }
    const fiscalData = needsFiscal
      ? {
          name: fiscal.name.trim(),
          nif: fiscal.nif.trim(),
          billing_address: fiscal.billing_address.trim(),
          contact_person: fiscal.contact_person.trim() || undefined,
          email: fiscal.email.trim() || undefined,
          phone: fiscal.phone.trim() || undefined,
        }
      : undefined
    submitting.current = true
    feedback.setPending()
    try {
      const res = await acceptProposal(
        token,
        {
          signer_name: signature.signer_name.trim(),
          signer_role: signature.signer_role.trim() || undefined,
          accepts_terms: true,
          client_capacity: capacity,
          consumer_early_start: capacity === 'consumer' && signature.consumer_early_start,
          ...(submittedDrawing ? { handwritten_signature: submittedDrawing } : {}),
        },
        fiscalData,
        documentRevision,
        language,
      )
      if (res.ok) {
        setSignedDrawing(submittedDrawing)
        setStep(null)
        setAccepted(true)
      } else feedback.setError(res.error)
    } catch {
      feedback.setError(copy.submitError)
    } finally {
      submitting.current = false
    }
  }

  const onReject = async () => {
    feedback.setPending()
    const res = await rejectProposal(token, reason.trim() || undefined)
    if (res.ok) feedback.setSuccess(copy.answered)
    else feedback.setError(res.error)
  }

  const openAccept = () => {
    setStep(review ? 'review' : 'sign')
    // Lets the team know the lead is about to sign (deduplicated server-side).
    void trackSignIntent(token).catch(() => undefined)
  }

  const patch = (k: keyof FiscalForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFiscal((prev) => ({ ...prev, [k]: e.target.value }))

  if (accepted) {
    return (
      <Card className="border-0 bg-transparent shadow-none ring-0 motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in">
        <CardContent className="flex flex-col gap-4 py-6 text-center">
          <CircleCheck
            className="mx-auto size-7 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          <p ref={acceptedRef} tabIndex={-1} className="font-semibold outline-none" role="status">
            {copy.accepted}
          </p>
          {signedDrawing ? (
            // biome-ignore lint/performance/noImgElement: this is a local vector preview, not a network image
            <img
              src={`data:image/svg+xml,${encodeURIComponent(signatureToSvg(signedDrawing))}`}
              alt=""
              width={160}
              height={64}
              className="mx-auto object-contain dark:invert"
            />
          ) : null}
          <p className="text-sm text-muted-foreground">{signature.signer_name.trim()}</p>
          <a
            href={`/p/proposal/${token}/pdf?lang=${language}`}
            className={`inline-flex justify-center px-5 py-3 ${PROPOSAL_ACTION_CLASS}`}
          >
            {copy.downloadSigned}
          </a>
          <a
            href={`/p/proposal/${token}?lang=${language}`}
            className="text-sm underline underline-offset-4"
          >
            {copy.continueAfterSigning}
          </a>
        </CardContent>
      </Card>
    )
  }

  const reviewFooter = (
    <div className="flex w-full items-center gap-2">
      <Button variant="ghost" className="min-h-11 shrink-0" onClick={() => setStep(null)}>
        {copy.viewProposal}
      </Button>
      <Button
        className={`min-h-11 min-w-0 flex-1 whitespace-normal ${PROPOSAL_ACTION_CLASS}`}
        onClick={() => setStep('sign')}
      >
        {copy.continueToSign}
      </Button>
    </div>
  )
  const showAnnex = (from: 'sign' | 'draw') => {
    setBeforeTerms(from)
    setStep('terms')
  }
  const payableConsumer = signature.client_capacity === 'consumer' && review?.hasPaymentObligation
  const priceDisclosureId = `${disclosureId}-price`
  const drawer = (
    <SigningDrawer
      step={step}
      title={
        step === 'terms'
          ? copy.annex
          : step === 'review'
            ? copy.reviewTitle
            : step === 'draw'
              ? copy.draw
              : copy.signTitle
      }
      description={
        step === 'terms'
          ? copy.annexIntro
          : step === 'review'
            ? copy.reviewIntro
            : step === 'draw'
              ? copy.drawIntro
              : copy.signerIntro
      }
      pending={feedback.pending}
      onClose={() => setStep(null)}
      footer={
        step === 'review' ? (
          reviewFooter
        ) : step === 'terms' ? (
          <Button
            className={`min-h-11 w-full ${PROPOSAL_ACTION_CLASS}`}
            onClick={() => setStep(beforeTerms)}
          >
            {copy.goBack}
          </Button>
        ) : (
          <div className="flex w-full flex-col gap-2">
            {feedback.state.status !== 'idle' ? (
              <FormFeedback
                state={feedback.state}
                pendingLabel={copy.processing}
                className="h-auto min-h-5"
              />
            ) : null}
            {signature.client_capacity === 'business' ? (
              <div id={disclosureId} className="text-xs leading-relaxed text-foreground">
                <p>{copy.consent}</p>
                {step === 'draw' ? (
                  <button
                    type="button"
                    className="underline underline-offset-4"
                    onClick={() => showAnnex('draw')}
                    disabled={feedback.pending}
                  >
                    {copy.readTerms}
                  </button>
                ) : null}
              </div>
            ) : null}
            {payableConsumer && review ? (
              <div
                id={priceDisclosureId}
                className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground"
              >
                <p className="font-semibold">{copy.priceWithVat}</p>
                <dl className="flex flex-wrap gap-x-4 gap-y-1">
                  {[
                    { label: copy.initialAmount, amount: review.total },
                    ...review.recurringCharges,
                  ].map(({ label, amount }) => (
                    <div key={label} className="flex items-baseline gap-1">
                      <dt className="text-muted-foreground">{label}:</dt>
                      <dd className="font-semibold tabular-nums">{amount}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                className="min-h-11 shrink-0"
                onClick={() => setStep(step === 'draw' ? 'sign' : null)}
                disabled={feedback.pending}
              >
                {step === 'draw' ? copy.backToSigner : copy.viewProposal}
              </Button>
              <Button
                type="button"
                onClick={() => void onAccept(step === 'draw' ? 'draw' : 'name')}
                aria-describedby={
                  payableConsumer
                    ? priceDisclosureId
                    : signature.client_capacity === 'business'
                      ? disclosureId
                      : undefined
                }
                aria-label={
                  feedback.pending
                    ? copy.processing
                    : payableConsumer
                      ? copy.signWithPayment
                      : copy.signAccept
                }
                className={`min-h-11 min-w-0 flex-1 whitespace-normal ${PROPOSAL_ACTION_CLASS}`}
                disabled={feedback.pending || (step === 'draw' && !drawing)}
              >
                {feedback.pending
                  ? copy.processing
                  : payableConsumer
                    ? copy.signWithPayment
                    : copy.sign}
              </Button>
            </div>
          </div>
        )
      }
    >
      {step === 'review' && review ? (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground tabular-nums">{review.number}</p>
            <p className="text-xl font-semibold text-foreground">{review.title}</p>
          </div>
          <dl className="divide-y divide-border rounded-xl bg-muted/60 px-4 text-sm">
            <div className="flex items-start justify-between gap-4 py-3">
              <dt>{review.totalLabel}</dt>
              <dd className="text-right font-semibold tabular-nums">{review.total}</dd>
            </div>
            {review.recurringCharges.map(({ label, amount }) => (
              <div key={label} className="flex items-start justify-between gap-4 py-3">
                <dt>
                  {label} · {copy.priceWithVat}
                </dt>
                <dd className="text-right font-semibold tabular-nums">{amount}</dd>
              </div>
            ))}
            {review.validUntil ? (
              <div className="flex items-start justify-between gap-4 py-3">
                <dt>{copy.validUntil}</dt>
                <dd className="text-right">{review.validUntil}</dd>
              </div>
            ) : null}
            {review.deposit ? (
              <div className="flex items-start justify-between gap-4 py-3">
                <dt>{copy.deposit}</dt>
                <dd className="text-right tabular-nums">{review.deposit}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : step === 'terms' ? (
        <div className="space-y-4">
          <Markdown source={legalTerms} className="text-sm leading-relaxed" />
          <a
            href={`/p/proposal/${token}/pdf?lang=${language}`}
            className="text-sm underline underline-offset-4"
          >
            {copy.downloadPdf}
          </a>
        </div>
      ) : step === 'draw' ? (
        <SignaturePad
          value={drawing}
          onChange={setDrawing}
          disabled={feedback.pending}
          label={copy.drawingLabel}
          description={copy.drawingDescription}
          clearLabel={copy.drawingClear}
          emptyLabel={copy.drawingEmpty}
          signedLabel={copy.drawingSigned}
          className={`max-w-[35rem] gap-2 [&_[data-slot=signature-pad-description]]:sr-only [&_[data-slot=signature-pad-surface]]:max-h-[min(34dvh,12rem)] ${
            payableConsumer
              ? '[@media(max-height:430px)]:[&_[data-slot=signature-pad-surface]]:max-h-[max(3rem,calc(100dvh-18rem))]'
              : '[@media(max-height:430px)]:[&_[data-slot=signature-pad-surface]]:max-h-[max(3rem,calc(100dvh-16rem))]'
          }`}
        />
      ) : step === 'sign' ? (
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="signer-name">{copy.name}</Label>
              <Input
                id="signer-name"
                autoComplete="name"
                value={signature.signer_name}
                onChange={(event) =>
                  setSignature((previous) => ({ ...previous, signer_name: event.target.value }))
                }
                disabled={feedback.pending}
                required
              />
            </div>
            <details className="sm:col-span-2">
              <summary className="w-fit cursor-pointer text-sm text-muted-foreground underline underline-offset-4">
                {copy.roleAction}
              </summary>
              <div className="mt-2 flex flex-col gap-1.5">
                <Label htmlFor="signer-role">{copy.role}</Label>
                <Input
                  id="signer-role"
                  autoComplete="organization-title"
                  placeholder={copy.rolePlaceholder}
                  value={signature.signer_role}
                  onChange={(event) =>
                    setSignature((previous) => ({ ...previous, signer_role: event.target.value }))
                  }
                  disabled={feedback.pending}
                />
              </div>
            </details>
          </div>
          {needsFiscal ? (
            <>
              <p className="text-sm text-muted-foreground">{copy.fiscalIntro}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="fiscal-name">{copy.business}</Label>
                  <Input
                    id="fiscal-name"
                    name="fiscal-name"
                    value={fiscal.name}
                    onChange={patch('name')}
                    disabled={feedback.pending}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fiscal-nif">{copy.nif}</Label>
                  <Input
                    id="fiscal-nif"
                    name="fiscal-nif"
                    value={fiscal.nif}
                    onChange={patch('nif')}
                    disabled={feedback.pending}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fiscal-contact">{copy.contact}</Label>
                  <Input
                    id="fiscal-contact"
                    value={fiscal.contact_person}
                    onChange={patch('contact_person')}
                    disabled={feedback.pending}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="fiscal-address">{copy.address}</Label>
                  <Input
                    id="fiscal-address"
                    name="fiscal-billing_address"
                    value={fiscal.billing_address}
                    onChange={patch('billing_address')}
                    disabled={feedback.pending}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fiscal-email">Email</Label>
                  <Input
                    id="fiscal-email"
                    type="email"
                    value={fiscal.email}
                    onChange={patch('email')}
                    disabled={feedback.pending}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fiscal-phone">{copy.phone}</Label>
                  <Input
                    id="fiscal-phone"
                    value={fiscal.phone}
                    onChange={patch('phone')}
                    disabled={feedback.pending}
                  />
                </div>
              </div>
            </>
          ) : null}
          {clientCapacity ? (
            <p className="text-xs text-muted-foreground">
              {clientCapacity === 'business'
                ? copy.capacityNoticeBusiness
                : copy.capacityNoticeConsumer}
            </p>
          ) : (
            <fieldset className="flex flex-col gap-2" disabled={feedback.pending}>
              <legend className="mb-1 text-sm font-medium">{copy.capacity}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['business', copy.capacityBusiness],
                    ['consumer', copy.capacityConsumer],
                  ] as const
                ).map(([value, label]) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-border p-3 text-sm"
                  >
                    <input
                      type="radio"
                      name="client-capacity"
                      value={value}
                      checked={signature.client_capacity === value}
                      onChange={() =>
                        setSignature((previous) => ({ ...previous, client_capacity: value }))
                      }
                      className="size-4 shrink-0"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {signature.client_capacity === 'consumer' ? (
            <>
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={signature.consumer_early_start}
                  onChange={(event) =>
                    setSignature((previous) => ({
                      ...previous,
                      consumer_early_start: event.target.checked,
                    }))
                  }
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{copy.earlyStart}</span>
              </label>
              {!signature.consumer_early_start ? (
                <p className="text-xs text-muted-foreground">{copy.standardStart}</p>
              ) : null}
            </>
          ) : null}
          {signature.client_capacity === 'consumer' ? (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm">
              <input
                type="checkbox"
                name="accepts-terms"
                checked={signature.accepts_terms}
                onChange={(event) =>
                  setSignature((previous) => ({ ...previous, accepts_terms: event.target.checked }))
                }
                disabled={feedback.pending}
                className="mt-0.5 size-4 shrink-0"
              />
              <span>{copy.declaration}</span>
            </label>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              className="min-h-11 text-sm text-muted-foreground underline underline-offset-4"
              onClick={() => showAnnex('sign')}
            >
              {copy.readTerms}
            </button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                if (validSigner()) setStep('draw')
              }}
            >
              {copy.draw}
            </Button>
          </div>
        </form>
      ) : null}
    </SigningDrawer>
  )

  if (showReject) {
    return (
      <Card className="border-0 bg-transparent shadow-none ring-0">
        <CardHeader>
          <CardTitle>{copy.reject}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reason">{copy.reason}</Label>
            <Textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={copy.improve}
              rows={4}
              maxLength={500}
              disabled={feedback.pending}
            />
          </div>
          <div className="flex flex-col gap-2">
            <FormFeedback state={feedback.state} pendingLabel={copy.sending} />
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => setShowReject(false)}
              disabled={feedback.pending}
            >
              {copy.cancel}
            </Button>
            <Button
              className="w-full"
              variant="destructive"
              onClick={() => void onReject()}
              disabled={feedback.pending}
            >
              {feedback.pending ? copy.sending : copy.confirmReject}
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      <Card className="border-0 bg-transparent shadow-none ring-0">
        <CardHeader className="text-center">
          <CardTitle>{copy.response}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-center text-sm text-muted-foreground">{copy.responseIntro}</p>
          <div className="flex flex-col gap-2">
            <Button
              className={`w-full ${PROPOSAL_ACTION_CLASS}`}
              onClick={openAccept}
              aria-haspopup="dialog"
              disabled={feedback.pending}
            >
              {feedback.pending ? copy.processing : review ? copy.reviewTitle : copy.sign}
            </Button>
            <Button
              className="w-full rounded-full"
              variant="ghost"
              onClick={() => setShowReject(true)}
              disabled={feedback.pending}
            >
              {copy.reject}
            </Button>
          </div>
        </CardContent>
      </Card>
      {drawer}
      {review ? (
        <FloatingCta
          total={review.floatingTotal}
          totalLabel={review.floatingTotalLabel}
          cta={copy.reviewTitle}
          onReview={openAccept}
        />
      ) : null}
    </>
  )
}
