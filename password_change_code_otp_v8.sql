-- KADZI STORE V8 — password change confirmation by one-time code.
-- This migration is already applied to production on 2026-12-03.
-- Included in the website ZIP as a history snapshot only; do not rerun during deployment.

create table if not exists public.kds_password_change_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.kds_users(id) on delete cascade,
  channel text not null check (channel in ('email','telegram')),
  code_hash bytea not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  verified_at timestamptz,
  consumed_at timestamptz,
  destination_masked text
);

create index if not exists kds_password_change_challenges_user_recent_idx
  on public.kds_password_change_challenges(user_id, channel, created_at desc);

alter table public.kds_password_change_challenges enable row level security;
revoke all on public.kds_password_change_challenges from public, anon, authenticated;
grant all on public.kds_password_change_challenges to service_role;
