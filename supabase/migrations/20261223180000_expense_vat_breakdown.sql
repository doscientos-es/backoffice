-- Keep one expense/attachment/payment per invoice. Legacy single-rate rows
-- keep their existing aggregate values and their previous VAT assumption.
alter table public.expenses
  add column tax_breakdown jsonb,
  add column vat_deductible_percent numeric(5,2) not null default 100
    check (vat_deductible_percent between 0 and 100);

comment on column public.expenses.tax_breakdown is
  'Optional array of {base, rate} VAT groups in invoice currency. Mixed rates use 0 in legacy tax_rate; the breakdown is authoritative.';
comment on column public.expenses.vat_deductible_percent is
  'Percentage of supported VAT considered deductible in management reporting; 0 records a fully non-deductible expense.';

create function public.check_expense_vat_breakdown()
returns trigger language plpgsql set search_path = '' as $$
declare
  line jsonb;
  base numeric;
  rate numeric;
  bases numeric := 0;
  taxes numeric := 0;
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
    taxes := taxes + round(base * rate / 100, 2);
  end loop;
  if new.subtotal <> bases or new.tax_amount <> taxes or new.total <> bases + taxes or
      new.tax_rate <> (case when jsonb_array_length(new.tax_breakdown) = 1
        then (new.tax_breakdown->0->>'rate')::numeric else 0 end) then
    raise exception 'VAT breakdown does not match expense totals' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger check_expense_vat_breakdown
before insert or update on public.expenses
for each row execute function public.check_expense_vat_breakdown();
