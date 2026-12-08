-- FMCSA out-of-service flag (documented QCMobile element outOfService).
alter table public.carrier_snapshots add column out_of_service text;
