-- The remote MCP uses the authenticated user's OAuth session. Keep the two
-- predicates callable by existing RLS policies and RPCs, but retire key auth.
create or replace function public.has_valid_mcp_access_token()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select false $$;

create or replace function public.has_valid_mcp_document_admin_token()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select false $$;

-- The distributed limiter is only used through the backoffice service client.
revoke execute on function public.consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

notify pgrst, 'reload schema';
