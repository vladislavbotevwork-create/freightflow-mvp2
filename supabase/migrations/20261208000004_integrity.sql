-- Integrity guards that RLS alone can't express.

-- Invoices are created only through issue_invoice(); only a few columns are editable afterwards.
revoke insert, update on public.invoices from authenticated, anon;
grant update (sent_at, voided_at, notes) on public.invoices to authenticated;

-- invoiced/paid statuses must reflect real invoices and payments.
create or replace function public.guard_load_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_bal bigint; v_has boolean;
begin
  if new.status is distinct from old.status and new.status in ('invoiced','paid') then
    select true, b.balance_cents into v_has, v_bal
      from public.invoice_balances b where b.load_id = new.id and b.voided_at is null;
    if not coalesce(v_has, false) then
      raise exception 'status % requires an active invoice', new.status;
    end if;
    if new.status = 'paid' and v_bal > 0 then
      raise exception 'invoice still has an open balance';
    end if;
  end if;
  if old.status in ('invoiced','paid') and new.status not in ('invoiced','paid') then
    if exists (select 1 from public.invoices i where i.load_id = new.id and i.voided_at is null) then
      raise exception 'void the invoice before changing status';
    end if;
  end if;
  return new;
end $$;
create trigger loads_status_guard before update of status on public.loads
  for each row execute function public.guard_load_status();

-- Charges are frozen while a load has an active invoice (the invoice total must not drift).
create or replace function public.guard_charges()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_load uuid := coalesce(new.load_id, old.load_id);
begin
  if exists (select 1 from public.invoices i where i.load_id = v_load and i.voided_at is null) then
    raise exception 'charges are locked: this load has an active invoice';
  end if;
  return coalesce(new, old);
end $$;
create trigger load_charges_guard before insert or update or delete on public.load_charges
  for each row execute function public.guard_charges();

-- A voided invoice can't be un-voided.
create or replace function public.guard_invoice_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.voided_at is not null and new.voided_at is distinct from old.voided_at then
    raise exception 'a voided invoice cannot be restored';
  end if;
  return new;
end $$;
create trigger invoices_update_guard before update on public.invoices
  for each row execute function public.guard_invoice_update();
