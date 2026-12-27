-- A countersignature supplements an existing acceptance without altering it.
create table public.proposal_provider_countersignatures (
  acceptance_id uuid primary key references public.proposal_acceptances(id) on delete restrict,
  signed_at timestamptz not null default clock_timestamp(),
  signature jsonb not null check (
    jsonb_typeof(signature) = 'object' and octet_length(signature::text) <= 260000
  )
);

alter table public.proposal_provider_countersignatures enable row level security;
revoke all on public.proposal_provider_countersignatures from public, anon, authenticated, service_role;
grant select on public.proposal_provider_countersignatures to service_role;

create trigger trg_prevent_proposal_countersignature_mutation
  before update or delete on public.proposal_provider_countersignatures
  for each row execute function public.prevent_proposal_acceptance_mutation();

notify pgrst, 'reload schema';
