-- Only the account holder may edit their own bank account without administrative
-- AAL2. Existing admin policies, private read access and payroll terms stay intact.
create policy payroll_bank_self_insert on public.payroll_bank_accounts for insert to authenticated
  with check (
    member_id = (select auth.uid())
    and public.is_team_member()
    and changed_by = (select auth.uid())
  );

create policy payroll_bank_self_update on public.payroll_bank_accounts for update to authenticated
  using (member_id = (select auth.uid()) and public.is_team_member())
  with check (
    member_id = (select auth.uid())
    and public.is_team_member()
    and changed_by = (select auth.uid())
  );
