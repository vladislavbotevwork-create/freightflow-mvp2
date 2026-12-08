-- Business logic: numbering, audit triggers, views, RPCs.

-- ---------------------------------------------------------------------------
-- Numbering
-- ---------------------------------------------------------------------------
create or replace function public.assign_load_number()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.organizations set next_load_number = next_load_number + 1
   where id = new.org_id
   returning next_load_number - 1 into new.load_number;
  return new;
end $$;
create trigger loads_number before insert on public.loads
  for each row execute function public.assign_load_number();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger loads_touch before update on public.loads
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_load uuid;
begin
  if tg_table_name = 'loads' then
    v_load := (rec->>'id')::uuid;
  elsif rec ? 'load_id' then
    v_load := (rec->>'load_id')::uuid;
  end if;
  insert into public.audit_events(org_id, actor_id, entity, entity_id, load_id, action, before, after)
  values ((rec->>'org_id')::uuid, auth.uid(), tg_table_name,
          nullif(rec->>'id','')::uuid, v_load, lower(tg_op),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['loads','stops','load_charges','documents','invoices','invoice_payments','carrier_bills','companies'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t, t);
  end loop;
end $$;

-- Memberships audit (no id column; key is org_id+user_id)
create or replace function public.audit_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_events(org_id, actor_id, entity, entity_id, action, before, after)
  values (coalesce(new.org_id, old.org_id), auth.uid(), 'memberships', coalesce(new.user_id, old.user_id), lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function public.audit_membership();

-- ---------------------------------------------------------------------------
-- Views (security_invoker => caller's RLS applies)
-- ---------------------------------------------------------------------------
-- Margin formula (must match src/lib/money/margin.ts):
--   revenue        = sum(customer side)
--   carrier_cost   = sum(carrier side)
--   other_cost     = sum(other side)
--   gross_profit   = revenue - carrier_cost
--   net_profit     = gross_profit - other_cost
--   margin_bp      = round(net_profit * 10000 / revenue), half away from zero; null if revenue = 0
create or replace view public.load_financials with (security_invoker = true) as
select l.id as load_id, l.org_id,
       coalesce(sum(c.amount_cents) filter (where c.side = 'customer'), 0)::bigint as revenue_cents,
       coalesce(sum(c.amount_cents) filter (where c.side = 'carrier'), 0)::bigint as carrier_cost_cents,
       coalesce(sum(c.amount_cents) filter (where c.side = 'other'), 0)::bigint as other_cost_cents,
       (coalesce(sum(c.amount_cents) filter (where c.side = 'customer'), 0)
        - coalesce(sum(c.amount_cents) filter (where c.side = 'carrier'), 0))::bigint as gross_profit_cents,
       (coalesce(sum(c.amount_cents) filter (where c.side = 'customer'), 0)
        - coalesce(sum(c.amount_cents) filter (where c.side = 'carrier'), 0)
        - coalesce(sum(c.amount_cents) filter (where c.side = 'other'), 0))::bigint as net_profit_cents
from public.loads l
left join public.load_charges c on c.load_id = l.id
group by l.id, l.org_id;

create or replace view public.load_doc_status with (security_invoker = true) as
with req as (
  select l.id as load_id, l.org_id, r.doc_type
  from public.loads l
  join public.doc_requirements r on r.org_id = l.org_id
   and (
     r.customer_id = l.customer_id
     or (r.customer_id is null and not exists (
           select 1 from public.doc_requirements r2
           where r2.org_id = l.org_id and r2.customer_id = l.customer_id))
   )
)
select l.id as load_id, l.org_id,
       coalesce(array_agg(req.doc_type order by req.doc_type) filter (
         where req.doc_type is not null and not exists (
           select 1 from public.documents d
           where d.load_id = l.id and d.type = req.doc_type and d.status in ('received','approved'))
       ), '{}') as missing_docs
from public.loads l
left join req on req.load_id = l.id
group by l.id, l.org_id;

create or replace view public.invoice_balances with (security_invoker = true) as
select i.id as invoice_id, i.org_id, i.load_id, i.customer_id, i.number, i.issued_on, i.due_on,
       i.total_cents, i.sent_at, i.voided_at,
       coalesce(sum(p.amount_cents), 0)::bigint as paid_cents,
       (i.total_cents - coalesce(sum(p.amount_cents), 0))::bigint as balance_cents,
       greatest(0, current_date - i.due_on) as days_past_due,
       case
         when i.voided_at is not null then 'void'
         when i.total_cents - coalesce(sum(p.amount_cents), 0) <= 0 then 'paid'
         when coalesce(sum(p.amount_cents), 0) > 0 then 'partial'
         else 'open'
       end as status
from public.invoices i
left join public.invoice_payments p on p.invoice_id = i.id
group by i.id;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_mc text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.organizations(name, mc_number) values (trim(p_name), nullif(trim(p_mc), '')) returning id into v_org;
  insert into public.memberships(org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  insert into public.doc_requirements(org_id, doc_type) values (v_org, 'pod'), (v_org, 'bol');
  return v_org;
end $$;

create or replace function public.accept_invitations()
returns int language plpgsql security definer set search_path = '' as $$
declare v_email text; v_count int := 0; r record;
begin
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is null then return 0; end if;
  for r in select * from public.invitations where email = v_email and accepted_at is null loop
    insert into public.memberships(org_id, user_id, role) values (r.org_id, auth.uid(), r.role)
      on conflict (org_id, user_id) do nothing;
    update public.invitations set accepted_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create or replace function public.invite_member(p_org uuid, p_email text, p_role public.member_role)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_seats int; v_used int; v_plan public.plan_tier;
begin
  if not public.has_role(p_org, array['owner','admin']::public.member_role[]) then
    raise exception 'forbidden';
  end if;
  if p_role = 'owner' then raise exception 'cannot invite owners'; end if;
  select plan into v_plan from public.organizations where id = p_org;
  v_seats := public.plan_seat_limit(v_plan);
  select (select count(*) from public.memberships where org_id = p_org)
       + (select count(*) from public.invitations where org_id = p_org and accepted_at is null)
    into v_used;
  if v_used >= v_seats then raise exception 'seat limit reached for plan % (% users)', v_plan, v_seats; end if;
  insert into public.invitations(org_id, email, role, invited_by)
  values (p_org, lower(trim(p_email)), p_role, auth.uid())
  on conflict (org_id, email) do update set role = excluded.role
  returning id into v_id;
  return v_id;
end $$;

-- Issue an invoice for a delivered load whose required docs are complete.
create or replace function public.issue_invoice(p_load uuid, p_issued_on date default current_date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.loads; v_org public.organizations; v_total bigint; v_missing public.doc_type[];
  v_terms int; v_id uuid; v_num bigint;
begin
  select * into l from public.loads where id = p_load for update;
  if not found or not public.is_member(l.org_id) then raise exception 'load not found'; end if;
  if not public.has_role(l.org_id, array['owner','admin','billing']::public.member_role[]) then
    raise exception 'forbidden';
  end if;
  if l.status <> 'delivered' then raise exception 'load must be delivered before invoicing (status is %)', l.status; end if;
  if l.customer_id is null then raise exception 'load has no customer'; end if;
  select missing_docs into v_missing from public.load_doc_status where load_id = p_load;
  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'missing required documents: %', array_to_string(v_missing, ', ');
  end if;
  select revenue_cents into v_total from public.load_financials where load_id = p_load;
  if v_total <= 0 then raise exception 'load has no customer charges'; end if;
  select coalesce(c.payment_terms_days, o.default_terms_days) into v_terms
    from public.companies c, public.organizations o where c.id = l.customer_id and o.id = l.org_id;
  -- numbering needs to bypass RLS on organizations (billing role cannot update org)
  v_num := public._next_invoice_number(l.org_id);
  select * into v_org from public.organizations where id = l.org_id;
  insert into public.invoices(org_id, load_id, customer_id, number, issued_on, due_on, total_cents)
  values (l.org_id, l.id, l.customer_id, v_org.invoice_prefix || '-' || v_num, p_issued_on, p_issued_on + v_terms, v_total)
  returning id into v_id;
  update public.loads set status = 'invoiced' where id = l.id;
  return v_id;
end $$;

create or replace function public._next_invoice_number(p_org uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not public.is_member(p_org) then raise exception 'forbidden'; end if;
  update public.organizations set next_invoice_number = next_invoice_number + 1
   where id = p_org returning next_invoice_number - 1 into v;
  return v;
end $$;
revoke execute on function public._next_invoice_number(uuid) from public, anon, authenticated;

-- Mark load paid automatically when its active invoice is fully paid.
create or replace function public.sync_paid_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_load uuid; v_bal bigint;
begin
  select i.load_id, b.balance_cents into v_load, v_bal
    from public.invoices i join public.invoice_balances b on b.invoice_id = i.id
   where i.id = coalesce(new.invoice_id, old.invoice_id) and i.voided_at is null;
  if v_load is null then return null; end if;
  if v_bal <= 0 then
    update public.loads set status = 'paid' where id = v_load and status = 'invoiced';
  else
    update public.loads set status = 'invoiced' where id = v_load and status = 'paid';
  end if;
  return null;
end $$;
create trigger invoice_payments_sync after insert or update or delete on public.invoice_payments
  for each row execute function public.sync_paid_status();

-- New auth user -> profile row
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)))
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
