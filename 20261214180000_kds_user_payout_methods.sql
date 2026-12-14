-- KADZI STORE: persistent payout methods per authenticated account.
-- This migration mirrors the schema already applied to the connected Supabase project.
create table if not exists public.kds_user_payout_methods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.kds_users(id) on delete cascade,
  method text not null check (method in ('usdt','gram','sbp','bank_card')),
  network text,
  wallet_address text,
  phone text,
  bank_name text,
  card_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kds_user_payout_methods_fields_check check (
    (method = 'usdt' and nullif(btrim(wallet_address),'') is not null and network in ('TRC20','BEP20'))
    or (method = 'gram' and nullif(btrim(wallet_address),'') is not null and (network is null or network = 'TON'))
    or (method = 'sbp' and nullif(btrim(phone),'') is not null and nullif(btrim(bank_name),'') is not null)
    or (method = 'bank_card' and nullif(btrim(card_number),'') is not null)
  )
);
create unique index if not exists uq_kds_user_payout_methods_user_method on public.kds_user_payout_methods(user_id,method);
create index if not exists idx_kds_user_payout_methods_user_updated on public.kds_user_payout_methods(user_id,updated_at desc);
create or replace function public.kds_current_app_user_id() returns uuid language sql stable security definer set search_path=public,pg_temp as $$ select u.id from public.kds_users u where u.auth_user_id=auth.uid() limit 1 $$;
revoke all on function public.kds_current_app_user_id() from public;
grant execute on function public.kds_current_app_user_id() to authenticated;
alter table public.kds_user_payout_methods enable row level security;
drop policy if exists "Users can view own payout methods" on public.kds_user_payout_methods;
create policy "Users can view own payout methods" on public.kds_user_payout_methods for select to authenticated using(user_id=(select public.kds_current_app_user_id()));
drop policy if exists "Users can insert own payout methods" on public.kds_user_payout_methods;
create policy "Users can insert own payout methods" on public.kds_user_payout_methods for insert to authenticated with check(user_id=(select public.kds_current_app_user_id()));
drop policy if exists "Users can update own payout methods" on public.kds_user_payout_methods;
create policy "Users can update own payout methods" on public.kds_user_payout_methods for update to authenticated using(user_id=(select public.kds_current_app_user_id())) with check(user_id=(select public.kds_current_app_user_id()));
drop policy if exists "Users can delete own payout methods" on public.kds_user_payout_methods;
create policy "Users can delete own payout methods" on public.kds_user_payout_methods for delete to authenticated using(user_id=(select public.kds_current_app_user_id()));
grant select,insert,update,delete on public.kds_user_payout_methods to authenticated;
revoke all on public.kds_user_payout_methods from anon;
create or replace function public.kds_touch_payout_method_updated_at() returns trigger language plpgsql set search_path=public,pg_temp as $$ begin new.updated_at=now(); return new; end $$;
drop trigger if exists trg_kds_user_payout_methods_updated_at on public.kds_user_payout_methods;
create trigger trg_kds_user_payout_methods_updated_at before update on public.kds_user_payout_methods for each row execute function public.kds_touch_payout_method_updated_at();
