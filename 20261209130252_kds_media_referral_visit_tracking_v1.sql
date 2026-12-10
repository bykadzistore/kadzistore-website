ALTER TABLE public.kds_media_partners
  ADD COLUMN IF NOT EXISTS referral_visits_total bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_visits_pending integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_visit_notification_last_sent_at timestamptz;

ALTER TABLE public.kds_notification_settings
  ADD COLUMN IF NOT EXISTS media_referral_visits boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.kds_media_partner_register_visit(p_referral_code text)
RETURNS TABLE (
  should_notify boolean,
  recipient_chat_id bigint,
  batch_count integer,
  total_visits bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_partner_id uuid;
  v_telegram_user_id bigint;
  v_total_visits bigint := 0;
  v_pending integer := 0;
  v_last_sent timestamptz;
  v_chat_id bigint;
  v_master_enabled boolean := false;
  v_category_enabled boolean := true;
  v_should_notify boolean := false;
  v_batch_count integer := 0;
BEGIN
  IF p_referral_code IS NULL OR p_referral_code !~ '^[A-Za-z0-9_-]{12,64}$' THEN
    RETURN QUERY SELECT false, NULL::bigint, 0, 0::bigint;
    RETURN;
  END IF;

  SELECT mp.user_id, u.telegram_user_id,
         mp.referral_visits_total, mp.referral_visits_pending,
         mp.referral_visit_notification_last_sent_at
    INTO v_partner_id, v_telegram_user_id, v_total_visits, v_pending, v_last_sent
    FROM public.kds_users AS u
    JOIN public.kds_media_partners AS mp ON mp.user_id = u.id
   WHERE u.referral_code = p_referral_code
     AND mp.status = 'active'
   FOR UPDATE OF mp;

  IF v_partner_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::bigint, 0, 0::bigint;
    RETURN;
  END IF;

  UPDATE public.kds_media_partners
     SET referral_visits_total = COALESCE(referral_visits_total, 0) + 1,
         updated_at = pg_catalog.now()
   WHERE user_id = v_partner_id
   RETURNING referral_visits_total, referral_visits_pending,
             referral_visit_notification_last_sent_at
        INTO v_total_visits, v_pending, v_last_sent;

  SELECT COALESCE(ns.telegram_notifications_enabled, false),
         COALESCE(ns.media_referral_visits, true),
         bs.chat_id
    INTO v_master_enabled, v_category_enabled, v_chat_id
    FROM (SELECT 1) AS seed
    LEFT JOIN public.kds_notification_settings AS ns ON ns.user_id = v_partner_id
    LEFT JOIN public.kds_bot_subscribers AS bs
      ON bs.telegram_user_id = v_telegram_user_id
     AND bs.is_active = true;

  IF v_master_enabled AND v_category_enabled AND v_chat_id IS NOT NULL THEN
    IF v_last_sent IS NULL OR v_last_sent <= pg_catalog.now() - interval '60 seconds' THEN
      v_batch_count := COALESCE(v_pending, 0) + 1;
      v_should_notify := true;
      UPDATE public.kds_media_partners
         SET referral_visits_pending = 0,
             referral_visit_notification_last_sent_at = pg_catalog.now(),
             updated_at = pg_catalog.now()
       WHERE user_id = v_partner_id;
    ELSE
      UPDATE public.kds_media_partners
         SET referral_visits_pending = COALESCE(referral_visits_pending, 0) + 1,
             updated_at = pg_catalog.now()
       WHERE user_id = v_partner_id;
    END IF;
  ELSE
    UPDATE public.kds_media_partners
       SET referral_visits_pending = 0,
           updated_at = pg_catalog.now()
     WHERE user_id = v_partner_id;
  END IF;

  RETURN QUERY SELECT v_should_notify,
                      CASE WHEN v_should_notify THEN v_chat_id ELSE NULL::bigint END,
                      v_batch_count,
                      v_total_visits;
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_media_partner_register_visit(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_media_partner_register_visit(text) TO service_role;
