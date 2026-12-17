'use server'

import { z } from 'zod'

import { defineAction } from '@/lib/actions/define-action'
import {
  AddWorkLogInput,
  computeHoursFromRange,
  DeleteWorkLogInput,
  UpdateWorkLogInput,
} from '@/lib/schemas/work-log'
import { createServerClient } from '@/lib/supabase/server'

/**
 * Records a manual hours entry for the current user on a project. The
 * `member_id` is taken from the authenticated context, never from input,
 * so a member can only log time under their own name. The duration is given
 * as a time range and `hours` is derived from it.
 */
export const addWorkLog = defineAction({
  name: 'work_logs.add',
  schema: AddWorkLogInput,
  roles: ['owner', 'admin', 'member', 'delivery'],
  revalidate: (_payload, input) => [`/projects/${input.project_id}`],
  handler: async (input, { user }) => {
    const hours =
      input.hours ??
      (input.start_time && input.end_time
        ? computeHoursFromRange(input.start_time, input.end_time)
        : null)
    if (hours === null || hours <= 0) throw new Error('Horas no válidas')

    const supabase = await createServerClient()
    const { error } = await supabase.from('work_logs').insert({
      project_id: input.project_id,
      member_id: user.id,
      work_date: input.work_date,
      start_time: input.start_time || null,
      end_time: input.end_time || null,
      hours,
      note: input.note?.trim() || null,
    })

    if (error) throw new Error(error.message)
  },
})

const SaveGithubWorkEstimatesInput = z.object({
  project_id: z.string().uuid(),
  entries: z
    .array(
      z.object({
        member_id: z.string().uuid(),
        work_date: z.string().date(),
        hours: z.number().positive().max(8),
        note: z.string().max(500),
      }),
    )
    .min(1)
    .max(100),
})

/** Saves the reviewed GitHub estimates. Importing never happens automatically. */
export const saveGithubWorkEstimates = defineAction<
  typeof SaveGithubWorkEstimatesInput,
  { created: number; skipped: number }
>({
  name: 'project_github_work_estimates.save',
  schema: SaveGithubWorkEstimatesInput,
  roles: ['owner', 'admin', 'member', 'delivery'],
  revalidate: (_payload, input) => [`/projects/${input.project_id}`],
  handler: async (input, { user }) => {
    const supabase = await createServerClient()
    const isManager = user.role === 'owner' || user.role === 'admin'
    if (!isManager && input.entries.some((entry) => entry.member_id !== user.id))
      throw new Error('Solo puedes registrar tus propias horas.')

    const memberIds = [...new Set(input.entries.map((entry) => entry.member_id))]
    const { data: members, error: membersError } = await supabase
      .from('team_members')
      .select('id')
      .in('id', memberIds)
      .is('deleted_at', null)
    if (membersError) throw new Error(membersError.message)
    const activeMemberIds = new Set((members ?? []).map((member) => member.id))
    if (memberIds.some((memberId) => !activeMemberIds.has(memberId)))
      throw new Error('Uno de los autores ya no pertenece al equipo.')

    const dates = input.entries.map((entry) => entry.work_date).sort((a, b) => a.localeCompare(b))
    const first = dates[0]
    const last = dates.at(-1)
    if (!first || !last) return { created: 0, skipped: 0 }
    const { data: existing, error: existingError } = await supabase
      .from('work_logs')
      .select('member_id, work_date')
      .eq('project_id', input.project_id)
      .in('member_id', memberIds)
      .gte('work_date', first)
      .lte('work_date', last)
      .is('deleted_at', null)
    if (existingError) throw new Error(existingError.message)
    const loggedDays = new Set(
      (existing ?? []).map((entry) => `${entry.member_id}:${entry.work_date}`),
    )
    const inserted = new Set<string>()
    const rows = input.entries
      .filter((entry) => {
        const key = `${entry.member_id}:${entry.work_date}`
        if (loggedDays.has(key) || inserted.has(key)) return false
        inserted.add(key)
        return true
      })
      .map((entry) => ({
        project_id: input.project_id,
        member_id: entry.member_id,
        work_date: entry.work_date,
        hours: entry.hours,
        note: entry.note.trim(),
      }))

    if (rows.length === 0) return { created: 0, skipped: input.entries.length }
    const { data, error } = await supabase
      .from('project_github_work_estimates')
      .upsert(rows, { onConflict: 'project_id,member_id,work_date', ignoreDuplicates: true })
      .select('member_id')
    if (error?.code === 'PGRST205' || error?.code === '42P01')
      throw new Error('Las estimaciones no están disponibles.')
    if (error) throw error
    const created = data?.length ?? 0
    return { created, skipped: input.entries.length - created }
  },
})

/**
 * Edits an existing work-log entry. When a full range is provided, the hours
 * are recomputed and the range is persisted; otherwise only the note changes.
 */
export const updateWorkLog = defineAction({
  name: 'work_logs.update',
  schema: UpdateWorkLogInput,
  roles: ['owner', 'admin', 'member', 'delivery'],
  revalidate: (_payload, input) => [`/projects/${input.project_id}`],
  handler: async (input) => {
    const supabase = await createServerClient()
    const patch: Record<string, unknown> = { note: input.note?.trim() || null }

    if (input.start_time && input.end_time) {
      const hours = computeHoursFromRange(input.start_time, input.end_time)
      if (hours === null) throw new Error('Rango horario no válido')
      patch.start_time = input.start_time
      patch.end_time = input.end_time
      patch.hours = hours
    }

    const { error } = await supabase.from('work_logs').update(patch).eq('id', input.id)
    if (error) throw new Error(error.message)
  },
})

/**
 * Soft-deletes a work-log entry by stamping `deleted_at`. The select RLS
 * policy and the project query both filter on `deleted_at is null`, so the
 * row disappears after revalidation.
 */
export const deleteWorkLog = defineAction({
  name: 'work_logs.delete',
  schema: DeleteWorkLogInput,
  roles: ['owner', 'admin', 'member', 'delivery'],
  revalidate: (_payload, input) => [`/projects/${input.project_id}`],
  handler: async (input) => {
    const supabase = await createServerClient()
    const { error } = await supabase
      .from('work_logs')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', input.id)

    if (error) throw new Error(error.message)
  },
})
