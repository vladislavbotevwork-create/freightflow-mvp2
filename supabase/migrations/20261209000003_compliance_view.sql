-- One-query carrier compliance roll-up for lists and the loads page (faster than per-table fetches).
-- For each coverage only the newest policy counts (a renewal replaces the old one).
create or replace view public.carrier_compliance with (security_invoker = true) as
with latest as (
  select distinct on (company_id, coverage) company_id, coverage, expires_on
  from public.carrier_insurance
  order by company_id, coverage, expires_on desc
)
select c.id as company_id, c.org_id,
       (select min(l.expires_on) from latest l where l.company_id = c.id) as policy_expires_on,
       (select count(*) from latest l where l.company_id = c.id)::int as coverages,
       (select min(t.insurance_expires_on) from public.trucks t where t.carrier_id = c.id and t.active) as truck_expires_on,
       (select count(*) from public.trucks t where t.carrier_id = c.id and t.active)::int as active_trucks,
       (select count(distinct d.truck_id) from public.truck_duplicates d join public.trucks t on t.id = d.truck_id
         where t.carrier_id = c.id)::int as duplicate_trucks
from public.companies c
where c.type in ('carrier','both');

revoke all on public.carrier_compliance from anon;
