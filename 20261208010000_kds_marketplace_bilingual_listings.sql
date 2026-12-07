-- KADZI STORE V83: bilingual marketplace listing content and post-payment messages.
-- The same schema change has already been applied to the connected Supabase project.
-- IF NOT EXISTS keeps this migration safe to run against that project again.

alter table public.kds_marketplace_listings
  add column if not exists title_en text not null default '',
  add column if not exists short_description_en text not null default '',
  add column if not exists description_en text not null default '',
  add column if not exists post_payment_message_ru text not null default '',
  add column if not exists post_payment_message_en text not null default '';

comment on column public.kds_marketplace_listings.title_en is
  'Seller-entered English listing title.';
comment on column public.kds_marketplace_listings.short_description_en is
  'Seller-entered English short description.';
comment on column public.kds_marketplace_listings.description_en is
  'Seller-entered English full description.';
comment on column public.kds_marketplace_listings.post_payment_message_ru is
  'Russian system message shown to the buyer in the order chat after successful payment.';
comment on column public.kds_marketplace_listings.post_payment_message_en is
  'English system message shown to the buyer in the order chat after successful payment.';
