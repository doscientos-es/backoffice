'use client'

import { defineTool, type Policy } from '@doscientos/webmcp'
import { WebMCPTools } from '@doscientos/webmcp/react'
import { useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { z } from 'zod'

import type { MemberRole } from '@/lib/auth'
import { authorizeWebMcp } from '@/lib/webmcp/authorize'
import {
  availableSections,
  emptyInput,
  filterHref,
  leadsInput,
  navigateInput,
  projectsInput,
  sections,
  type Section,
  tasksInput,
} from '@/lib/webmcp/pilot'

const navigationOutput = z.strictObject({
  status: z.literal('navigation_requested'),
  section: sections,
  message: z.string().max(120),
})

export function WebMcpPilotTools({
  userId,
  memberRole,
}: {
  userId: string
  memberRole: MemberRole
}) {
  const router = useRouter()
  const policy = useMemo<Policy>(
    () => ({
      authorize: async (_tool, { signal }) =>
        !!(await authorizeWebMcp({ userId })) && !signal.aborted,
    }),
    [userId],
  )
  const tools = useMemo(() => {
    const allowed = availableSections(memberRole)
    const canOpen = (section: Section) => allowed.some(({ href }) => href === section)
    const authorize = async (section: Section | undefined, signal: AbortSignal) => {
      const result = await authorizeWebMcp({ userId, section })
      if (!result || signal.aborted) throw new Error('Not authorized or cancelled.')
      return result
    }
    const navigate = async (section: Section, href: string, signal: AbortSignal) => {
      if (!canOpen(section)) throw new Error('Not authorized.')
      await authorize(section, signal)
      router.push(href)
      return {
        status: 'navigation_requested' as const,
        section,
        message: 'Inspect the visible page after navigation completes.',
      }
    }
    return [
      defineTool({
        name: 'list_sections',
        kind: 'read',
        description: 'List the allowed operational sections in Backoffice. No customer data.',
        input: emptyInput,
        output: z.array(z.strictObject({ href: sections, label: z.string().max(100) })).max(20),
        execute: (_, { signal }) => authorize(undefined, signal),
      }),
      defineTool({
        name: 'open_section',
        kind: 'navigate',
        description: 'Open an allowed operational section in Backoffice without editing records.',
        input: navigateInput,
        output: navigationOutput,
        execute: ({ section }, { signal }) => navigate(section, section, signal),
      }),
      ...(canOpen('/leads')
        ? [
            defineTool({
              name: 'filter_leads',
              kind: 'navigate',
              description:
                'Open the leads list or board with a fresh set of filters. No records are edited.',
              input: leadsInput,
              output: navigationOutput,
              execute: (input, { signal }) =>
                navigate('/leads', filterHref('/leads', input), signal),
            }),
          ]
        : []),
      ...(canOpen('/projects')
        ? [
            defineTool({
              name: 'filter_projects',
              kind: 'navigate',
              description: 'Open projects with a fresh set of filters. No records are edited.',
              input: projectsInput,
              output: navigationOutput,
              execute: (input, { signal }) =>
                navigate('/projects', filterHref('/projects', input), signal),
            }),
          ]
        : []),
      ...(canOpen('/tasks')
        ? [
            defineTool({
              name: 'filter_tasks',
              kind: 'navigate',
              description: 'Open the task list with a fresh set of filters. No records are edited.',
              input: tasksInput,
              output: navigationOutput,
              execute: (input, { signal }) =>
                navigate('/tasks', filterHref('/tasks', input), signal),
            }),
          ]
        : []),
    ]
  }, [router, userId, memberRole])
  return (
    <WebMCPTools tools={tools} policy={policy} enabled sessionKey={`${userId}:${memberRole}`} />
  )
}
