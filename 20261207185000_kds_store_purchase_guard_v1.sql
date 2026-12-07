-- KADZI STORE purchase guard.
-- Prevents an order from being created when its product has no delivery guide
-- or is marked as waiting for an update / under maintenance.
-- This is enforced in PostgreSQL so a caller cannot bypass the storefront UI.

CREATE OR REPLACE FUNCTION public.kds_guard_store_purchase()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_product public.kds_products%ROWTYPE;
  v_status text;
BEGIN
  SELECT p.*
  INTO v_product
  FROM public.kds_product_plans AS pp
  JOIN public.kds_products AS p ON p.id = pp.product_id
  WHERE pp.id = NEW.plan_id
  FOR SHARE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND';
  END IF;

  v_status := lower(btrim(coalesce(v_product.notice_status, '')));
  IF v_status IN ('ожидает обновления', 'технические работы') THEN
    RAISE EXCEPTION 'PRODUCT_TEMPORARILY_UNAVAILABLE';
  END IF;

  IF nullif(btrim(coalesce(v_product.delivery_instruction_url, '')), '') IS NULL
     AND nullif(btrim(coalesce(v_product.delivery_instruction_file_path, '')), '') IS NULL THEN
    RAISE EXCEPTION 'PRODUCT_INSTRUCTION_REQUIRED';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS kds_orders_store_purchase_guard ON public.kds_orders;
CREATE TRIGGER kds_orders_store_purchase_guard
BEFORE INSERT OR UPDATE OF plan_id
ON public.kds_orders
FOR EACH ROW
EXECUTE FUNCTION public.kds_guard_store_purchase();

REVOKE ALL ON FUNCTION public.kds_guard_store_purchase() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_guard_store_purchase() TO service_role;

COMMENT ON FUNCTION public.kds_guard_store_purchase() IS
  'Rejects KADZI Store orders when the product guide is missing or the product is temporarily unavailable.';
