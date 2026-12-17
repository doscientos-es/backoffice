-- Internal planning only. Never copy these rows into work_logs or invoices.
create table public.project_github_work_estimates (
  project_id uuid not null references public.projects(id) on delete cascade,
  member_id uuid not null references public.team_members(id),
  work_date date not null,
  hours numeric(4,2) not null check (hours > 0 and hours <= 8),
  note text not null default '' check (char_length(note) <= 500),
  created_by uuid not null default auth.uid() references public.team_members(id),
  created_at timestamptz not null default now(),
  primary key (project_id, member_id, work_date)
);

alter table public.project_github_work_estimates enable row level security;
revoke all on public.project_github_work_estimates from public, anon, authenticated;
grant select on public.project_github_work_estimates to authenticated;
grant insert (project_id, member_id, work_date, hours, note) on public.project_github_work_estimates to authenticated;

create policy project_github_work_estimates_select on public.project_github_work_estimates
  for select to authenticated using (
    public.has_permission('projects.write')
    and public.can_access_project(project_id)
    and (member_id = (select auth.uid()) or public.current_member_role() in ('owner', 'admin'))
  );

create policy project_github_work_estimates_insert on public.project_github_work_estimates
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and public.has_permission('projects.write')
    and public.can_access_project(project_id)
    and (member_id = (select auth.uid()) or public.current_member_role() in ('owner', 'admin'))
    and work_date <= (now() at time zone 'Europe/Madrid')::date
    and exists (select 1 from public.projects p where p.id = project_id and p.deleted_at is null)
    and exists (select 1 from public.team_members m where m.id = member_id and m.deleted_at is null)
  );

notify pgrst, 'reload schema';
