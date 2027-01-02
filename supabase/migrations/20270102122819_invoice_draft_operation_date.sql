-- Keep the existing draft lock, permission check and versioned line edits.
do $migration$
declare
  definition text := pg_get_functiondef('public.update_draft_invoice_versioned(uuid,bigint,jsonb,jsonb)'::regprocedure);
  allowed_fields constant text := $pattern$array\['issue_date',\s*'due_date',\s*'notes',\s*'payment_terms',\s*'title'\]$pattern$;
  update_anchor constant text := 'update public.invoices set';
begin
  if definition !~ allowed_fields or position(update_anchor in definition) = 0 then
    raise exception 'La función de edición de facturas no coincide con la versión esperada';
  end if;
  definition := regexp_replace(definition, allowed_fields,
    $replacement$array['issue_date', 'due_date', 'notes', 'payment_terms', 'title', 'operation_date']$replacement$);
  definition := replace(definition, update_anchor,
    $replacement$update public.invoices set
    operation_date = case when p_patch ? 'operation_date' then (p_patch ->> 'operation_date')::date else operation_date end,$replacement$);
  execute definition;
end;
$migration$;

notify pgrst, 'reload schema';
