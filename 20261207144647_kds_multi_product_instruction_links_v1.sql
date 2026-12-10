ALTER TABLE public.kds_products
  ADD COLUMN IF NOT EXISTS delivery_instruction_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.kds_order_deliveries
  ADD COLUMN IF NOT EXISTS instruction_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kds_products_delivery_instruction_urls_array_check'
      AND conrelid = 'public.kds_products'::regclass
  ) THEN
    ALTER TABLE public.kds_products
      ADD CONSTRAINT kds_products_delivery_instruction_urls_array_check
      CHECK (
        jsonb_typeof(delivery_instruction_urls) = 'array'
        AND jsonb_array_length(delivery_instruction_urls) <= 10
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kds_order_deliveries_instruction_urls_array_check'
      AND conrelid = 'public.kds_order_deliveries'::regclass
  ) THEN
    ALTER TABLE public.kds_order_deliveries
      ADD CONSTRAINT kds_order_deliveries_instruction_urls_array_check
      CHECK (
        jsonb_typeof(instruction_urls) = 'array'
        AND jsonb_array_length(instruction_urls) <= 10
      );
  END IF;
END $$;

UPDATE public.kds_products
SET delivery_instruction_urls = jsonb_build_array(btrim(delivery_instruction_url))
WHERE delivery_instruction_urls = '[]'::jsonb
  AND nullif(btrim(delivery_instruction_url), '') IS NOT NULL;

UPDATE public.kds_order_deliveries d
SET instruction_urls = CASE
  WHEN jsonb_typeof(p.delivery_instruction_urls) = 'array'
       AND jsonb_array_length(p.delivery_instruction_urls) > 0
    THEN p.delivery_instruction_urls
  WHEN nullif(btrim(d.instruction), '') IS NOT NULL
    THEN jsonb_build_array(btrim(d.instruction))
  WHEN nullif(btrim(p.delivery_instruction_url), '') IS NOT NULL
    THEN jsonb_build_array(btrim(p.delivery_instruction_url))
  ELSE '[]'::jsonb
END
FROM public.kds_orders o
JOIN public.kds_product_plans pp ON pp.id = o.plan_id
JOIN public.kds_products p ON p.id = pp.product_id
WHERE d.order_id = o.id
  AND d.instruction_urls = '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.kds_snapshot_delivery_instruction_urls()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_urls jsonb := '[]'::jsonb;
  v_primary_url text := NULL;
BEGIN
  IF NEW.order_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    CASE
      WHEN jsonb_typeof(p.delivery_instruction_urls) = 'array'
           AND jsonb_array_length(p.delivery_instruction_urls) > 0
        THEN p.delivery_instruction_urls
      WHEN nullif(btrim(p.delivery_instruction_url), '') IS NOT NULL
        THEN jsonb_build_array(btrim(p.delivery_instruction_url))
      ELSE '[]'::jsonb
    END,
    nullif(btrim(p.delivery_instruction_url), '')
  INTO v_urls, v_primary_url
  FROM public.kds_orders o
  JOIN public.kds_product_plans pp ON pp.id = o.plan_id
  JOIN public.kds_products p ON p.id = pp.product_id
  WHERE o.id = NEW.order_id
  LIMIT 1;

  IF coalesce(NEW.instruction_urls, '[]'::jsonb) = '[]'::jsonb THEN
    IF nullif(btrim(NEW.instruction), '') IS NOT NULL
       AND nullif(btrim(NEW.instruction), '') IS DISTINCT FROM v_primary_url THEN
      NEW.instruction_urls := jsonb_build_array(btrim(NEW.instruction));
    ELSE
      NEW.instruction_urls := coalesce(v_urls, '[]'::jsonb);
    END IF;
  END IF;

  IF jsonb_typeof(NEW.instruction_urls) = 'array'
     AND jsonb_array_length(NEW.instruction_urls) > 0 THEN
    NEW.instruction := NEW.instruction_urls ->> 0;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_snapshot_delivery_instruction_urls()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_snapshot_delivery_instruction_urls()
  TO service_role;

DROP TRIGGER IF EXISTS kds_snapshot_delivery_instruction_urls_trg
  ON public.kds_order_deliveries;

CREATE TRIGGER kds_snapshot_delivery_instruction_urls_trg
BEFORE INSERT OR UPDATE ON public.kds_order_deliveries
FOR EACH ROW
EXECUTE FUNCTION public.kds_snapshot_delivery_instruction_urls();

COMMENT ON COLUMN public.kds_products.delivery_instruction_urls IS
  'Up to 10 HTTPS guide URLs configured by the store administrator.';
COMMENT ON COLUMN public.kds_order_deliveries.instruction_urls IS
  'Snapshot of the product guide URLs copied to the order when it is fulfilled.';
