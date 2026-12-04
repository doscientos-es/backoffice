-- Shared client area: one private link per client (/p/client/[token]) that
-- gathers projects, proposals, invoices, NDAs and shared files.
-- Access control mirrors the other public portals (projects, proposals,
-- invoices): hidden until the team enables it, optional password, and all
-- reads happen server-side through the service role, never through RLS.

alter table public.clients
  add column if not exists portal_token text unique default encode(gen_random_bytes(24), 'hex'),
  add column if not exists is_client_visible boolean not null default false,
  add column if not exists portal_password_hash text;

create unique index if not exists clients_portal_token_idx
  on public.clients(portal_token)
  where deleted_at is null;

comment on column public.clients.is_client_visible is
  'When true, the client area may be opened through /p/client/[portal_token].';

-- Files are private unless the team explicitly shares them in the client area.
alter table public.attachments
  add column if not exists is_client_visible boolean not null default false;

create index if not exists attachments_client_visible_idx
  on public.attachments(client_id, lead_id)
  where deleted_at is null and is_client_visible;

comment on column public.attachments.is_client_visible is
  'When true, the file is listed and downloadable from the client area of its client/lead.';

notify pgrst, 'reload schema';
