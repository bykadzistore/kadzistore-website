-- KADZI MARKET V57
-- Fixed-price items: seller price >= 1 RUB and buyer order >= 1 RUB.
-- Per-unit currencies: fractional unit rate is allowed, but buyer order >= 10 RUB.
-- Rapira Online "Донат по ID" is a fixed package; buyer order >= 10 RUB.

CREATE OR REPLACE FUNCTION public.kds_marketplace_apply_seller_markup()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.seller_unit_price_rub IS NULL THEN
      NEW.seller_unit_price_rub := NEW.unit_price_rub;
    END IF;
    IF NEW.seller_unit_price_rub IS NULL OR NEW.seller_unit_price_rub <= 0
       OR (NEW.pricing_mode <> 'per_g' AND NEW.seller_unit_price_rub < 1) THEN
      RAISE EXCEPTION 'LISTING_PRICE_MINIMUM_1_RUB';
    END IF;
    NEW.unit_price_rub := pg_catalog.round(NEW.seller_unit_price_rub * 1.10, 3);
  ELSIF NEW.seller_unit_price_rub IS DISTINCT FROM OLD.seller_unit_price_rub THEN
    IF NEW.seller_unit_price_rub IS NULL OR NEW.seller_unit_price_rub <= 0
       OR (NEW.pricing_mode <> 'per_g' AND NEW.seller_unit_price_rub < 1) THEN
      RAISE EXCEPTION 'LISTING_PRICE_MINIMUM_1_RUB';
    END IF;
    NEW.unit_price_rub := pg_catalog.round(NEW.seller_unit_price_rub * 1.10, 3);
  ELSIF NEW.unit_price_rub IS DISTINCT FROM OLD.unit_price_rub THEN
    NEW.seller_unit_price_rub := NEW.unit_price_rub;
    IF NEW.seller_unit_price_rub IS NULL OR NEW.seller_unit_price_rub <= 0
       OR (NEW.pricing_mode <> 'per_g' AND NEW.seller_unit_price_rub < 1) THEN
      RAISE EXCEPTION 'LISTING_PRICE_MINIMUM_1_RUB';
    END IF;
    NEW.unit_price_rub := pg_catalog.round(NEW.seller_unit_price_rub * 1.10, 3);
  END IF;

  IF NEW.seller_unit_price_rub IS NULL OR NEW.seller_unit_price_rub <= 0
     OR (NEW.pricing_mode <> 'per_g' AND NEW.seller_unit_price_rub < 1) THEN
    RAISE EXCEPTION 'LISTING_PRICE_MINIMUM_1_RUB';
  END IF;
  RETURN NEW;
END;
$function$;

ALTER TABLE public.kds_marketplace_listings
  DROP CONSTRAINT IF EXISTS kds_marketplace_listings_seller_price_min_1_check;
ALTER TABLE public.kds_marketplace_listings
  ADD CONSTRAINT kds_marketplace_listings_seller_price_min_1_check
  CHECK (seller_unit_price_rub IS NOT NULL AND seller_unit_price_rub > 0
         AND (seller_unit_price_rub >= 1 OR pricing_mode = 'per_g'));

CREATE OR REPLACE FUNCTION public.kds_marketplace_validate_listing_minimum()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  required_total numeric(18,2);
  actual_total numeric(18,2);
  should_validate boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    should_validate := true;
  ELSE
    should_validate :=
      NEW.seller_unit_price_rub IS DISTINCT FROM OLD.seller_unit_price_rub
      OR NEW.unit_price_rub IS DISTINCT FROM OLD.unit_price_rub
      OR NEW.min_quantity IS DISTINCT FROM OLD.min_quantity
      OR NEW.pricing_mode IS DISTINCT FROM OLD.pricing_mode
      OR (NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status);
  END IF;

  IF NOT should_validate THEN
    RETURN NEW;
  END IF;

  IF NEW.seller_unit_price_rub IS NULL OR NEW.seller_unit_price_rub <= 0
     OR NEW.unit_price_rub IS NULL OR NEW.unit_price_rub <= 0
     OR (NEW.pricing_mode <> 'per_g' AND NEW.seller_unit_price_rub < 1) THEN
    RAISE EXCEPTION 'LISTING_PRICE_MINIMUM_1_RUB';
  END IF;

  required_total := CASE WHEN
    NEW.pricing_mode = 'per_g'
    OR EXISTS (
      SELECT 1
      FROM public.kds_marketplace_categories c
      JOIN public.kds_games g ON g.id = c.game_id
      WHERE c.id = NEW.category_id
        AND c.game_id = NEW.game_id
        AND lower(g.slug) LIKE '%rapira%'
        AND lower(c.category_name) LIKE '%донат%'
    )
    THEN 10 ELSE 1 END;
  actual_total := pg_catalog.ceil(NEW.unit_price_rub * NEW.min_quantity * 100) / 100;

  IF actual_total < required_total THEN
    IF required_total = 10 THEN
      RAISE EXCEPTION 'MINIMUM_ORDER_10_RUB';
    ELSE
      RAISE EXCEPTION 'MINIMUM_ORDER_1_RUB';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS kds_marketplace_z_validate_listing_minimum
  ON public.kds_marketplace_listings;
CREATE TRIGGER kds_marketplace_z_validate_listing_minimum
BEFORE INSERT OR UPDATE OF seller_unit_price_rub, unit_price_rub, min_quantity, pricing_mode, status
ON public.kds_marketplace_listings
FOR EACH ROW
EXECUTE FUNCTION public.kds_marketplace_validate_listing_minimum();

-- Update the existing purchase RPC while retaining its wallet and escrow logic.
DO $migration$
DECLARE
  function_sql text;
  old_rule text := 'if total<10 then raise exception ''MINIMUM_ORDER_10_RUB''; end if;';
  old_per_g_rule text := 'if total < (case when l.pricing_mode = ''per_g'' then 10 else 1 end) then
    if l.pricing_mode = ''per_g'' then raise exception ''MINIMUM_ORDER_10_RUB''; else raise exception ''MINIMUM_ORDER_1_RUB''; end if;
  end if;';
  new_rule text := 'minimum_ten := l.pricing_mode = ''per_g'' OR EXISTS (
    SELECT 1
    FROM public.kds_marketplace_categories c
    JOIN public.kds_games g ON g.id = c.game_id
    WHERE c.id = l.category_id
      AND c.game_id = l.game_id
      AND lower(g.slug) LIKE ''%rapira%''
      AND lower(c.category_name) LIKE ''%донат%''
  );
  if total < (case when minimum_ten then 10 else 1 end) then
    if minimum_ten then raise exception ''MINIMUM_ORDER_10_RUB'';
    else raise exception ''MINIMUM_ORDER_1_RUB''; end if;
  end if;';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.kds_marketplace_purchase(uuid,uuid,integer,boolean)'::regprocedure
  ) INTO function_sql;

  IF pg_catalog.strpos(function_sql, 'minimum_ten :=') = 0 THEN
    IF pg_catalog.strpos(function_sql, '  earnings_spent numeric(18,2);') = 0 THEN
      RAISE EXCEPTION 'Could not safely add minimum_ten variable to purchase RPC';
    END IF;
    function_sql := pg_catalog.replace(
      function_sql,
      '  earnings_spent numeric(18,2);',
      '  earnings_spent numeric(18,2);' || chr(10) || '  minimum_ten boolean;'
    );

    IF pg_catalog.strpos(function_sql, old_rule) > 0 THEN
      function_sql := pg_catalog.replace(function_sql, old_rule, new_rule);
    ELSIF pg_catalog.strpos(function_sql, old_per_g_rule) > 0 THEN
      function_sql := pg_catalog.replace(function_sql, old_per_g_rule, new_rule);
    ELSE
      RAISE EXCEPTION 'Could not safely update purchase RPC minimum-order rule';
    END IF;
    EXECUTE function_sql;
  END IF;
END;
$migration$;
