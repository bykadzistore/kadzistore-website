-- KADZI MARKET: anonymous price offers and per-user price alerts.
create table if not exists public.kds_marketplace_price_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.kds_marketplace_listings(id) on delete cascade,
  buyer_id uuid not null references public.kds_users(id) on delete cascade,
  offered_price_rub numeric(14,3) not null check (offered_price_rub > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kds_marketplace_price_offers_listing_buyer_key unique (listing_id, buyer_id)
);
create index if not exists kds_marketplace_price_offers_listing_price_idx
  on public.kds_marketplace_price_offers (listing_id, offered_price_rub)
  where is_active = true;
alter table public.kds_marketplace_price_offers enable row level security;
revoke all on public.kds_marketplace_price_offers from anon, authenticated;
grant all on public.kds_marketplace_price_offers to service_role;

create table if not exists public.kds_marketplace_price_alerts (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.kds_marketplace_listings(id) on delete cascade,
  user_id uuid not null references public.kds_users(id) on delete cascade,
  target_price_rub numeric(14,3) not null check (target_price_rub > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notified_at timestamptz,
  constraint kds_marketplace_price_alerts_listing_user_key unique (listing_id, user_id)
);
create index if not exists kds_marketplace_price_alerts_active_target_idx
  on public.kds_marketplace_price_alerts (listing_id, target_price_rub)
  where is_active = true;
alter table public.kds_marketplace_price_alerts enable row level security;
revoke all on public.kds_marketplace_price_alerts from anon, authenticated;
grant all on public.kds_marketplace_price_alerts to service_role;

alter table public.kds_notification_settings
  add column if not exists marketplace_price_offers boolean not null default true,
  add column if not exists marketplace_price_alerts boolean not null default true;
