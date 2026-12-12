// @vitest-environment node
import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

const projectId = '8308264a-bd8f-43e7-8682-66ee492fdac7'
const otherProject = '00000000-0000-4000-8000-000000000001'
const taskId = (id: number) => `00000000-0000-4000-8000-0000000000${id.toString().padStart(2, '0')}`
const reference = (key: string, separator = '\u2014') =>
  `Jira: ${key} ${separator} https://doscientos.atlassian.net/browse/${key}`

it('updates only one active linked task, rejects old/repeated deliveries and keeps the customer data intact', async () => {
  const db = new PGlite()
  try {
    await db.exec(
      [
        'create role anon;',
        'create role authenticated;',
        'create role service_role bypassrls;',
        'create table projects (id uuid primary key, deleted_at timestamptz);',
        "create table tasks (id uuid primary key, project_id uuid references projects, kind text not null default 'task',",
        "description text, status text not null default 'todo', started_at timestamptz, completed_at timestamptz,",
        "deleted_at timestamptz, is_client_visible boolean not null default false, client_summary text not null default 'Seguiment');",
        'create table activity_log (entity_type text, entity_id uuid, action text, details jsonb);',
        'grant select on projects to service_role;',
        'grant select, update on tasks to service_role;',
        'grant insert on activity_log to service_role;',
      ].join('\n'),
    )
    await db.exec(
      await readFile(
        new URL(
          '../../supabase/migrations/20261212110404_sarda_jira_task_status.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.query('insert into projects(id) values ($1), ($2)', [projectId, otherProject])

    const insert = (data: {
      id: number
      project?: string
      text: string
      kind?: string
      deleted?: boolean
    }) =>
      db.query(
        'insert into tasks (id, project_id, description, kind, deleted_at) values ($1, $2, $3, $4, case when $5::boolean then now() else null end)',
        [
          taskId(data.id),
          data.project ?? projectId,
          data.text,
          data.kind ?? 'task',
          data.deleted ?? false,
        ],
      )
    await insert({ id: 2, text: `Seguiment\r\n${reference('DEV-181')}` })
    await insert({ id: 3, project: otherProject, text: reference('DEV-181') })
    await insert({ id: 4, text: reference('DEV-181'), deleted: true })
    await insert({ id: 5, text: reference('DEV-181'), kind: 'event' })
    await insert({ id: 6, text: `Embedded ${reference('DEV-182')}` })
    await insert({ id: 7, text: reference('DEV-184') })
    await insert({ id: 8, text: reference('DEV-184', '-') })
    await insert({ id: 9, text: `${reference('DEV-185')}\n${reference('DEV-186')}` })
    await insert({ id: 10, text: reference('DEV-187', '-') })
    await insert({ id: 11, text: `${reference('DEV-188')}\n${reference('DEV-188', '-')}` })

    const fn = 'select public.sync_sarda_jira_task_status($1, $2, $3) as outcome'
    await db.exec('set role anon')
    await expect(db.query(fn, ['DEV-181', '10001', '2026-12-12T09:00:00Z'])).rejects.toThrow(
      /permission denied/,
    )
    await db.exec('set role authenticated')
    await expect(db.query(fn, ['DEV-181', '10001', '2026-12-12T09:00:00Z'])).rejects.toThrow(
      /permission denied/,
    )
    await expect(db.query('select * from public.sarda_jira_status_watermarks')).rejects.toThrow(
      /permission denied/,
    )
    await db.exec('set role service_role')

    const sync = async (key: string, status: string, minute = '00') => {
      const result = await db.query<{ outcome: string }>(fn, [
        key,
        status,
        `2026-12-12T09:${minute}:00Z`,
      ])
      return result.rows[0]?.outcome
    }
    expect(await sync('DEV-180', '10001')).toBe('out_of_scope')
    expect(await sync('DEV-194', '10001')).toBe('out_of_scope')
    expect(await sync('DEV-182', '10001')).toBe('unlinked')
    expect(await sync('DEV-183', '10001')).toBe('unlinked')
    expect(await sync('DEV-184', '10001')).toBe('ambiguous')
    expect(await sync('DEV-185', '10001')).toBe('ambiguous')
    expect(await sync('DEV-187', '10001')).toBe('updated')
    expect(await sync('DEV-187', '10000', '01')).toBe('updated')
    expect(await sync('DEV-188', '10001')).toBe('ambiguous')
    expect(await sync('DEV-181', '10000')).toBe('unchanged')
    expect(await sync('DEV-181', '10000')).toBe('stale')
    expect(await sync('DEV-181', '10001', '01')).toBe('updated')
    expect(await sync('DEV-181', '10002', '02')).toBe('updated')
    expect(await sync('DEV-181', '10003', '04')).toBe('unchanged')
    expect(await sync('DEV-181', '10004', '03')).toBe('stale')
    expect(await sync('DEV-181', '10004', '05')).toBe('updated')

    const completed = await db.query(
      'select status, completed_at is not null as completed from tasks where id = $1',
      [taskId(2)],
    )
    expect(completed.rows).toEqual([{ status: 'done', completed: true }])
    expect(await sync('DEV-181', '10004', '05')).toBe('stale')
    expect(await sync('DEV-181', '10000', '06')).toBe('updated')
    expect(await sync('DEV-181', '19999', '08')).toBe('unmapped')
    expect(await sync('DEV-181', '10004', '07')).toBe('stale')

    await db.exec('reset role')
    const tasks = await db.query(
      'select id, status, completed_at, is_client_visible, client_summary from tasks order by id',
    )
    expect(tasks.rows).toHaveLength(10)
    expect(tasks.rows).toEqual(
      [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((id) => ({
        id: taskId(id),
        status: 'todo',
        completed_at: null,
        is_client_visible: false,
        client_summary: 'Seguiment',
      })),
    )
    const audit = await db.query<{ status: string }>(
      "select details->>'to' as status from activity_log where action='jira.status_changed' and entity_id=$1 order by details->>'source_updated_at'",
      [taskId(2)],
    )
    expect(audit.rows.map((row) => row.status)).toEqual([
      'in_progress',
      'in_review',
      'done',
      'todo',
    ])
  } finally {
    await db.close()
  }
}, 15_000)
