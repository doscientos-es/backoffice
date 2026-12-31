import { z } from 'zod'

import type { MemberRole } from '@/lib/auth'
import { SELECTABLE_LEAD_STATUSES } from '@/lib/leads/pipeline'
import { visibleNavigationGroups } from '@/lib/navigation/navigation'
import { PROJECT_STATUS, TASK_PRIORITY, TASK_STATUS } from '@/lib/status'

// Deliberately limited to operational pages. No finance, vault or settings.
export const sections = z.enum([
  '/inicio',
  '/leads',
  '/projects',
  '/tasks',
  '/proposals',
  '/calendar',
])
export type Section = z.infer<typeof sections>

export function availableSections(role: MemberRole) {
  return visibleNavigationGroups(role)
    .flatMap((group) => group.items)
    .flatMap(({ href, label }) => {
      const section = sections.safeParse(href)
      return section.success ? [{ href: section.data, label }] : []
    })
}

export const emptyInput = z.strictObject({})
export const navigateInput = z.strictObject({
  section: sections.describe('Destination path from list_sections'),
})
const search = z.string().trim().min(1).max(120).describe('Text to search in this list').optional()
const view = z.enum(['board', 'list']).describe('Display as board or list').optional()
export const leadsInput = z.strictObject({
  q: search,
  status: z.enum(SELECTABLE_LEAD_STATUSES).describe('Lead pipeline status').optional(),
  attention: z.enum(['stale', 'unassigned', 'urgent']).describe('Attention filter').optional(),
  view,
})
export const projectsInput = z.strictObject({
  q: search,
  status: z.enum(Object.keys(PROJECT_STATUS)).describe('Project status').optional(),
})
export const tasksInput = z.strictObject({
  q: search,
  status: z.enum(Object.keys(TASK_STATUS)).describe('Task status (list view)').optional(),
  priority: z.enum(Object.keys(TASK_PRIORITY)).describe('Task priority').optional(),
  blocked: z.boolean().describe('Only blocked tasks when true').optional(),
})

// Fresh filter view, rather than inheriting hidden filters from another request.
export function filterHref(
  section: '/leads' | '/projects' | '/tasks',
  input: Record<string, unknown>,
) {
  const params = new URLSearchParams()
  if (section !== '/projects') params.set('view', 'list')
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') params.set(key, value)
    if (key === 'blocked' && value === true) params.set(key, 'yes')
  }
  return `${section}${params.size ? `?${params}` : ''}`
}
