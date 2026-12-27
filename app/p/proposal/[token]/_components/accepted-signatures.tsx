import { formatSignatureDate } from '@/lib/proposals/acceptance-signatures'
import {
  type HandwrittenSignature,
  handwrittenStrokePath,
} from '@/lib/proposals/handwritten-signature'

import { type PortalLanguage, makeTr } from '../_lib/i18n'

type Signer = {
  name: string
  role: string | null
  date: string | null
  drawing: HandwrittenSignature | null
}

export type AcceptedSignaturesData = {
  client: Signer
  provider: Signer | null
  countersigned?: boolean
}

function SignatureCard({
  title,
  signer,
  dateLabel,
  missing,
  language,
}: {
  title: string
  signer: Signer | null
  dateLabel: string
  missing?: string
  language: PortalLanguage
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border px-4 py-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {signer ? (
        <>
          {signer.drawing ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 600 240"
              className="my-2 h-16 w-full max-w-40 text-foreground"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={signer.drawing.strokes.map(handwrittenStrokePath).join(' ')} />
            </svg>
          ) : null}
          <p className="mt-2 text-sm font-medium break-words">{signer.name}</p>
          {signer.role ? (
            <p className="text-sm break-words text-muted-foreground">{signer.role}</p>
          ) : null}
          {signer.date ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {dateLabel}{' '}
              <time dateTime={signer.date}>{formatSignatureDate(signer.date, language)} UTC</time>
            </p>
          ) : null}
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{missing}</p>
      )}
    </div>
  )
}

export function AcceptedSignatures({
  signatures,
  language,
}: {
  signatures: AcceptedSignaturesData
  language: PortalLanguage
}) {
  const tr = makeTr(language)
  return (
    <div className="grid w-full max-w-xl gap-3 sm:grid-cols-2">
      <SignatureCard
        title={tr('Firma de Doscientos', 'Signatura de Doscientos', 'Doscientos signature')}
        signer={signatures.provider}
        dateLabel={
          signatures.countersigned
            ? tr('Contrafirmada el', 'Contrasignada el', 'Countersigned on')
            : tr('Emitida el', 'Emesa el', 'Issued on')
        }
        missing={tr(
          'Esta versión no tiene una firma de Doscientos registrada.',
          'Aquesta versió no té cap signatura de Doscientos registrada.',
          'This version has no recorded Doscientos signature.',
        )}
        language={language}
      />
      <SignatureCard
        title={tr('Firma del cliente', 'Signatura del client', 'Client signature')}
        signer={signatures.client}
        dateLabel={tr('Firmada el', 'Signada el', 'Signed on')}
        language={language}
      />
    </div>
  )
}
