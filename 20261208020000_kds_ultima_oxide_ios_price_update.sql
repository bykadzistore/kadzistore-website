-- KADZI STORE V93: Ultima iOS price adjustment for Oxide
-- Idempotent: only changes the two specified old prices.
update public.kds_product_plans pl
set price_rub = case
  when pl.duration_days = 1 then 250
  when pl.duration_days = 7 then 1000
  else pl.price_rub
end
from public.kds_products p
where p.id = pl.product_id
  and p.slug = 'ultima'
  and p.game_category = 'Oxide Survival Island'
  and p.platform = 'iOS'
  and (
    (pl.duration_days = 1 and pl.price_rub = 255)
    or (pl.duration_days = 7 and pl.price_rub = 1020)
  );
