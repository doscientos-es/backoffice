import { z } from 'zod'

import { GOOGLE_SCOPES, googleFetch } from '@/lib/google/client'

const gmail = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const maxBytes = 15_000_000
const mimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const
type MimeType = (typeof mimeTypes)[number]

export const ChatInvoiceFile = z.object({
  download_url: z.string().url().max(8000),
  file_id: z.string().min(1).max(256),
  mime_type: z.string().max(100).optional(),
  file_name: z.string().max(255).optional(),
})

const gmailMessageId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
export const GmailInvoiceFile = z.object({
  messageId: gmailMessageId,
  partId: z.string().regex(/^[\d.]{0,80}$/),
})

export const InvoiceSource = z
  .object({ file: ChatInvoiceFile.optional(), gmail: GmailInvoiceFile.optional() })
  .refine((value) => Boolean(value.file) !== Boolean(value.gmail), 'Indica un solo justificante')

type GmailPart = {
  partId?: string
  filename?: string
  mimeType?: string
  body?: { attachmentId?: string; size?: number; data?: string }
  parts?: GmailPart[]
}

type GmailMessage = {
  id: string
  internalDate?: string
  payload?: GmailPart & { headers?: { name?: string; value?: string }[] }
}

export class InvoiceDocumentError extends Error {}

function isSupportedMimeType(value: string | undefined): value is MimeType {
  return mimeTypes.some((type) => type === value)
}

function attachments(part?: GmailPart): GmailPart[] {
  if (!part) return []
  const children = part.parts?.flatMap(attachments) ?? []
  if (part.filename && isSupportedMimeType(part.mimeType) && typeof part.partId === 'string') {
    children.push(part)
  }
  return children
}

function getMessage(mailbox: string, id: string) {
  return googleFetch<GmailMessage>(mailbox, [GOOGLE_SCOPES.gmail], `${gmail}/${id}?format=full`)
}

export async function searchGmailInvoiceFiles(mailbox: string, query: string, limit: number) {
  const url = new URL(gmail)
  url.searchParams.set('q', `has:attachment -in:trash -in:spam -in:sent ${query}`)
  url.searchParams.set('maxResults', String(limit))
  const { messages = [], nextPageToken } = await googleFetch<{
    messages?: { id: string }[]
    nextPageToken?: string
  }>(mailbox, [GOOGLE_SCOPES.gmail], url.href)
  const results = await Promise.all(messages.map(({ id }) => getMessage(mailbox, id)))
  return {
    items: results.flatMap((message) => {
      const getHeader = (name: string) =>
        message.payload?.headers?.find((header) => header.name?.toLowerCase() === name)?.value
      return attachments(message.payload).map((part) => ({
        gmail: { messageId: message.id, partId: part.partId },
        subject: getHeader('subject')?.slice(0, 250),
        from: getHeader('from')?.slice(0, 250),
        receivedAt: Number(message.internalDate) || null,
        filename: part.filename,
        sizeBytes: part.body?.size,
      }))
    }),
    hasMore: Boolean(nextPageToken),
  }
}

async function downloadChatFile(reference: z.infer<typeof ChatInvoiceFile>) {
  const url = new URL(reference.download_url)
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'files.oaiusercontent.com' ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new InvoiceDocumentError(
      'Adjunta el PDF o la foto a este chat para poder leer el original.',
    )
  }
  const response = await fetch(url, {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  if (!response?.ok || !response.body) {
    throw new InvoiceDocumentError('No se pudo leer el adjunto. Vuelve a adjuntarlo al chat.')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    size += chunk.value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new InvoiceDocumentError('El justificante supera el límite de 15 MB.')
    }
    chunks.push(chunk.value)
  }
  return { bytes: Buffer.concat(chunks, size), filename: reference.file_name }
}

async function downloadGmailFile(mailbox: string, reference: z.infer<typeof GmailInvoiceFile>) {
  const message = await getMessage(mailbox, reference.messageId)
  const part = attachments(message.payload).find((item) => item.partId === reference.partId)
  if (!part?.body?.size) throw new InvoiceDocumentError('Adjunto de Gmail no encontrado.')
  if (part.body.size > maxBytes) throw new InvoiceDocumentError('El justificante supera los 15 MB.')
  const body = part.body.attachmentId
    ? await googleFetch<{ data: string }>(
        mailbox,
        [GOOGLE_SCOPES.gmail],
        `${gmail}/${reference.messageId}/attachments/${encodeURIComponent(part.body.attachmentId)}`,
      )
    : part.body
  if (!body.data || body.data.length > Math.ceil(maxBytes / 3) * 4) {
    throw new InvoiceDocumentError('No se pudo descargar el justificante de Gmail.')
  }
  return { bytes: Buffer.from(body.data, 'base64url'), filename: part.filename }
}

export async function readInvoiceDocument(source: z.infer<typeof InvoiceSource>, mailbox: string) {
  const download = source.file
    ? await downloadChatFile(source.file)
    : await downloadGmailFile(mailbox, source.gmail!)
  const { bytes } = download
  const mimeType =
    bytes.subarray(0, 5).toString() === '%PDF-'
      ? 'application/pdf'
      : bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        ? 'image/png'
        : bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
          ? 'image/jpeg'
          : null
  if (!mimeType || bytes.length > maxBytes) {
    throw new InvoiceDocumentError('El justificante debe ser un PDF, PNG o JPEG de hasta 15 MB.')
  }
  const fallback =
    mimeType === 'application/pdf' ? 'factura.pdf' : `factura.${mimeType.split('/')[1]}`
  const filename = download.filename?.trim().slice(0, 200) || fallback
  return { bytes: new Uint8Array(bytes).buffer, filename, mimeType }
}
