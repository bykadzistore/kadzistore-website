-- Shared iOS certificate instruction-file snapshot.
-- The single ios-certificates product owns the guide for every game section.

ALTER TABLE public.kds_products
  ADD COLUMN IF NOT EXISTS delivery_instruction_file_path text;

ALTER TABLE public.kds_order_deliveries
  ADD COLUMN IF NOT EXISTS instruction_file_path text;

COMMENT ON COLUMN public.kds_products.delivery_instruction_file_path IS
  'Private Storage path for the shared iOS certificate instruction file.';

COMMENT ON COLUMN public.kds_order_deliveries.instruction_file_path IS
  'Snapshot of the shared product instruction file path at delivery creation time.';

CREATE OR REPLACE FUNCTION public.kds_snapshot_delivery_instruction_file()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.instruction_file_path IS NULL THEN
    SELECT p.delivery_instruction_file_path
      INTO NEW.instruction_file_path
    FROM public.kds_orders o
    JOIN public.kds_product_plans pp ON pp.id = o.plan_id
    JOIN public.kds_products p ON p.id = pp.product_id
    WHERE o.id = NEW.order_id;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_snapshot_delivery_instruction_file() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_snapshot_delivery_instruction_file() TO service_role;

DROP TRIGGER IF EXISTS kds_snapshot_delivery_instruction_file_trg
  ON public.kds_order_deliveries;

CREATE TRIGGER kds_snapshot_delivery_instruction_file_trg
BEFORE INSERT OR UPDATE ON public.kds_order_deliveries
FOR EACH ROW
EXECUTE FUNCTION public.kds_snapshot_delivery_instruction_file();
