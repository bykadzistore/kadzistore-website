-- KADZI STORE V14: support request IP, device identifier and privacy consent.
-- Run once in Supabase SQL Editor after the V14 website files are committed.

alter table public.kds_support_tickets
  add column if not exists ip_address text,
  add column if not exists device_id text,
  add column if not exists device_fingerprint text,
  add column if not exists device_model text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists browser_version text,
  add column if not exists os_name text,
  add column if not exists os_version text,
  add column if not exists user_agent text,
  add column if not exists device_screen text,
  add column if not exists device_timezone text,
  add column if not exists device_privacy_version text,
  add column if not exists device_privacy_accepted_at timestamptz;

create index if not exists kds_support_tickets_ip_created_idx
  on public.kds_support_tickets(ip_address, created_at desc)
  where ip_address is not null;
create index if not exists kds_support_tickets_device_id_created_idx
  on public.kds_support_tickets(device_id, created_at desc)
  where device_id is not null;
create index if not exists kds_support_tickets_fingerprint_created_idx
  on public.kds_support_tickets(device_fingerprint, created_at desc)
  where device_fingerprint is not null;

create table if not exists public.kds_device_privacy_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.kds_users(id) on delete cascade,
  privacy_version text not null,
  accepted_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  unique(user_id, privacy_version)
);

create index if not exists kds_device_privacy_consents_user_version_idx
  on public.kds_device_privacy_consents(user_id, privacy_version);

alter table public.kds_device_privacy_consents enable row level security;
revoke all on public.kds_device_privacy_consents from public, anon, authenticated;
grant select, insert, update, delete on public.kds_device_privacy_consents to service_role;

-- Keep support ticket metadata private: the existing table is service-role-only.
alter table public.kds_support_tickets enable row level security;
revoke all on public.kds_support_tickets from public, anon, authenticated;
grant select, insert, update, delete on public.kds_support_tickets to service_role;

-- Erase technical identifiers 90 days after the support request was created.
create or replace function public.kds_purge_support_device_metadata()
returns void
language plpgsql
set search_path = public
as $$
begin
  update public.kds_support_tickets
  set ip_address = null,
      device_id = null,
      device_fingerprint = null,
      device_model = null,
      device_type = null,
      browser_name = null,
      browser_version = null,
      os_name = null,
      os_version = null,
      user_agent = null,
      device_screen = null,
      device_timezone = null,
      device_privacy_version = null,
      device_privacy_accepted_at = null
  where created_at < now() - interval '90 days'
    and (ip_address is not null or device_id is not null or device_fingerprint is not null or user_agent is not null);

  delete from public.kds_device_privacy_consents
  where accepted_at < now() - interval '90 days';
end;
$$;
revoke all on function public.kds_purge_support_device_metadata() from public, anon, authenticated;
grant execute on function public.kds_purge_support_device_metadata() to service_role;

-- If pg_cron is already enabled, install/replace the daily cleanup job automatically.
-- If pg_cron is not enabled, enable it in Database → Extensions and run the schedule
-- command from SUPABASE_STEP_5_V14.txt.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute 'select cron.unschedule(jobid) from cron.job where jobname = ''kds-support-device-metadata-cleanup''';
    execute 'select cron.schedule(''kds-support-device-metadata-cleanup'', ''0 3 * * *'', ''select public.kds_purge_support_device_metadata();'')';
  end if;
end $$;
