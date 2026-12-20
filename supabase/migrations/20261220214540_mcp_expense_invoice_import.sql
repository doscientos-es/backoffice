alter table public.expenses add column mcp_invoice_sha256 text;

create unique index expenses_mcp_invoice_sha256_idx on public.expenses (mcp_invoice_sha256)
  where deleted_at is null and mcp_invoice_sha256 is not null;

-- Only the backoffice API calls this after authenticating the finance user and
-- storing the original. The expense, attachment and audit event commit together.
create function public.mcp_import_expense_invoice(
  p_actor uuid, p_sha256 text, p_expense jsonb, p_attachment jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_input public.expenses := jsonb_populate_record(null::public.expenses, p_expense);
  v_file public.attachments := jsonb_populate_record(null::public.attachments, p_attachment);
  v_expense public.expenses;
  v_reference text := lower(btrim(v_input.invoice_reference));
begin
  if p_sha256 is null or p_sha256 !~ '^[a-f0-9]{64}$' or p_actor is null then
    raise exception 'Invalid invoice import';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('expense-file:' || p_sha256, 0));
  if nullif(v_reference, '') is not null then
    perform pg_advisory_xact_lock(hashtextextended('expense-ref:' || v_reference, 1));
  end if;

  select e.* into v_expense
  from public.expenses e
  where e.deleted_at is null and (
    e.mcp_invoice_sha256 = p_sha256 or (
      nullif(v_reference, '') is not null and lower(btrim(e.invoice_reference)) = v_reference and (
        lower(btrim(e.vendor)) = lower(btrim(v_input.vendor)) or
        upper(nullif(btrim(e.vendor_nif), '')) = upper(nullif(btrim(v_input.vendor_nif), ''))
      )
    )
  )
  order by coalesce(e.mcp_invoice_sha256 = p_sha256, false) desc, e.created_at, e.id
  limit 1;
  if found then
    return jsonb_build_object('status', 'duplicate', 'id', v_expense.id);
  end if;

  insert into public.expenses (
    vendor, vendor_nif, description, category, status, recurrence, expense_date, due_date,
    subtotal, tax_rate, tax_amount, total, currency, invoice_reference, notes, project_id,
    payment_source, paid_by_member_id, created_by, mcp_invoice_sha256
  ) values (
    v_input.vendor, v_input.vendor_nif, v_input.description, v_input.category, 'pending', 'none',
    v_input.expense_date, v_input.due_date, v_input.subtotal, v_input.tax_rate, v_input.tax_amount,
    v_input.total, v_input.currency, v_input.invoice_reference, v_input.notes, v_input.project_id,
    v_input.payment_source, v_input.paid_by_member_id, p_actor, p_sha256
  ) returning * into v_expense;

  insert into public.attachments (id, name, mime_type, size_bytes, storage_path, uploaded_by, expense_id)
  values (v_file.id, v_file.name, v_file.mime_type, v_file.size_bytes, v_file.storage_path, p_actor, v_expense.id);

  insert into public.activity_log (entity_type, entity_id, action, actor_id, details)
  values ('expense', v_expense.id, 'mcp.invoice_imported', p_actor, jsonb_build_object('attachment_id', v_file.id));

  return jsonb_build_object('status', 'created_pending_review', 'id', v_expense.id, 'version', v_expense.version);
end;
$$;

revoke all on function public.mcp_import_expense_invoice(uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.mcp_import_expense_invoice(uuid, text, jsonb, jsonb) to service_role;
