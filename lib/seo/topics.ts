export const topicLabels = {
  crm: 'CRM y gestión comercial',
  erp: 'ERP y gestión empresarial',
  excel: 'Excel y automatización de hojas',
  automation: 'Automatización de procesos',
  web: 'Desarrollo web',
  integration: 'Integraciones',
  ai: 'Inteligencia artificial',
  software: 'Software a medida',
} as const

export type Topic = keyof typeof topicLabels

export function topicOf(value: string | null | undefined): Topic | null {
  const text = (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  if (/\bcrm\b/.test(text)) return 'crm'
  if (/\berp\b/.test(text)) return 'erp'
  if (/\bexcel\b|hojas de calculo/.test(text)) return 'excel'
  if (/inteligencia artificial|intel.ligencia artificial|\bia\b|\bai\b/.test(text)) return 'ai'
  if (/automatiz|automatitz/.test(text)) return 'automation'
  if (/integraci|connectar|conectar/.test(text)) return 'integration'
  if (/\bweb\b|\bwebsite\b|ecommerce|e-commerce/.test(text)) return 'web'
  if (/software|aplicacion|aplicacio|programari|programa a medida/.test(text)) return 'software'
  return null
}
