-- FreightFlow core schema: multi-tenant (organization = tenant), RLS everywhere,
-- money as integer cents, audit log via triggers.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('owner','admin','dispatcher','billing','viewer');
create type public.company_type as enum ('customer','carrier','both');
create type public.load_status as enum ('quoted','booked','dispatched','in_transit','delivered','invoiced','paid','cancelled','problem');
create type public.stop_type as enum ('pickup','delivery');
create type public.charge_side as enum ('customer','carrier','other');
create type public.charge_kind as enum ('linehaul','fuel','detention','lumper','layover','tonu','accessorial','expense','admin','adjustment');
create type public.doc_type as enum ('rate_confirmation','customer_order','bol','pod','carrier_invoice','receipt','other');
create type public.doc_status as enum ('received','approved','rejected');
create type public.plan_tier as enum ('trial','starter','team','business');

-- ---------------------------------------------------------------------------
-- Organizations & membership
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  mc_number text,
  dot_number text,
  address text,
  phone text,
  email text,
  invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9-]{1,10}$'),
  default_terms_days int not null default 30 check (default_terms_days between 0 and 180),
  next_load_number bigint not null default 1001,
  next_invoice_number bigint not null default 1001,
  -- billing fields: written only by the server (service role) via Stripe webhooks
  plan public.plan_tier not null default 'trial',
  subscription_status text not null default 'trialing',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index memberships_user_idx on public.memberships(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  role public.member_role not null check (role <> 'owner'),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (org_id, email)
);

-- Profiles (display name for activity feeds)
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer, fixed search_path to avoid RLS recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = auth.uid());
$$;

create or replace function public.has_role(p_org uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org and m.user_id = auth.uid() and m.role = any(p_roles));
$$;

create or replace function public.plan_seat_limit(p_plan public.plan_tier)
returns int language sql immutable set search_path = '' as $$
  select case p_plan when 'starter' then 2 when 'team' then 6 when 'business' then 15 else 6 end;
$$;

-- ---------------------------------------------------------------------------
-- Companies (customers & carriers) and contacts
-- ---------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  type public.company_type not null,
  name text not null check (char_length(name) between 1 and 200),
  mc_number text check (mc_number is null or mc_number ~ '^[0-9]{1,8}$'),
  dot_number text check (dot_number is null or dot_number ~ '^[0-9]{1,8}$'),
  address text,
  city text,
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  phone text,
  email text,
  payment_terms_days int check (payment_terms_days is null or payment_terms_days between 0 and 180),
  notes text,
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create index companies_org_type_idx on public.companies(org_id, type, name);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null,
  name text not null,
  title text,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete cascade
);
create index contacts_company_idx on public.contacts(company_id);

create table public.carrier_snapshots (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null,
  fetched_at timestamptz not null default now(),
  source text not null default 'FMCSA QCMobile',
  legal_name text,
  dot_number text,
  allowed_to_operate text,
  common_authority_status text,
  contract_authority_status text,
  broker_authority_status text,
  bipd_insurance_on_file text,
  raw jsonb,
  foreign key (company_id, org_id) references public.companies(id, org_id) on delete cascade
);
create index carrier_snapshots_company_idx on public.carrier_snapshots(company_id, fetched_at desc);

-- ---------------------------------------------------------------------------
-- Loads, stops, charges
-- ---------------------------------------------------------------------------
create table public.loads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_number bigint not null,
  status public.load_status not null default 'booked',
  customer_id uuid,
  carrier_id uuid,
  rep_user_id uuid references auth.users(id) on delete set null,
  equipment text,
  commodity text,
  weight_lbs int check (weight_lbs is null or weight_lbs between 0 and 200000),
  customer_ref text,
  po_number text,
  bol_number text,
  pro_number text,
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, load_number),
  unique (id, org_id),
  foreign key (customer_id, org_id) references public.companies(id, org_id),
  foreign key (carrier_id, org_id) references public.companies(id, org_id)
);
create index loads_org_status_idx on public.loads(org_id, status);
create index loads_org_created_idx on public.loads(org_id, created_at desc);
create index loads_customer_idx on public.loads(customer_id);
create index loads_carrier_idx on public.loads(carrier_id);

create table public.stops (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  seq int not null check (seq between 1 and 50),
  type public.stop_type not null,
  facility text,
  address text,
  city text not null,
  state text not null check (state ~ '^[A-Z]{2}$'),
  zip text,
  window_start timestamptz,
  window_end timestamptz,
  actual_at timestamptz,
  unique (load_id, seq),
  foreign key (load_id, org_id) references public.loads(id, org_id) on delete cascade,
  check (window_end is null or window_start is null or window_end >= window_start)
);

create table public.load_charges (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  side public.charge_side not null,
  kind public.charge_kind not null,
  description text,
  amount_cents bigint not null check (amount_cents between -1000000000 and 1000000000),
  created_at timestamptz not null default now(),
  foreign key (load_id, org_id) references public.loads(id, org_id) on delete cascade,
  -- negative amounts only for explicit adjustments
  check (amount_cents >= 0 or kind = 'adjustment'),
  -- 'expense'/'admin' are costs the broker carries, not billed to anyone
  check ((side = 'other') = (kind in ('expense','admin')) or kind = 'adjustment')
);
create index load_charges_load_idx on public.load_charges(load_id);

-- ---------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  type public.doc_type not null,
  status public.doc_status not null default 'received',
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint check (size_bytes between 0 and 26214400),
  mime_type text,
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  foreign key (load_id, org_id) references public.loads(id, org_id) on delete cascade,
  check (storage_path like org_id::text || '/' || load_id::text || '/%')
);
create index documents_load_idx on public.documents(load_id);

-- Which documents are required before a load can be invoiced.
-- customer_id null = organization default. Customer-specific rows replace the default set.
create table public.doc_requirements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid,
  doc_type public.doc_type not null,
  foreign key (customer_id, org_id) references public.companies(id, org_id) on delete cascade
);
create unique index doc_requirements_uniq on public.doc_requirements(org_id, coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

-- ---------------------------------------------------------------------------
-- Invoices, payments, carrier bills
-- ---------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  customer_id uuid not null,
  number text not null,
  issued_on date not null default current_date,
  due_on date not null,
  total_cents bigint not null check (total_cents >= 0),
  sent_at timestamptz,
  voided_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (org_id, number),
  unique (id, org_id),
  foreign key (load_id, org_id) references public.loads(id, org_id),
  foreign key (customer_id, org_id) references public.companies(id, org_id),
  check (due_on >= issued_on)
);
create unique index invoices_one_active_per_load on public.invoices(load_id) where voided_at is null;

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_on date not null default current_date,
  method text,
  reference text,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, org_id) references public.invoices(id, org_id) on delete cascade
);
create index invoice_payments_invoice_idx on public.invoice_payments(invoice_id);

create table public.carrier_bills (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  load_id uuid not null,
  carrier_id uuid not null,
  amount_cents bigint not null check (amount_cents >= 0),
  received_on date not null default current_date,
  due_on date,
  approved boolean not null default false,
  quick_pay boolean not null default false,
  paid_on date,
  paid_amount_cents bigint check (paid_amount_cents is null or paid_amount_cents >= 0),
  reference text,
  created_at timestamptz not null default now(),
  unique (load_id),
  foreign key (load_id, org_id) references public.loads(id, org_id) on delete cascade,
  foreign key (carrier_id, org_id) references public.companies(id, org_id)
);

-- ---------------------------------------------------------------------------
-- Audit log (append-only; written by triggers only)
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid,
  entity text not null,
  entity_id uuid,
  load_id uuid,
  action text not null,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create index audit_events_org_at_idx on public.audit_events(org_id, at desc);
create index audit_events_load_idx on public.audit_events(load_id, at desc);
