import { type PDFFont, LineCapStyle, PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { toBuffer } from 'qrcode'

import {
  type HandwrittenSignature,
  handwrittenStrokePath,
} from '@/lib/proposals/handwritten-signature'

import type { NdaDocument } from './clauses'

export type NdaSignature = {
  name: string
  role?: string | null
  /** Handwritten signature drawn by the signer, if any. */
  drawing?: HandwrittenSignature | null
  signedAt: string
  /** SHA-256 of the signed text. */
  documentHash?: string | null
}

const PAGE = { width: 595.28, height: 841.89, margin: 56 }
const BODY_SIZE = 10.5
const SMALL_SIZE = 8.5
const LINE_HEIGHT = 15
/** The signature pad draws in a 600 × 240 box; we print it at 30%. */
const DRAWING = { scale: 0.3, height: 72 }
const INK = rgb(0.1, 0.1, 0.1)
const MUTED = rgb(0.4, 0.4, 0.4)

/** Standard PDF fonts only cover WinAnsi: strip accents we cannot draw and replace the rest. */
function toDrawable(text: string, font: PDFFont): string {
  const supported = new Set(font.getCharacterSet())
  return Array.from(text)
    .map((char) => {
      if (supported.has(char.codePointAt(0) ?? 0)) return char
      const base = char.normalize('NFD').charAt(0)
      return supported.has(base.codePointAt(0) ?? 0) ? base : '?'
    })
    .join('')
}

/** Date and time in Madrid, the reference zone of the agreement. */
function formatMadrid(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(new Date(iso))
}

/** Splits text into lines that fit `maxWidth` for the given font and size. */
function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of toDrawable(text, font).split('\n')) {
    let current = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word
      if (current && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(current)
        current = word
      } else {
        current = candidate
      }
    }
    lines.push(current)
  }
  return lines
}

export async function renderNdaPdf(
  nda: NdaDocument,
  signature: NdaSignature | null,
  /** Fingerprint of the issued text, shown while the NDA is still unsigned. */
  documentHash?: string | null,
  signingUrl?: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(nda.title)
  pdf.setAuthor('Doscientos')
  pdf.setCreationDate(new Date())
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const maxWidth = PAGE.width - PAGE.margin * 2

  let page = pdf.addPage([PAGE.width, PAGE.height])
  let y = PAGE.height - PAGE.margin

  const ensureSpace = (needed: number) => {
    if (y - needed >= PAGE.margin) return
    page = pdf.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - PAGE.margin
  }

  const drawLines = (lines: string[], font: PDFFont, size: number, color = INK) => {
    for (const line of lines) {
      ensureSpace(LINE_HEIGHT)
      page.drawText(toDrawable(line, font), { x: PAGE.margin, y, size, font, color })
      y -= LINE_HEIGHT
    }
  }

  drawLines(wrapText(nda.title, bold, 16, maxWidth), bold, 16)
  y -= 10
  for (const paragraph of nda.intro) {
    drawLines(wrapText(paragraph, regular, BODY_SIZE, maxWidth), regular, BODY_SIZE)
    y -= 6
  }
  for (const clause of nda.clauses) {
    y -= 6
    ensureSpace(LINE_HEIGHT * 3)
    drawLines(wrapText(clause.title, bold, BODY_SIZE, maxWidth), bold, BODY_SIZE)
    drawLines(wrapText(clause.body, regular, BODY_SIZE, maxWidth), regular, BODY_SIZE)
  }

  // Signature block: one column per party, kept together on a single page.
  y -= 24
  ensureSpace(LINE_HEIGHT * 8 + DRAWING.height)
  const columnWidth = (maxWidth - 24) / 2
  const top = y
  const drawColumn = (
    x: number,
    heading: string,
    rows: string[],
    drawing?: HandwrittenSignature | null,
  ): number => {
    let cursor = top
    page.drawText(heading, { x, y: cursor, size: BODY_SIZE, font: bold, color: INK })
    cursor -= LINE_HEIGHT
    if (drawing) {
      for (const stroke of drawing.strokes) {
        page.drawSvgPath(handwrittenStrokePath(stroke), {
          x,
          y: cursor,
          scale: DRAWING.scale,
          borderColor: INK,
          borderWidth: 1.2,
          borderLineCap: LineCapStyle.Round,
        })
      }
    }
    cursor -= drawing ? DRAWING.height : 0
    for (const row of rows) {
      for (const line of wrapText(row, regular, SMALL_SIZE + 1, columnWidth)) {
        page.drawText(line, { x, y: cursor, size: SMALL_SIZE + 1, font: regular, color: INK })
        cursor -= LINE_HEIGHT - 3
      }
    }
    return cursor
  }
  const withRole = (name: string, role?: string | null) => (role ? `${name}, ${role}` : name)

  const issuer = nda.issuer
  const left = drawColumn(
    PAGE.margin,
    'Por Doscientos',
    issuer
      ? [
          `Firmado electrónicamente por ${withRole(issuer.name, issuer.role)}`,
          `Emitido el ${formatMadrid(issuer.issuedAt)} (Madrid)`,
        ]
      : ['Emitido por Doscientos.'],
    issuer?.drawing,
  )
  const right = drawColumn(
    PAGE.margin + columnWidth + 24,
    'Por la Otra Parte',
    signature
      ? [
          `Firmado electrónicamente por ${withRole(signature.name, signature.role)}`,
          `Fecha y hora: ${formatMadrid(signature.signedAt)} (Madrid)`,
        ]
      : ['Pendiente de firma.'],
    signature?.drawing,
  )
  y = Math.min(left, right) - 10

  const hash = signature?.documentHash ?? documentHash
  if (hash) {
    drawLines(['Huella SHA-256 del texto del acuerdo:'], regular, SMALL_SIZE, MUTED)
    drawLines([hash], regular, SMALL_SIZE, MUTED)
  }

  if (!signature && signingUrl) {
    const qrSize = 100
    y -= 14
    ensureSpace(qrSize + LINE_HEIGHT * 3)
    drawLines(['Revisar y firmar el acuerdo'], bold, BODY_SIZE)
    drawLines(
      ['Escanea el código QR para abrir el acuerdo y firmar en línea.'],
      regular,
      SMALL_SIZE,
    )
    const qr = await pdf.embedPng(
      new Uint8Array(
        await toBuffer(signingUrl, {
          type: 'png',
          width: 300,
          margin: 4,
          errorCorrectionLevel: 'M',
        }),
      ),
    )
    page.drawImage(qr, { x: PAGE.margin, y: y - qrSize, width: qrSize, height: qrSize })
  }

  const pages = pdf.getPages()
  pages.forEach((current, index) => {
    current.drawText(`Página ${index + 1} de ${pages.length}`, {
      x: PAGE.width - PAGE.margin - 62,
      y: PAGE.margin / 2,
      size: SMALL_SIZE,
      font: regular,
      color: MUTED,
    })
  })

  return pdf.save()
}
