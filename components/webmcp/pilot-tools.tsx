'use client'

import { useWebMCPTool } from '@doscientos/webmcp'
import { useRouter } from 'next/navigation'

import type { MemberRole } from '@/lib/auth'
import { authorizeWebMcp } from '@/lib/webmcp/authorize'
import {
  availableSections,
  emptyInput,
  filterHref,
  leadsInput,
  navigateInput,
  projectsInput,
  type Section,
  tasksInput,
} from '@/lib/webmcp/pilot'

export function WebMcpPilotTools({
  userId,
  memberRole,
}: {
  userId: string
  memberRole: MemberRole
}) {
  const router = useRouter()
  const allowed = availableSections(memberRole)
  const canOpen = (section: Section) => allowed.some(({ href }) => href === section)
  const authorize = async (section?: Section, signal?: AbortSignal) => {
    const result = await authorizeWebMcp({ userId, section })
    if (!result || signal?.aborted) throw new Error('Not authorized or cancelled.')
    return result
  }
  const navigate = async (section: Section, href: string, signal?: AbortSignal) => {
    await authorize(section, signal)
    router.push(href)
    return {
      status: 'navigation_requested',
      section,
      message: 'Inspect the visible page after navigation completes.',
    }
  }
  useWebMCPTool({
    name: 'list_sections',
    description: 'List the allowed operational sections in Backoffice. No customer data.',
    schema: emptyInput,
    readOnly: true,
    execute: (_, signal) => authorize(undefined, signal),
  })
  useWebMCPTool({
    name: 'open_section',
    description: 'Open an allowed operational section in Backoffice without editing records.',
    schema: navigateInput,
    execute: ({ section }, signal) => navigate(section, section, signal),
  })
  useWebMCPTool({
    name: 'filter_leads',
    description: 'Open the leads list or board with a fresh set of filters. No records are edited.',
    schema: leadsInput,
    enabled: canOpen('/leads'),
    execute: (input, signal) => navigate('/leads', filterHref('/leads', input), signal),
  })
  useWebMCPTool({
    name: 'filter_projects',
    description: 'Open projects with a fresh set of filters. No records are edited.',
    schema: projectsInput,
    enabled: canOpen('/projects'),
    execute: (input, signal) => navigate('/projects', filterHref('/projects', input), signal),
  })
  useWebMCPTool({
    name: 'filter_tasks',
    description: 'Open the task list with a fresh set of filters. No records are edited.',
    schema: tasksInput,
    enabled: canOpen('/tasks'),
    execute: (input, signal) => navigate('/tasks', filterHref('/tasks', input), signal),
  })
  return null
}
