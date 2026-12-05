-- KADZI STORE: manual partner tiers based on verified channel subscribers.
-- Migration was applied to Supabase project vpuaihznkswrpsqxgcvm on 2026-12-05.

ALTER TABLE public.kds_media_partners
  ADD COLUMN IF NOT EXISTS verified_subscribers integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS subscribers_verified_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.kds_media_partners'::regclass
      AND conname = 'kds_media_partners_verified_subscribers_check'
  ) THEN
    ALTER TABLE public.kds_media_partners
      ADD CONSTRAINT kds_media_partners_verified_subscribers_check
      CHECK (verified_subscribers >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.kds_media_partners.verified_subscribers IS
  'Subscriber count manually verified by a KADZI administrator; it is used for manual START/PRO/VIP tier assignment.';
COMMENT ON COLUMN public.kds_media_partners.subscribers_verified_at IS
  'Timestamp of the last manual subscriber-count verification.';

-- Clear any legacy pending view-based downgrade metadata. Existing tiers stay as-is.
UPDATE public.kds_media_partners
SET pending_tier = NULL,
    pending_percent = NULL,
    grace_until = NULL,
    views_valid_until = NULL,
    below_start_since = NULL,
    updated_at = now()
WHERE pending_tier IS NOT NULL
   OR pending_percent IS NOT NULL
   OR grace_until IS NOT NULL
   OR views_valid_until IS NOT NULL
   OR below_start_since IS NOT NULL;

CREATE OR REPLACE FUNCTION public.kds_media_award_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  o public.kds_marketplace_orders%rowtype;
  p public.kds_media_partners%rowtype;
  rid uuid;
  fee numeric;
  award numeric;
BEGIN
  SELECT * INTO o
  FROM public.kds_marketplace_orders
  WHERE id = p_order_id;

  IF NOT FOUND OR o.status <> 'confirmed' THEN
    RETURN;
  END IF;

  SELECT referred_by_user_id INTO rid
  FROM public.kds_users
  WHERE id = o.buyer_id;

  IF rid IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO p
  FROM public.kds_media_partners
  WHERE user_id = rid;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- The administrator controls tier, rate and partner status manually.
  -- Subscriber changes and optional view statistics never cause automatic downgrades.
  IF p.status <> 'active' OR p.tier IS NULL OR p.commission_percent <= 0 THEN
    RETURN;
  END IF;

  fee := greatest(0, round((o.total_rub - o.seller_total_rub)::numeric, 2));
  award := round(o.total_rub * p.commission_percent / 100, 2);

  IF fee <= 0 OR award <= 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.kds_media_commissions(
    partner_user_id, order_id, buyer_user_id, platform_fee_rub,
    commission_percent, amount_rub, tier_at_award, status, hold_until
  )
  VALUES(
    p.user_id, o.id, o.buyer_id, fee,
    p.commission_percent, award, p.tier, 'held',
    coalesce(o.hold_release_at, now() + interval '48 hours')
  )
  ON CONFLICT(order_id) DO NOTHING;
END
$function$;
