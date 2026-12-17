import { readFile } from 'node:fs/promises'

import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'

import { estimateSessions, matchGithubMembers } from './github-work-estimates'

test('interleaved authors do not distort either estimate and mixed-case commits stay together', () => {
  const commit = (authorLogin: string, committedAt: string) => ({
    authorLogin,
    authorName: authorLogin,
    committedAt,
    message: 'synthetic',
    url: '',
    sha: authorLogin + committedAt,
  })
  const results = estimateSessions([
    commit('ALICE', '2026-12-10T08:00:00Z'),
    commit('bob', '2026-12-10T08:30:00Z'),
    commit('alice', '2026-12-10T09:00:00Z'),
    commit('Alice', '2026-12-10T23:00:00Z'),
  ])
  expect(results.find((row) => row.author_login === 'ALICE')).toMatchObject({
    hours: 1.5,
    work_date: '2026-12-10',
  })
  expect(results.find((row) => row.author_login === 'bob')).toMatchObject({ hours: 0.5 })
  expect(results.find((row) => row.author_login === 'Alice')).toMatchObject({
    hours: 0.5,
    work_date: '2026-12-11',
  })
})

test('matches mixed-case profiles without assigning ambiguous legacy handles', () => {
  const alice = { id: 'alice', name: 'Alice', github_handle: 'ALIce' }
  expect(matchGithubMembers([alice]).get('alice')).toEqual({ id: 'alice', name: 'Alice' })
  expect(
    matchGithubMembers([alice, { ...alice, id: 'other', github_handle: 'alice' }]).get('alice'),
  ).toBeNull()
})

test('confirmed estimates respect role and project scope, deduplicate and never alter actual hours', async () => {
  const db = new PGlite()
  const admin = '11111111-1111-4111-8111-111111111111'
  const member = '22222222-2222-4222-8222-222222222222'
  const delivery = '33333333-3333-4333-8333-333333333333'
  const inactive = '44444444-4444-4444-8444-444444444444'
  const project = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('app.actor', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table projects(id uuid primary key, deleted_at timestamptz);
      create table team_members(id uuid primary key, deleted_at timestamptz);
      create table work_logs(project_id uuid, hours numeric);
      insert into projects values ('${project}', null);
      insert into work_logs values ('${project}', 1);
      insert into team_members values ('${admin}', null), ('${member}', null), ('${delivery}', null), ('${inactive}', now());
      grant select on projects, team_members to authenticated;
      create function public.has_permission(text) returns boolean language sql stable as $$ select auth.uid() is not null $$;
      create function public.current_member_role() returns text language sql stable as $$
        select case auth.uid() when '${admin}' then 'admin' when '${delivery}' then 'delivery' else 'member' end
      $$;
      create function public.can_access_project(uuid) returns boolean language sql stable as $$
        select auth.uid() <> '${delivery}' and $1 = '${project}'
      $$;
    `)
    await db.exec(
      await readFile(
        'supabase/migrations/20261217191908_project_github_work_estimates.sql',
        'utf8',
      ),
    )
    const insert = (target: string, date = '2026-12-10') =>
      db.query(
        `insert into project_github_work_estimates (project_id, member_id, work_date, hours)
      values ($1,$2,$3,1.5) on conflict (project_id,member_id,work_date) do nothing returning *`,
        [project, target, date],
      )
    await db.exec(`set role authenticated; set app.actor = '${member}'`)
    await expect(insert(admin)).rejects.toMatchObject({ code: '42501' })
    expect((await insert(member, '2026-12-09')).rows).toHaveLength(1)
    await db.exec(`set app.actor = '${delivery}'`)
    await expect(insert(delivery)).rejects.toMatchObject({ code: '42501' })
    expect((await db.query('select * from project_github_work_estimates')).rows).toHaveLength(0)
    await db.exec(`set app.actor = '${admin}'`)
    expect((await insert(member)).rows).toEqual([expect.objectContaining({ created_by: admin })])
    expect((await insert(member)).rows).toHaveLength(0)
    await expect(insert(inactive)).rejects.toMatchObject({ code: '42501' })
    await expect(
      db.exec(
        `insert into project_github_work_estimates (project_id, member_id, work_date, hours, created_by) values ('${project}', '${admin}', '2026-12-11', 1, '${member}')`,
      ),
    ).rejects.toMatchObject({ code: '42501' })
    await db.exec('set role anon')
    await expect(db.query('select * from project_github_work_estimates')).rejects.toMatchObject({
      code: '42501',
    })
    await db.exec('reset role')
    expect((await db.query('select sum(hours)::int as hours from work_logs')).rows).toEqual([
      { hours: 1 },
    ])
  } finally {
    await db.close()
  }
}, 30_000)
