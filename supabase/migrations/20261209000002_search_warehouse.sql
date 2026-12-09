-- Pickup / delivery reference numbers, warehouse (cross-dock / transload / storage) stops and their costs, load search.

alter type public.stop_type add value if not exists 'warehouse';
alter type public.charge_kind add value if not exists 'transload';
alter type public.charge_kind add value if not exists 'storage';

-- New enum values can't be used as enum literals in the same transaction, so checks compare ::text.
alter table public.stops
  add column reference_number text check (reference_number is null or char_length(reference_number) <= 100),
  add column contact_phone text,
  add column notes text check (notes is null or char_length(notes) <= 2000),
  add column warehouse_service text check (warehouse_service is null or warehouse_service in ('cross_dock','transload','storage','other')),
  add column pallets int check (pallets is null or pallets between 0 and 10000),
  add column storage_days int check (storage_days is null or storage_days between 0 and 365),
  add constraint stops_warehouse_fields check (type::text = 'warehouse' or (warehouse_service is null and storage_days is null));
create index stops_org_ref_idx on public.stops(org_id, reference_number) where reference_number is not null;
create index stops_load_type_idx on public.stops(load_id, type);

-- Transload and storage can be billed to the customer, paid to the carrier, or paid by you to a warehouse.
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.load_charges'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%expense%admin%'
  loop
    execute format('alter table public.load_charges drop constraint %I', c);
  end loop;
end $$;
alter table public.load_charges add constraint load_charges_side_kind check (
  kind::text in ('adjustment','transload','storage')
  or (side = 'other') = (kind::text in ('expense','admin')));

-- ---------------------------------------------------------------------------
-- Load search. security invoker: the caller's RLS decides what is visible.
-- p_q matches load #, customer ref, PO, BOL, PRO, pickup/delivery/warehouse reference numbers,
-- facility names, stop cities, customer and carrier names, carrier MC, truck unit / plate.
-- ---------------------------------------------------------------------------
create or replace function public.search_loads(
  p_q text default null,
  p_statuses text[] default null,
  p_customer uuid default null,
  p_carrier uuid default null,
  p_dispatcher uuid default null,
  p_origin text default null,
  p_destination text default null,
  p_pickup_from date default null,
  p_pickup_to date default null,
  p_equipment text default null,
  p_warehouse boolean default null,
  p_limit int default 300)
returns setof uuid
language sql stable security invoker set search_path = '' as $$
  with params as (
    select nullif(trim(p_q), '') as q,
           '%' || replace(replace(replace(coalesce(trim(p_q), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
           nullif(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), '') as digits,
           nullif(trim(p_origin), '') as origin,
           nullif(trim(p_destination), '') as dest
  )
  select l.id
  from public.loads l
  cross join params p
  left join public.companies cu on cu.id = l.customer_id
  left join public.companies ca on ca.id = l.carrier_id
  where (p_statuses is null or l.status::text = any(p_statuses))
    and (p_customer is null or l.customer_id = p_customer)
    and (p_carrier is null or l.carrier_id = p_carrier)
    and (p_equipment is null or l.equipment = p_equipment)
    and (p_dispatcher is null or exists (
          select 1 from public.load_dispatchers d where d.load_id = l.id and d.user_id = p_dispatcher))
    and (p_warehouse is null or p_warehouse = exists (
          select 1 from public.stops s where s.load_id = l.id and s.type::text = 'warehouse'))
    and (p.origin is null or exists (
          select 1 from public.stops s where s.load_id = l.id and s.type::text = 'pickup'
             and (s.state = upper(p.origin) or s.city ilike p.origin || '%' or s.zip like p.origin || '%')))
    and (p.dest is null or exists (
          select 1 from public.stops s where s.load_id = l.id and s.type::text = 'delivery'
             and (s.state = upper(p.dest) or s.city ilike p.dest || '%' or s.zip like p.dest || '%')))
    and (p_pickup_from is null or exists (
          select 1 from public.stops s where s.load_id = l.id and s.type::text = 'pickup'
             and coalesce(s.actual_at, s.window_start) >= p_pickup_from::timestamp))
    and (p_pickup_to is null or exists (
          select 1 from public.stops s where s.load_id = l.id and s.type::text = 'pickup'
             and coalesce(s.actual_at, s.window_start) < (p_pickup_to + 1)::timestamp))
    and (p.q is null
      or l.load_number::text = ltrim(p.q, '#')
      or l.customer_ref ilike p.pat or l.po_number ilike p.pat or l.bol_number ilike p.pat or l.pro_number ilike p.pat
      or cu.name ilike p.pat or ca.name ilike p.pat
      or (p.digits is not null and (ca.mc_number = p.digits or ca.dot_number = p.digits))
      or exists (select 1 from public.stops s where s.load_id = l.id
                  and (s.reference_number ilike p.pat or s.facility ilike p.pat or s.city ilike p.pat))
      or exists (select 1 from public.trucks t where t.id = l.truck_id
                  and (t.unit_number ilike p.pat or t.plate ilike p.pat or t.vin ilike p.pat)))
  order by l.load_number desc
  limit least(greatest(coalesce(p_limit, 300), 1), 1000);
$$;

revoke execute on function public.search_loads(text, text[], uuid, uuid, uuid, text, text, date, date, text, boolean, int) from public, anon;
grant execute on function public.search_loads(text, text[], uuid, uuid, uuid, text, text, date, date, text, boolean, int) to authenticated;
