-- KADZI STORE: bind product ratings to a fulfilled order and add marketplace review moderation.
-- Store ratings remain genuine 1..5 star values. Marketplace hidden reviews are retained for audit/history
-- but excluded from public seller rating calculations by the marketplace Edge Function.

ALTER TABLE public.kds_product_ratings
  ADD COLUMN IF NOT EXISTS order_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'kds_product_ratings_order_id_fkey'
      AND conrelid = 'public.kds_product_ratings'::regclass
  ) THEN
    ALTER TABLE public.kds_product_ratings
      ADD CONSTRAINT kds_product_ratings_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.kds_orders(id) ON DELETE SET NULL;
  END IF;
END;
$migration$;

-- Existing product ratings are associated with the most recent fulfilled order
-- by the same buyer for the rated product, so order-number moderation also works
-- for previously submitted ratings.
WITH latest_fulfilled_order AS (
  SELECT DISTINCT ON (o.user_id, pp.product_id)
         o.user_id,
         pp.product_id,
         o.id AS order_id
  FROM public.kds_orders AS o
  JOIN public.kds_product_plans AS pp ON pp.id = o.plan_id
  WHERE o.status = 'fulfilled'
  ORDER BY o.user_id, pp.product_id,
           o.fulfilled_at DESC NULLS LAST,
           o.created_at DESC,
           o.id DESC
)
UPDATE public.kds_product_ratings AS r
SET order_id = latest.order_id
FROM latest_fulfilled_order AS latest
WHERE r.order_id IS NULL
  AND r.user_id = latest.user_id
  AND r.product_id = latest.product_id;

CREATE UNIQUE INDEX IF NOT EXISTS kds_product_ratings_order_id_uidx
  ON public.kds_product_ratings(order_id)
  WHERE order_id IS NOT NULL;

ALTER TABLE public.kds_marketplace_reviews
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS hidden_at timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_by_telegram_id bigint,
  ADD COLUMN IF NOT EXISTS hidden_reason text;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kds_marketplace_reviews_hidden_reason_check'
      AND conrelid = 'public.kds_marketplace_reviews'::regclass
  ) THEN
    ALTER TABLE public.kds_marketplace_reviews
      ADD CONSTRAINT kds_marketplace_reviews_hidden_reason_check
      CHECK (hidden_reason IS NULL OR char_length(hidden_reason) <= 1000);
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS kds_marketplace_reviews_visible_seller_idx
  ON public.kds_marketplace_reviews(reviewed_user_id, created_at DESC)
  WHERE is_hidden = false;

-- Dedicated compact RPC for the Store catalog. Every rating from 1 through 5
-- participates in both the average and the distribution.
CREATE OR REPLACE FUNCTION public.kds_store_product_meta_v2(
  p_user_id uuid,
  p_product_ids uuid[]
)
RETURNS TABLE (
  product_id uuid,
  rating_average numeric,
  rating_count bigint,
  my_rating integer,
  can_rate boolean,
  rating_distribution jsonb
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  WITH target_products AS (
    SELECT DISTINCT unnest(coalesce(p_product_ids, ARRAY[]::uuid[])) AS product_id
  ),
  rating_summary AS (
    SELECT r.product_id,
           round(avg(r.stars)::numeric, 2) AS rating_average,
           count(*)::bigint AS rating_count,
           jsonb_build_object(
             '1', count(*) FILTER (WHERE r.stars = 1),
             '2', count(*) FILTER (WHERE r.stars = 2),
             '3', count(*) FILTER (WHERE r.stars = 3),
             '4', count(*) FILTER (WHERE r.stars = 4),
             '5', count(*) FILTER (WHERE r.stars = 5)
           ) AS rating_distribution
    FROM public.kds_product_ratings AS r
    JOIN target_products AS t ON t.product_id = r.product_id
    GROUP BY r.product_id
  ),
  own_ratings AS (
    SELECT r.product_id, max(r.stars)::integer AS my_rating
    FROM public.kds_product_ratings AS r
    JOIN target_products AS t ON t.product_id = r.product_id
    WHERE r.user_id = p_user_id
    GROUP BY r.product_id
  ),
  eligible_products AS (
    SELECT DISTINCT pp.product_id
    FROM public.kds_orders AS o
    JOIN public.kds_product_plans AS pp ON pp.id = o.plan_id
    JOIN target_products AS t ON t.product_id = pp.product_id
    WHERE o.user_id = p_user_id
      AND o.status = 'fulfilled'
  )
  SELECT t.product_id,
         rs.rating_average,
         coalesce(rs.rating_count, 0)::bigint,
         own.my_rating,
         (ep.product_id IS NOT NULL) AS can_rate,
         coalesce(rs.rating_distribution, '{"1":0,"2":0,"3":0,"4":0,"5":0}'::jsonb)
  FROM target_products AS t
  LEFT JOIN rating_summary AS rs ON rs.product_id = t.product_id
  LEFT JOIN own_ratings AS own ON own.product_id = t.product_id
  LEFT JOIN eligible_products AS ep ON ep.product_id = t.product_id;
$function$;

REVOKE ALL ON FUNCTION public.kds_store_product_meta_v2(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_store_product_meta_v2(uuid, uuid[]) TO service_role;
