alter table public.invoices
  add column title text,
  add constraint invoices_title_length check (char_length(btrim(title)) between 1 and 160);

-- Keep the role guard, version check and invoice-line update in the installed
-- routine. Both deployed and migration-built bodies use this allowlist and update.
do $migration$
declare
  definition text := pg_get_functiondef('public.update_draft_invoice_versioned(uuid,bigint,jsonb,jsonb)'::regprocedure);
  allowed_fields constant text := $pattern$array\['issue_date',\s*'due_date',\s*'notes',\s*'payment_terms'\]$pattern$;
  update_anchor constant text := 'update public.invoices set';
begin
  if definition !~ allowed_fields or position(update_anchor in definition) = 0 then
    raise exception 'La función de edición de facturas no coincide con la versión esperada';
  end if;

  definition := regexp_replace(definition, allowed_fields,
    $replacement$array['issue_date', 'due_date', 'notes', 'payment_terms', 'title']$replacement$);
  definition := replace(definition, update_anchor,
    $replacement$update public.invoices set
    title = case when p_patch ? 'title' then nullif(btrim(p_patch ->> 'title'), '') else title end,$replacement$);
  execute definition;
end;
$migration$;

notify pgrst, 'reload schema';
