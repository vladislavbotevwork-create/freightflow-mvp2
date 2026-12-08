-- Function privileges (Supabase grants EXECUTE to anon/authenticated by default).
-- Functions: anonymous visitors can call none; signed-in users only the ones the app uses.
revoke execute on all functions in schema public from anon, public;
revoke execute on function public.assign_load_number(), public.audit_row(), public.audit_membership(),
  public.guard_charges(), public.guard_load_status(), public.handle_new_user(), public.sync_paid_status()
  from authenticated;
grant execute on function public.is_member(uuid), public.has_role(uuid, public.member_role[]),
  public.create_organization(text, text), public.accept_invitations(),
  public.invite_member(uuid, text, public.member_role), public.issue_invoice(uuid, date)
  to authenticated;
drop policy if exists invoices_insert on public.invoices;
