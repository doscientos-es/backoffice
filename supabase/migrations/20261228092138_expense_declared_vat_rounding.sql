-- Preserve supplier-declared VAT where the rounded base differs by one cent.
-- No historical expense, permissions or fiscal invoice changes.
comment on column public.expenses.tax_breakdown is
  'Optional array of {base, rate, tax_amount?} VAT groups in invoice currency. Mixed rates use 0 in legacy tax_rate; the breakdown is authoritative.';
create or replace function public.check_expense_vat_breakdown()
returns trigger language plpgsql set search_path = '' as $$
declare
  line jsonb;
  base numeric;
  rate numeric;
  bases numeric := 0;
  taxes numeric := 0;
  expected_tax numeric;
  declared_tax numeric;
begin
  if new.tax_breakdown is null then return new; end if;
  if jsonb_typeof(new.tax_breakdown) <> 'array' then
    raise exception 'Invalid VAT breakdown' using errcode = '23514';
  end if;
  if jsonb_array_length(new.tax_breakdown) not between 1 and 20 then
    raise exception 'Invalid VAT breakdown size' using errcode = '23514';
  end if;
  for line in select value from jsonb_array_elements(new.tax_breakdown) loop
    if jsonb_typeof(line) <> 'object' or
       jsonb_typeof(line->'base') is distinct from 'number' or
       jsonb_typeof(line->'rate') is distinct from 'number' then
      raise exception 'Invalid VAT group' using errcode = '23514';
    end if;
    base := (line->>'base')::numeric;
    rate := (line->>'rate')::numeric;
    if base < 0 or base > 9999999999.99 or rate not between 0 and 100 or
       base <> round(base, 2) or rate <> round(rate, 2) then
      raise exception 'Invalid VAT group amounts' using errcode = '23514';
    end if;
    bases := bases + base;
    expected_tax := round(base * rate / 100, 2);
    if line ? 'tax_amount' then
      if jsonb_typeof(line->'tax_amount') is distinct from 'number' then
        raise exception 'Invalid declared VAT amount' using errcode = '23514';
      end if;
      declared_tax := (line->>'tax_amount')::numeric;
      if declared_tax < 0 or declared_tax > 9999999999.99 or
         declared_tax <> round(declared_tax, 2) or abs(declared_tax - expected_tax) > 0.01 or
         (declared_tax <> expected_tax and (base <= 0 or rate <= 0)) then
        raise exception 'Declared VAT exceeds permitted rounding' using errcode = '23514';
      end if;
      taxes := taxes + declared_tax;
    else
      taxes := taxes + expected_tax;
    end if;
  end loop;
  if new.subtotal <> bases or new.tax_amount <> taxes or new.total <> bases + taxes or
      new.tax_rate <> (case when jsonb_array_length(new.tax_breakdown) = 1
        then (new.tax_breakdown->0->>'rate')::numeric else 0 end) then
    raise exception 'VAT breakdown does not match expense totals' using errcode = '23514';
  end if;
  return new;
end;
$$;
