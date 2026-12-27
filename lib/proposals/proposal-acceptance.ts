import { createHash } from 'node:crypto'

import type { PortalLanguage } from '@/lib/portal/language'

import type { HandwrittenSignature } from './handwritten-signature'
import { PROPOSAL_LEGAL_TERMS_CA, PROPOSAL_LEGAL_TERMS_EN } from './proposal-legal-translations'

export const PROPOSAL_ACCEPTANCE_VERSION = 'doscientos-proposal-acceptance-v6'

export const DEFAULT_PROPOSAL_LEGAL_TERMS = `1. **Contrato, partes y alcance.** La aceptación electrónica de esta propuesta, junto con sus anexos y condiciones particulares, formaliza el encargo entre Doscientos y el Cliente identificados en ella. Quien firma declara disponer de facultades suficientes para representar al Cliente. Solo están incluidos los trabajos y entregables descritos expresamente; cualquier cambio requerirá aceptación previa por escrito y, cuando proceda, presupuesto adicional.

2. **Vigencia, prelación y modificaciones.** La propuesta podrá aceptarse hasta la fecha de validez indicada. En caso de contradicción, prevalecerán por este orden: las condiciones particulares de la propuesta, sus anexos, estas condiciones generales y, por último, cualquier comunicación previa. Las modificaciones, aprobaciones, renuncias o ampliaciones de alcance solo serán válidas si constan por escrito en un canal de comunicación acordado.

3. **Precio, facturación y vencimientos.** Los importes, impuestos y calendario de pago son los indicados en esta propuesta. El Cliente abonará cada plazo en la fecha o al cumplirse el hito previsto. Si un plazo no tuviera fecha concreta, vencerá a los 30 días naturales de la recepción de la factura, salvo que una norma imperativa establezca otro cómputo. Entre empresas, ningún aplazamiento podrá superar el máximo legal aplicable.

4. **Mora, suspensión y resolución.** Desde el día siguiente al vencimiento, los importes impagados devengarán los intereses de demora y la compensación por costes de cobro previstos por la normativa aplicable; en operaciones comerciales, se aplicará la Ley 3/2004. Doscientos podrá, previo aviso escrito, suspender los trabajos, accesos, soporte y entregas mientras haya importes vencidos; los plazos se ampliarán en la misma medida. Si el impago persiste tras un requerimiento escrito que conceda un plazo razonable de subsanación, Doscientos podrá resolver el encargo y exigir los importes vencidos, el trabajo realizado y los compromisos no cancelables asumidos frente a terceros.

5. **Colaboración y control de cambios.** El Cliente facilitará en plazo los accesos, contenidos, decisiones y validaciones necesarios, y garantiza que dispone de los derechos necesarios sobre lo que entregue a Doscientos. Los plazos podrán ajustarse de forma proporcional ante retrasos, dependencias o decisiones imputables al Cliente o a terceros. Las solicitudes fuera de alcance se analizarán en coste, impacto y calendario antes de iniciarse.

6. **Entrega, correcciones y validación.** Doscientos comunicará la disponibilidad de cada entregable. El Cliente profesional deberá revisarlo frente a los criterios de aceptación pactados y comunicar por escrito, con detalle suficiente, las no conformidades verificables en un máximo de 10 días hábiles; dicho proceso no excederá de 30 días naturales. Doscientos corregirá las no conformidades reproducibles que se deban a un incumplimiento del alcance pactado. Las observaciones ajenas al alcance, los cambios de preferencia o la decisión de no utilizar el entregable no constituyen una no conformidad ni suspenden el pago. La puesta en producción o uso efectivo del entregable supondrá su aceptación. Los derechos imperativos de consumidores y usuarios no quedan limitados por esta cláusula.

7. **Soporte, disponibilidad y terceros.** Salvo que la propuesta establezca expresamente un servicio de mantenimiento o nivel de servicio, la entrega no incluye soporte continuado, evolución, alojamiento, copias de seguridad ni disponibilidad garantizada. Los servicios, licencias, plataformas, APIs y materiales de terceros se sujetan a sus propios términos, disponibilidad y precios; Doscientos no responde de cambios, interrupciones o retiradas imputables a dichos terceros, sin perjuicio de colaborar razonablemente en su diagnóstico.

8. **Cancelación por el Cliente.** El Cliente podrá solicitar la terminación anticipada por escrito. En ese caso se liquidarán el trabajo efectivamente realizado y documentado hasta la fecha, los gastos de terceros no cancelables y los costes razonables e inevitables de recursos ya reservados que no puedan reasignarse. Los importes ya pagados se imputarán a esa liquidación y se devolverá cualquier exceso que resulte a favor del Cliente. Tras una entrega conforme, la decisión posterior de no continuar, no publicar o no utilizar el trabajo no libera al Cliente del pago de los importes devengados.

9. **Código fuente y propiedad intelectual.** Una vez abonado íntegramente el precio, el código fuente creado específicamente para este proyecto y los derechos de explotación necesarios sobre dichos desarrollos —reproducción, distribución, comunicación pública y transformación— corresponderán al Cliente para cualquier territorio y durante el máximo plazo legal. Doscientos conserva la titularidad de sus herramientas, bibliotecas, plantillas, componentes genéricos, metodologías, conocimientos previos y mejoras reutilizables, y podrá utilizar y adaptar ese know-how abstracto en otros proyectos, sin reutilizar el código fuente específico del Cliente ni revelar su información confidencial. Los componentes de terceros se regirán por sus propias licencias.

10. **Confidencialidad, datos y evidencia de firma.** Cada parte protegerá la información confidencial de la otra y solo la usará para ejecutar este encargo. Si Doscientos trata datos personales por cuenta del Cliente, las partes formalizarán, cuando sea exigible, el correspondiente acuerdo de encargo de tratamiento antes de dicho acceso. Doscientos tratará los datos de contacto y la evidencia de aceptación como responsable para gestionar la relación contractual, acreditar el consentimiento y atender obligaciones legales, durante la relación y los plazos de conservación o prescripción aplicables.

11. **Subcontratación.** Doscientos podrá recurrir a profesionales o proveedores cualificados para ejecutar el encargo, permaneciendo responsable de la coordinación de sus prestaciones y exigiéndoles obligaciones de confidencialidad y protección de datos acordes con el servicio.

12. **Fuerza mayor.** Ninguna parte responderá por retrasos o incumplimientos causados por hechos fuera de su control razonable, incluidos fallos generales de proveedores, ciberincidentes no imputables, conflictos laborales, desastres naturales o actuaciones de autoridades. La parte afectada avisará sin demora razonable y ambas cooperarán para reducir el impacto; si la situación se prolonga de forma sustancial, cualquiera podrá resolver las prestaciones pendientes sin perjuicio de los importes ya devengados.

13. **Casos de éxito y demostraciones.** Salvo pacto escrito distinto, el Cliente autoriza a Doscientos a describir la colaboración como caso de éxito y a mostrar los entregables ya hechos públicos, su denominación, marcas y logotipos, exclusivamente para acreditar su experiencia profesional. Doscientos también podrá crear y publicar demostraciones del producto o del trabajo realizado, incluso en Instagram y otras redes sociales, siempre que utilicen datos ficticios y no revelen información confidencial, datos personales ni métricas no públicas. Doscientos atenderá las objeciones razonables y justificadas del Cliente cuando exista un riesgo legítimo para su seguridad, sus secretos empresariales o el cumplimiento normativo.

14. **Responsabilidad.** Salvo norma imperativa aplicable, dolo, culpa grave o responsabilidad que legalmente no pueda excluirse, la responsabilidad total de Doscientos se limitará al importe efectivamente abonado por el Cliente por el servicio que origine la reclamación. En relaciones entre empresas, Doscientos no responderá por lucro cesante, pérdida de negocio, pérdida de datos, daños indirectos o perjuicios consecuenciales que no fueran previsibles de forma razonable al contratar.

15. **Comunicaciones, cesión y separabilidad.** Las comunicaciones operativas y las notificaciones se realizarán por los correos electrónicos y canales indicados en la propuesta o posteriormente acordados por escrito. El Cliente no podrá ceder el encargo sin autorización previa de Doscientos; Doscientos podrá cederlo a una entidad sucesora o vinculada que asuma estas obligaciones, informando al Cliente cuando resulte exigible. La nulidad de una cláusula no afectará a las restantes, que conservarán su eficacia. La tolerancia o falta de ejercicio de un derecho no supone renuncia a él.

16. **Ley aplicable y consumidores.** Para relaciones entre empresas, las partes se someten a la legislación española y a los juzgados y tribunales de Barcelona. Si el Cliente actúa como consumidor, se aplicarán la información precontractual, derechos de desistimiento, garantías y fueros imperativos que correspondan; cualquier inicio anticipado de servicios o contenido digital requerirá las solicitudes y consentimientos expresos legalmente exigibles.

17. **Servicios recurrentes, facturación anual y actualización.** Las cuotas recurrentes se facturarán según la cadencia indicada en la propuesta. Esta regla de facturación anual, el anclaje al 1 de enero y el prorrateo de la primera cuota solo se aplican cuando la cadencia contratada sea anual. En ese caso, el periodo completo se facturará cada 1 de enero; si el servicio comienza durante el año, la primera cuota se calculará automáticamente de forma proporcional al periodo restante hasta el 31 de diciembre, y después se aplicará la cuota anual completa. Las cuotas anuales se actualizarán cada 1 de enero conforme a la variación interanual positiva del IPC general publicada por el INE, comunicando el porcentaje y el importe resultante antes de la renovación, sin perjuicio de los límites y derechos imperativos que resulten aplicables.`

const PROPOSAL_ACCEPTANCE_CONSENT =
  'Declaro que tengo capacidad suficiente para representar al Cliente y acepto íntegramente la propuesta, sus condiciones particulares y el anexo contractual.'

const PROPOSAL_CONSUMER_EARLY_START_CONSENT =
  'Actúo como consumidor y solicito expresamente que los servicios comiencen durante el plazo de desistimiento de 14 días naturales. Reconozco que, si desisto, abonaré la parte proporcional ya prestada y que perderé el derecho de desistimiento cuando el servicio se haya ejecutado completamente.'

const PROPOSAL_CONSUMER_STANDARD_START =
  'Actúo como consumidor y no solicito el inicio anticipado: los servicios comenzarán una vez transcurrido el plazo de desistimiento de 14 días naturales, durante el cual puedo desistir sin indicar el motivo.'

type ProposalClientCapacity = 'business' | 'consumer'

export type ProposalAcceptanceContract = {
  client_capacity: ProposalClientCapacity
  consumer_early_start_requested: boolean
}

export type ProposalAcceptanceParty = {
  name: string | null
  nif: string | null
  address: string | null
}

/** Full declaration text the signer consented to, stored with the acceptance evidence. */
export function proposalAcceptanceConsentText(contract: ProposalAcceptanceContract): string {
  const declarations = [PROPOSAL_ACCEPTANCE_CONSENT]
  if (contract.client_capacity === 'consumer') {
    declarations.push(
      contract.consumer_early_start_requested
        ? PROPOSAL_CONSUMER_EARLY_START_CONSENT
        : PROPOSAL_CONSUMER_STANDARD_START,
    )
  }
  return declarations.join(' ')
}

type ProposalAcceptanceSource = Record<string, unknown>

type ProposalAcceptanceItem = {
  id: string
  description: string
  quantity: number
  unit_price: number
  vat_rate: number
  subtotal: number
  billing_cycle: string | null
  discount_percent?: number | null
  discount_reason?: string | null
}

const DEFAULT_LEGAL_TERMS_BY_LANGUAGE = {
  es: DEFAULT_PROPOSAL_LEGAL_TERMS,
  ca: PROPOSAL_LEGAL_TERMS_CA,
  en: PROPOSAL_LEGAL_TERMS_EN,
} satisfies Record<PortalLanguage, string>

function resolveStandardProposalLegalTerms(
  legalTerms: string | null | undefined,
  language: PortalLanguage,
): string {
  const stored = legalTerms?.trim()
  // Existing proposals store a copy of the Spanish default. Never substitute
  // a custom annex or an older, materially different standard template.
  if (!stored || stored.replace(/\r\n/g, '\n') === DEFAULT_PROPOSAL_LEGAL_TERMS) {
    return DEFAULT_LEGAL_TERMS_BY_LANGUAGE[language]
  }
  return stored
}

export function effectiveProposalTerms(
  terms: string | null,
  legalTerms?: string | null,
  language?: PortalLanguage,
): string {
  const particularTerms = terms?.trim()
  const generalTerms = language
    ? resolveStandardProposalLegalTerms(legalTerms, language)
    : legalTerms?.trim() || DEFAULT_PROPOSAL_LEGAL_TERMS
  return particularTerms ? `${particularTerms}\n\n${generalTerms}` : generalTerms
}

/** Creates a deterministic, self-contained record of the document accepted by the client. */
export function proposalAcceptanceSnapshot(
  proposal: ProposalAcceptanceSource,
  items: ProposalAcceptanceItem[],
  fiscalData: unknown,
  parties: { provider: ProposalAcceptanceParty; client: ProposalAcceptanceParty } | null = null,
  contract: ProposalAcceptanceContract | null = null,
  handwrittenSignature?: HandwrittenSignature,
  annexLanguage?: PortalLanguage,
) {
  return {
    version: PROPOSAL_ACCEPTANCE_VERSION,
    parties,
    contract,
    ...(handwrittenSignature ? { handwritten_signature: handwrittenSignature } : {}),
    ...(proposal.provider_signature ? { provider_signature: proposal.provider_signature } : {}),
    ...(proposal.provider_signature && typeof proposal.sent_at === 'string'
      ? { provider_issued_at: proposal.sent_at }
      : {}),
    proposal: {
      id: proposal.id ?? null,
      number: proposal.number ?? null,
      title: proposal.title ?? null,
      currency: proposal.currency ?? 'EUR',
      subtotal: proposal.subtotal ?? null,
      tax_amount: proposal.tax_amount ?? null,
      total: proposal.total ?? null,
      valid_until: proposal.valid_until ?? null,
      context_markdown: proposal.context_markdown ?? null,
      problems: proposal.problems ?? null,
      solutions: proposal.solutions ?? null,
      scope_modules: proposal.scope_modules ?? null,
      ...(Array.isArray(proposal.timeline) && proposal.timeline.length > 0
        ? { timeline: proposal.timeline }
        : {}),
      deliverables: proposal.deliverables ?? null,
      acceptance_criteria: proposal.acceptance_criteria ?? null,
      // Preserve legacy document hashes when this optional section is absent.
      ...(typeof proposal.development_approach === 'string' && proposal.development_approach.trim()
        ? { development_approach: proposal.development_approach }
        : {}),
      payment_schedule: proposal.payment_schedule ?? null,
      payment_plan: proposal.payment_plan ?? null,
      payment_terms: proposal.payment_terms ?? null,
      change_management_terms: proposal.change_management_terms ?? null,
      maintenance_options: proposal.maintenance_options ?? null,
      maintenance_selected_plan_id: null,
      terms: proposal.terms ?? null,
      legal_terms: annexLanguage
        ? resolveStandardProposalLegalTerms(proposal.legal_terms as string | null, annexLanguage)
        : ((proposal.legal_terms as string | null) ?? DEFAULT_PROPOSAL_LEGAL_TERMS),
      notes: proposal.notes ?? null,
      // Only present when a whole-proposal discount exists, so snapshots (and
      // their hashes) of undiscounted proposals stay unchanged.
      ...(proposal.discount_type && proposal.discount_type !== 'none'
        ? {
            discount_type: proposal.discount_type,
            discount_value: proposal.discount_value ?? 0,
            discount_reason: proposal.discount_reason ?? null,
          }
        : {}),
      items,
    },
    fiscal_data: fiscalData ?? null,
  }
}

export function proposalAcceptanceHash(snapshot: unknown): string {
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
}
