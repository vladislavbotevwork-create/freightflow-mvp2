-- Row Level Security: default deny, membership-based access, role-based writes.

alter table public.organizations     enable row level security;
alter table public.memberships       enable row level security;
alter table public.invitations       enable row level security;
alter table public.profiles          enable row level security;
alter table public.companies         enable row level security;
alter table public.contacts          enable row level security;
alter table public.carrier_snapshots enable row level security;
alter table public.loads             enable row level security;
alter table public.stops             enable row level security;
alter table public.load_charges      enable row level security;
alter table public.documents         enable row level security;
alter table public.doc_requirements  enable row level security;
alter table public.invoices          enable row level security;
alter table public.invoice_payments  enable row level security;
alter table public.carrier_bills     enable row level security;
alter table public.audit_events      enable row level security;

-- Organizations: members read; owner/admin update non-billing columns only.
create policy org_select on public.organizations for select to authenticated using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_role(id, array['owner','admin']::public.member_role[]))
  with check (public.has_role(id, array['owner','admin']::public.member_role[]));
revoke update on public.organizations from authenticated, anon;
grant update (name, mc_number, dot_number, address, phone, email, invoice_prefix, default_terms_days)
  on public.organizations to authenticated;
revoke insert, delete on public.organizations from authenticated, anon; -- created via create_organization()

-- Memberships: members see their org's members; owner/admin can change roles or remove non-owners.
create policy mem_select on public.memberships for select to authenticated using (public.is_member(org_id));
create policy mem_update on public.memberships for update to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]) and role <> 'owner')
  with check (public.has_role(org_id, array['owner','admin']::public.member_role[]) and role <> 'owner');
create policy mem_delete on public.memberships for delete to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]) and role <> 'owner');
revoke insert on public.memberships from authenticated, anon; -- via RPCs only

-- Invitations: owner/admin read and delete; created via invite_member().
create policy inv_select on public.invitations for select to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]));
create policy inv_delete on public.invitations for delete to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]));
revoke insert, update on public.invitations from authenticated, anon;

-- Profiles: you, and people who share an org with you.
create policy prof_select on public.profiles for select to authenticated using (
  user_id = auth.uid() or exists (
    select 1 from public.memberships a join public.memberships b on a.org_id = b.org_id
    where a.user_id = auth.uid() and b.user_id = profiles.user_id));
create policy prof_update on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Generic pattern for tenant tables.
do $$
declare
  t text;
  writers text;
  spec text[][] := array[
    array['companies',        'owner,admin,dispatcher,billing'],
    array['contacts',         'owner,admin,dispatcher,billing'],
    array['carrier_snapshots','owner,admin,dispatcher'],
    array['loads',            'owner,admin,dispatcher'],
    array['stops',            'owner,admin,dispatcher'],
    array['load_charges',     'owner,admin,dispatcher,billing'],
    array['doc_requirements', 'owner,admin'],
    array['invoices',         'owner,admin,billing'],
    array['invoice_payments', 'owner,admin,billing'],
    array['carrier_bills',    'owner,admin,billing']
  ];
  i int;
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

-- Billing role may update load status to delivered/invoiced/paid? Keep simple:
-- billing can update loads only via issue_invoice() and payment trigger (security definer / invoker paths).
create policy loads_update_billing on public.loads for update to authenticated
  using (public.has_role(org_id, array['billing']::public.member_role[]))
  with check (public.has_role(org_id, array['billing']::public.member_role[]) and status in ('delivered','invoiced','paid'));

-- Invoices are never hard-deleted (void instead).
drop policy invoices_delete on public.invoices;
-- Snapshots are evidence; never edited.
drop policy carrier_snapshots_update on public.carrier_snapshots;
drop policy carrier_snapshots_delete on public.carrier_snapshots;

-- Documents: any non-viewer member uploads; owner/admin delete; status by owner/admin/billing/dispatcher.
create policy documents_select on public.documents for select to authenticated using (public.is_member(org_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]));
create policy documents_update on public.documents for update to authenticated
  using (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]))
  with check (public.has_role(org_id, array['owner','admin','dispatcher','billing']::public.member_role[]));
create policy documents_delete on public.documents for delete to authenticated
  using (public.has_role(org_id, array['owner','admin']::public.member_role[]));

-- Audit: members read; nobody writes directly.
create policy audit_select on public.audit_events for select to authenticated using (public.is_member(org_id));
revoke insert, update, delete on public.audit_events from authenticated, anon;

-- Anonymous users get nothing.
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, path = <org_id>/<load_id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400,
        array['application/pdf','image/jpeg','image/png','image/heic','image/webp'])
on conflict (id) do nothing;

create policy docs_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy docs_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents'
              and public.has_role(((storage.foldername(name))[1])::uuid,
                                  array['owner','admin','dispatcher','billing']::public.member_role[]));
create policy docs_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents'
         and public.has_role(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.member_role[]));
