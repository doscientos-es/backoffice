import type { ConversionEventRow } from './queries'

const details = new Map(
  Object.entries({
    name: 'Nombre',
    phone: 'Teléfono',
    email: 'Email',
    company: 'Empresa',
    message: 'Consulta',
    cases: 'Proyectos',
    services: 'Servicios',
    method: 'Equipo',
    'open-source': 'Herramientas',
    faq: 'Preguntas frecuentes',
    precio: 'Precio',
    procesos: 'Procesos',
    mobile: 'Móvil',
    desktop: 'Escritorio',
    menu: 'Menú',
    hero: 'Portada',
    content: 'Contenido',
    footer: 'Pie de página',
    both: 'Reserva',
    network: 'Conexión',
  }),
)

// Never dump the public endpoint's arbitrary payload into the CRM.
export function describeEvent(
  event: Pick<ConversionEventRow, 'payload' | 'utm_term' | 'utm_content' | 'landing_ref'>,
) {
  const data = event.payload ?? {}
  const label = (v: unknown) => (typeof v === 'string' ? details.get(v) : undefined)
  const target =
    typeof data.target === 'string' && /^\/[a-z0-9/-]{0,180}$/i.test(data.target)
      ? data.target
      : label(data.target)
  const status =
    typeof data.reason === 'string' && /^[45]\d{2}$/.test(data.reason)
      ? 'HTTP ' + data.reason
      : label(data.reason)
  return [
    label(data.device),
    label(data.placement),
    target,
    label(data.channel),
    label(data.field),
    status,
    event.landing_ref && 'Acceso · ' + event.landing_ref,
    event.utm_term && 'Término de campaña · ' + event.utm_term,
    event.utm_content && 'Anuncio · ' + event.utm_content,
  ]
    .filter(Boolean)
    .join(' · ')
}
