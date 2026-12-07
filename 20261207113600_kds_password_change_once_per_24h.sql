alter table public.kds_password_change_challenges
  add column if not exists completed_at timestamptz;

create index if not exists kds_password_change_completed_user_idx
  on public.kds_password_change_challenges (user_id, completed_at desc)
  where completed_at is not null;
