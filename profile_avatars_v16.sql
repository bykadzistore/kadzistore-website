-- KADZI STORE V16: shared user avatars stored in the existing private Supabase Storage bucket.
-- The existing kds-marketplace-media bucket is reused. No new bucket or external image provider is required.

alter table public.kds_users
  add column if not exists avatar_path text;

comment on column public.kds_users.avatar_path is
  'Private Supabase Storage path for the shared KADZI STORE account avatar.';
