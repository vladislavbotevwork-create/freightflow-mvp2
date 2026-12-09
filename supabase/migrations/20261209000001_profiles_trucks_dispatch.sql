-- Customer profile fields, carrier insurance + trucks + carrier files, per-load people (dispatchers, sold by, booked by).

-- ---------------------------------------------------------------------------
-- Customer profile
-- ---------------------------------------------------------------------------
alter table public.companies
  add column category text check (category is null or category in
    ('shipper','manufacturer','distributor','retailer','freight_forwarder','broker','other')),
  add column lead_source text check (lead_source is null or lead_source in
    ('referral','cold_call','email','load_board','website','social','existing_relationship','trade_show','other')),
  add column lead_source_detail text check (lead_source_detail is null or char_length(lead_source_detail) <= 2000),
  add column relationship_status text not null default 'active' check (relationship_status in ('prospect','active','on_hold','inactive')),
  add column zip text check (zip is null or zip ~ '^[0-9]{5}(-[0-9]{4})?$'),
  add column website text,
  add column credit_limit_cents bigint check (credit_limit_cents is null or credit_limit_cents between 0 and 100000000000),
  add column account_owner_id uuid references auth.users(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Carrier insurance policies
-- ---------------------------------------------------------------------------
create table public.carrier_insurance (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null,
  coverage text not null check (coverage in ('auto_liability','cargo','general_liability','physical_damage','workers_comp','other')),
  insurer_name text not null check (char_length(insurer_name) between 1 and 200),
  policy_number text,
  limit_cents bigint check (limit_cents is null or limit_cents between 0 and 100000000000),
  effective_on date,
  expires_on date not null,
  agent_name text,
  agent_phone text,
  agent_email text,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  verification_note text,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete cascade,
  check (effective_on is null or expires_on >= effective_on)
);
create index carrier_insurance_company_idx on public.carrier_insurance(company_id, expires_on);
create index carrier_insurance_org_exp_idx on public.carrier_insurance(org_id, expires_on);

-- ---------------------------------------------------------------------------
-- Trucks / trailers per carrier (each with its own insurance)
-- ---------------------------------------------------------------------------
create table public.trucks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  carrier_id uuid not null,
  unit_number text,
  kind text not null default 'tractor' check (kind in ('tractor','trailer','straight_truck','other')),
  equipment text,
  vin text check (vin is null or vin ~ '^[A-Z0-9]{5,17}$'),
  plate text check (plate is null or plate ~ '^[A-Z0-9]{1,10}$'),
  plate_state text check (plate_state is null or plate_state ~ '^[A-Z]{2}$'),
  year int check (year is null or year between 1950 and 2100),
  make text,
  insurer_name text,
  policy_number text,
  insurance_expires_on date,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, org_id),
  foreign key (carrier_id, org_id) references public.companies(id, org_id) on delete cascade,
  check (unit_number is not null or vin is not null or plate is not null)
);
create index trucks_carrier_idx on public.trucks(carrier_id);
create index trucks_org_vin_idx on public.trucks(org_id, vin) where vin is not null;
create index trucks_org_plate_idx on public.trucks(org_id, plate, plate_state) where plate is not null;
create index trucks_org_exp_idx on public.trucks(org_id, insurance_expires_on) where active;

-- Same VIN, or same plate + state, on more than one truck record in the org (possibly under different carriers).
create or replace view public.truck_duplicates with (security_invoker = true) as
select t.id as truck_id, t.org_id, o.id as other_truck_id, o.carrier_id as other_carrier_id,
       case when t.vin is not null and o.vin = t.vin then 'vin' else 'plate' end as match_on
from public.trucks t
join public.trucks o on o.org_id = t.org_id and o.id <> t.id
 and ((t.vin is not null and o.vin = t.vin)
   or (t.plate is not null and o.plate = t.plate and o.plate_state is not distinct from t.plate_state));

-- ---------------------------------------------------------------------------
-- Carrier files: certificates of insurance, W-9, agreements, truck papers.
-- Storage path: <org_id>/carriers/<company_id>/<uuid>-<file>
-- ---------------------------------------------------------------------------
create table public.carrier_documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null,
  insurance_id uuid,
  truck_id uuid,
  type text not null check (type in ('coi','w9','carrier_agreement','authority','truck_insurance','registration','other')),
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint check (size_bytes between 0 and 26214400),
  mime_type text,
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete cascade,
  foreign key (insurance_id, org_id) references public.carrier_insurance(id, org_id) on delete set null (insurance_id),
  foreign key (truck_id, org_id) references public.trucks(id, org_id) on delete set null (truck_id),
  check (storage_path like org_id::text || '/carriers/' || company_id::text || '/%')
);
create index carrier_documents_company_idx on public.carrier_documents(company_id, uploaded_at desc);

-- ---------------------------------------------------------------------------
-- People on a load
--   rep_user_id            (existing) = who sold the load to the customer
--   carrier_booked_by_id   = who booked the truck with the carrier
--   main_dispatcher_id     = the one person managing the move
--   load_dispatchers       = everyone responsible for the load (main dispatcher included)
-- ---------------------------------------------------------------------------
alter table public.loads
  add column main_dispatcher_id uuid references auth.users(id) on delete set null,
  add column carrier_booked_by_id uuid references auth.users(id) on delete set null,
  add column truck_id uuid,
  add constraint loads_truck_fk foreign key (truck_id, org_id) references public.trucks(id, org_id) on delete set null (truck_id);
create index loads_main_dispatcher_idx on public.loads(org_id, main_dispatcher_id);

create table public.load_dispatchers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (load_id, user_id),
  foreign key (load_id, org_id) references public.loads(id, org_id) on delete cascade
);
create index load_dispatchers_user_idx on public.load_dispatchers(org_id, user_id);

-- People on a load must belong to the load's organization; the truck must belong to the load's carrier.
create or replace function public.guard_load_people()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.main_dispatcher_id is not null and (tg_op = 'INSERT' or new.main_dispatcher_id is distinct from old.main_dispatcher_id)
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.main_dispatcher_id) then
    raise exception 'main dispatcher must be a member of your team';
  end if;
  if new.carrier_booked_by_id is not null and (tg_op = 'INSERT' or new.carrier_booked_by_id is distinct from old.carrier_booked_by_id)
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.carrier_booked_by_id) then
    raise exception 'booked-by must be a member of your team';
  end if;
  if new.rep_user_id is not null and (tg_op = 'INSERT' or new.rep_user_id is distinct from old.rep_user_id)
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.rep_user_id) then
    raise exception 'sold-by must be a member of your team';
  end if;
  -- carrier changed but truck didn't: the old truck no longer applies
  if tg_op = 'UPDATE' and new.carrier_id is distinct from old.carrier_id and new.truck_id is not distinct from old.truck_id then
    new.truck_id := null;
  end if;
  if new.truck_id is not null and not exists (
       select 1 from public.trucks t where t.id = new.truck_id and t.carrier_id = new.carrier_id) then
    raise exception 'that truck belongs to a different carrier';
  end if;
  return new;
end $$;
create trigger loads_people_guard before insert or update on public.loads
  for each row execute function public.guard_load_people();

-- The main dispatcher is always one of the responsible dispatchers.
create or replace function public.sync_main_dispatcher()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.main_dispatcher_id is not null and (tg_op = 'INSERT' or new.main_dispatcher_id is distinct from old.main_dispatcher_id) then
    insert into public.load_dispatchers(org_id, load_id, user_id)
    values (new.org_id, new.id, new.main_dispatcher_id)
    on conflict (load_id, user_id) do nothing;
  end if;
  return null;
end $$;
create trigger loads_main_dispatcher_sync after insert or update of main_dispatcher_id on public.loads
  for each row execute function public.sync_main_dispatcher();

create or replace function public.guard_load_dispatcher()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.user_id) then
    raise exception 'dispatcher must be a member of your team';
  end if;
  return new;
end $$;
create trigger load_dispatchers_guard before insert or update on public.load_dispatchers
  for each row execute function public.guard_load_dispatcher();

-- Customer account owner must be on the team too.
create or replace function public.guard_company_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_owner_id is not null and (tg_op = 'INSERT' or new.account_owner_id is distinct from old.account_owner_id)
     and not exists (select 1 from public.memberships m where m.org_id = new.org_id and m.user_id = new.account_owner_id) then
    raise exception 'account owner must be a member of your team';
  end if;
  return new;
end $$;
create trigger companies_owner_guard before insert or update on public.companies
  for each row execute function public.guard_company_owner();

-- Truck must belong to a carrier company.
create or replace function public.guard_truck_carrier()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.companies c where c.id = new.carrier_id and c.type in ('carrier','both')) then
    raise exception 'trucks can only be added to carriers';
  end if;
  return new;
end $$;
create trigger trucks_carrier_guard before insert or update of carrier_id on public.trucks
  for each row execute function public.guard_truck_carrier();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.carrier_insurance enable row level security;
alter table public.trucks            enable row level security;
alter table public.carrier_documents enable row level security;
alter table public.load_dispatchers  enable row level security;

do $$
declare
  t text; writers text; i int;
  spec text[][] := array[
    array['carrier_insurance', 'owner,admin,dispatcher,billing'],
    array['trucks',            'owner,admin,dispatcher,billing'],
    array['load_dispatchers',  'owner,admin,dispatcher']
  ];
begin
  for i in 1 .. array_length(spec, 1) loop
    t := spec[i][1];
    writers := '{' || spec[i][2] || '}';
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (public.is_member(org_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.has_role(org_id, %2$L::public.member_role[]))', t, writers);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (public.has_role(org_id, %2$L::public.member_role[])) with check (public.has_role(org_id, %2$L::public.member_role[]))', t, writers);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (public.has_role(org_id, %2$L::public.member_role[]))', t, writers);
  end loop;
end $$;

create policy carrier_documents_select on public.carrier_documents for select to authenticated using (public.is_member(org_id));
create policy carrier_documents_insert on public.carrier_documents for insert to authenticated
  with check (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]));
create policy carrier_documents_update on public.carrier_documents for update to authenticated
  using (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]))
  with check (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]));
create policy carrier_documents_delete on public.carrier_documents for delete to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]));

revoke all on public.carrier_insurance, public.trucks, public.carrier_documents, public.load_dispatchers, public.truck_duplicates from anon;

-- Audit
do $$
declare t text;
begin
  foreach t in array array['carrier_insurance','trucks','carrier_documents','load_dispatchers'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row()', t, t);
  end loop;
end $$;

-- Trigger functions are not callable by clients.
revoke execute on function public.guard_load_people(), public.sync_main_dispatcher(), public.guard_load_dispatcher(),
  public.guard_company_owner(), public.guard_truck_carrier() from public, anon, authenticated;
