-- Private compensation terms, payment accounts and payslips. No personal data in migrations.
create table public.payroll_terms (
  member_id uuid not null references public.team_members(id) on delete restrict,
  effective_month date not null check (extract(day from effective_month) = 1),
  gross_monthly numeric(12,2) not null check (gross_monthly >= 0),
  net_monthly numeric(12,2) check (net_monthly >= 0 and net_monthly <= gross_monthly),
  employer_cost_monthly numeric(12,2) check (employer_cost_monthly >= gross_monthly),
  updated_at timestamptz not null default now(),
  changed_by uuid references public.team_members(id) on delete set null,
  primary key (member_id, effective_month)
);
create table public.payroll_bank_accounts (
  member_id uuid primary key references public.team_members(id) on delete restrict,
  iban text not null check (iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  updated_at timestamptz not null default now(),
  changed_by uuid references public.team_members(id) on delete set null
);
create table public.payroll_documents (
  id uuid primary key,
  member_id uuid not null references public.team_members(id) on delete restrict,
  period date not null check (extract(day from period) = 1),
  storage_path text not null unique check (storage_path = member_id::text || '/' || id::text || '.pdf'),
  gross numeric(12,2) not null check (gross > 0),
  net numeric(12,2) not null check (net >= 0 and net <= gross),
  employer_cost numeric(12,2) check (employer_cost >= gross),
  expense_id uuid unique references public.expenses(id) on delete restrict,
  published_at timestamptz not null default now(),
  published_by uuid references public.team_members(id) on delete set null,
  unique (member_id, period),
  check ((employer_cost is null) = (expense_id is null))
);
create index payroll_documents_period_idx on public.payroll_documents(period);
alter table public.payroll_terms enable row level security;
alter table public.payroll_bank_accounts enable row level security;
alter table public.payroll_documents enable row level security;
revoke all on public.payroll_terms, public.payroll_bank_accounts, public.payroll_documents from public, anon, authenticated;
grant select on public.payroll_terms, public.payroll_bank_accounts, public.payroll_documents to authenticated;
grant insert, update on public.payroll_terms, public.payroll_bank_accounts to authenticated;

-- An employee can read only their own data. Cross-member access requires genuine
-- administrative AAL2, not a role supplied by the UI or a generic team scope.
create policy payroll_terms_read on public.payroll_terms for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_team_member()) or public.can_use_mcp_full_catalog());
create policy payroll_bank_read on public.payroll_bank_accounts for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_team_member()) or public.can_use_mcp_full_catalog());
create policy payroll_documents_read on public.payroll_documents for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_team_member()) or public.can_use_mcp_full_catalog());
create policy payroll_terms_admin_insert on public.payroll_terms for insert to authenticated
  with check (public.can_use_mcp_full_catalog() and changed_by = (select auth.uid()));
create policy payroll_terms_admin_update on public.payroll_terms for update to authenticated
  using (public.can_use_mcp_full_catalog())
  with check (public.can_use_mcp_full_catalog() and changed_by = (select auth.uid()));
create policy payroll_bank_admin_insert on public.payroll_bank_accounts for insert to authenticated
  with check (public.can_use_mcp_full_catalog() and changed_by = (select auth.uid()));
create policy payroll_bank_admin_update on public.payroll_bank_accounts for update to authenticated
  using (public.can_use_mcp_full_catalog())
  with check (public.can_use_mcp_full_catalog() and changed_by = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('private-payroll', 'private-payroll', false, 3145728, array['application/pdf']);
create policy payroll_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'private-payroll' and public.can_use_mcp_full_catalog()
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$');
create policy payroll_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'private-payroll' and (public.can_use_mcp_full_catalog() or exists (
    select 1 from public.payroll_documents d where d.storage_path = storage.objects.name
      and d.member_id = (select auth.uid()) and public.is_team_member()
  )));
-- Cleanup only unpublished uploads, never delete an employee's published original.
create policy payroll_storage_cleanup on storage.objects for delete to authenticated
  using (bucket_id = 'private-payroll' and public.can_use_mcp_full_catalog() and not exists (
    select 1 from public.payroll_documents d where d.storage_path = storage.objects.name
  ));

-- Accounting is a separate transaction from the bank transfer. Reuse an existing
-- expense on explicit selection; otherwise create a pending, VAT-free, anonymized
-- company expense. Do not book a guessed employer cost or mark anything paid.
create function public.account_payroll_document(p_document uuid, p_cost numeric, p_expense uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  doc public.payroll_documents%rowtype;
  entry public.expenses%rowtype;
  expense uuid;
begin
  if not public.can_use_mcp_full_catalog() then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into doc from public.payroll_documents where id = p_document for update;
  if not found or doc.expense_id is not null then raise exception 'payroll missing or already accounted'; end if;
  if p_cost is null or p_cost < doc.gross or p_cost > 9999999999.99 or p_cost <> round(p_cost, 2) then
    raise exception 'invalid employer cost';
  end if;
  if p_expense is null then
    insert into public.expenses (vendor, description, category, status, recurrence, expense_date, due_date,
      currency, subtotal, tax_rate, tax_amount, total, payment_source, created_by)
    values ('Nóminas', 'Coste empresarial de nómina', 'salary', 'pending', 'none', doc.period,
      (doc.period + interval '1 month - 1 day')::date, 'EUR', p_cost, 0, 0, p_cost, 'company', auth.uid())
    returning id into expense;
  else
    select * into entry from public.expenses where id = p_expense for update;
    if not found or entry.deleted_at is not null or entry.status = 'cancelled'
      or entry.category <> 'salary' or entry.currency <> 'EUR' or entry.payment_source <> 'company'
      or entry.project_id is not null or entry.total <> p_cost or entry.subtotal <> p_cost
      or date_trunc('month', entry.expense_date)::date <> doc.period then
      raise exception 'existing expense does not match payroll';
    end if;
    expense := entry.id;
  end if;
  update public.payroll_documents set employer_cost = p_cost, expense_id = expense where id = doc.id;
  return expense;
end
$$;
revoke all on function public.account_payroll_document(uuid,numeric,uuid) from public, anon, authenticated;
grant execute on function public.account_payroll_document(uuid,numeric,uuid) to authenticated;

create function public.publish_payroll_document(p_id uuid, p_member uuid, p_period date, p_gross numeric,
  p_net numeric, p_cost numeric default null, p_expense uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare path text := p_member::text || '/' || p_id::text || '.pdf';
begin
  if not public.can_use_mcp_full_catalog() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not exists (select 1 from public.team_members where id = p_member and deleted_at is null) then
    raise exception 'invalid member';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'private-payroll' and name = path) then
    raise exception 'missing payslip';
  end if;
  if p_expense is not null and p_cost is null then raise exception 'cost required to link expense'; end if;
  insert into public.payroll_documents(id, member_id, period, storage_path, gross, net, published_by)
    values(p_id, p_member, p_period, path, p_gross, p_net, auth.uid());
  if p_cost is not null then perform public.account_payroll_document(p_id, p_cost, p_expense); end if;
  -- Persist the in-app alert atomically; neither amount, IBAN nor PDF URL is included.
  insert into public.notifications(recipient_id, actor_id, event_type, entity_type, entity_id, body, link)
    values(p_member, auth.uid(), 'payroll_published', 'payroll', p_id,
      'Tienes una nueva nómina disponible en tu perfil.', '/settings/profile/payroll');
  return p_id;
end
$$;
revoke all on function public.publish_payroll_document(uuid,uuid,date,numeric,numeric,numeric,uuid) from public, anon, authenticated;
grant execute on function public.publish_payroll_document(uuid,uuid,date,numeric,numeric,numeric,uuid) to authenticated;

-- The financial report needs totals, never bank accounts, file paths or named salaries.
-- A future-effective salary is included from its effective month; a zero salary ends the plan.
create function public.payroll_financial_months(p_start date, p_months integer)
returns table(month text, planned_gross numeric, planned_net numeric, planned_cost_floor numeric,
  unknown_cost_count bigint, planned_count bigint, pending_cost_floor numeric, unaccounted_count bigint, recorded_cost numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_permission('finance.read') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_start is null or extract(day from p_start) <> 1 or p_months is null or p_months not between 1 and 12 then
    raise exception 'invalid forecast window';
  end if;
  return query
    with months as (
      select (p_start + make_interval(months => n))::date m from generate_series(0,p_months-1) n
    ), plans as (
      select ms.m, members.id member_id, t.gross_monthly, t.net_monthly, t.employer_cost_monthly,
        d.id document_id, e.id expense_id, e.subtotal recorded_cost
      from months ms cross join public.team_members members
      join lateral (
        select pt.gross_monthly, pt.net_monthly, pt.employer_cost_monthly
        from public.payroll_terms pt
        where pt.member_id = members.id and pt.effective_month <= ms.m
        order by pt.effective_month desc limit 1
      ) t on true
      left join public.payroll_documents d on d.member_id = members.id and d.period = ms.m
      left join public.expenses e on e.id = d.expense_id and e.deleted_at is null and e.status <> 'cancelled'
        and e.category = 'salary' and e.currency = 'EUR'
      where members.deleted_at is null and t.gross_monthly > 0
    )
    select to_char(ms.m, 'YYYY-MM'),
      coalesce(sum(p.gross_monthly),0), case when count(p.member_id) = count(p.net_monthly)
        then coalesce(sum(p.net_monthly),0) else null end,
      coalesce(sum(coalesce(p.employer_cost_monthly,p.gross_monthly)),0),
      count(*) filter (where p.member_id is not null and p.employer_cost_monthly is null),
      count(p.member_id),
      coalesce(sum(case when p.expense_id is null then coalesce(p.employer_cost_monthly,p.gross_monthly) else 0 end),0),
      (select count(*) from public.payroll_documents d left join public.expenses e
        on d.expense_id = e.id and e.deleted_at is null and e.status <> 'cancelled'
        where d.period = ms.m and e.id is null),
      (select coalesce(sum(e.subtotal),0) from public.payroll_documents d join public.expenses e
        on d.expense_id = e.id and e.deleted_at is null and e.status <> 'cancelled'
        and e.category = 'salary' and e.currency = 'EUR'
        where d.period = ms.m)
    from months ms left join plans p on p.m = ms.m group by ms.m order by ms.m;
end
$$;
revoke all on function public.payroll_financial_months(date,integer) from public, anon, authenticated;
grant execute on function public.payroll_financial_months(date,integer) to authenticated;
notify pgrst, 'reload schema';
