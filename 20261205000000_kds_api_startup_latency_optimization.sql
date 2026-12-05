-- KADZI STORE API latency optimization.
-- Edge Functions kds-web v41, kds-api-v9 v107 and kds-marketplace v185
-- were deployed separately. This migration records the matching database changes.

CREATE OR REPLACE FUNCTION public.kds_web_get_auth_context_v1(p_auth_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_user record;
  v_legal boolean;
  v_admin boolean;
BEGIN
  IF COALESCE(
    NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', ''),
    current_setting('request.jwt.claim.role', true),
    ''
  ) <> 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  SELECT id, telegram_user_id, username, first_name
  INTO v_user
  FROM public.kds_users
  WHERE auth_user_id = p_auth_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.kds_legal_acceptances
    WHERE user_id = v_user.id
      AND privacy_policy_version = '2026-12-02-2'
      AND user_agreement_version = '2026-12-02-1'
      AND acceptance_channel = 'web'
  ) INTO v_legal;

  SELECT EXISTS (
    SELECT 1
    FROM public.kds_admins
    WHERE telegram_user_id = v_user.telegram_user_id
  ) INTO v_admin;

  RETURN pg_catalog.jsonb_build_object(
    'user', pg_catalog.jsonb_build_object(
      'id', v_user.id,
      'telegram_user_id', v_user.telegram_user_id,
      'username', v_user.username,
      'first_name', v_user.first_name
    ),
    'legal_accepted', COALESCE(v_legal, false),
    'is_admin', COALESCE(v_admin, false)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_web_get_auth_context_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_web_get_auth_context_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.kds_marketplace_get_user_context_v1(
  p_telegram_user_id bigint,
  p_auth_user_id uuid,
  p_username text,
  p_first_name text,
  p_require_web_consent boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_user record;
  v_legal boolean := true;
BEGIN
  IF COALESCE(
    NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', ''),
    current_setting('request.jwt.claim.role', true),
    ''
  ) <> 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  IF (p_telegram_user_id IS NULL) = (p_auth_user_id IS NULL) THEN
    RAISE EXCEPTION 'ONE_AUTH_ID_REQUIRED';
  END IF;

  IF p_telegram_user_id IS NOT NULL THEN
    UPDATE public.kds_users
    SET username = p_username,
        first_name = p_first_name,
        updated_at = pg_catalog.now()
    WHERE telegram_user_id = p_telegram_user_id
      AND (username IS DISTINCT FROM p_username OR first_name IS DISTINCT FROM p_first_name)
    RETURNING id, telegram_user_id, auth_user_id, platform_username, username, first_name,
      avatar_path, balance_rub, topup_balance_rub, earnings_balance_rub,
      seller_earnings_balance_rub, frozen_balance_rub
    INTO v_user;

    IF NOT FOUND THEN
      SELECT id, telegram_user_id, auth_user_id, platform_username, username, first_name,
        avatar_path, balance_rub, topup_balance_rub, earnings_balance_rub,
        seller_earnings_balance_rub, frozen_balance_rub
      INTO v_user
      FROM public.kds_users
      WHERE telegram_user_id = p_telegram_user_id
      LIMIT 1;
    END IF;
  ELSE
    SELECT id, telegram_user_id, auth_user_id, platform_username, username, first_name,
      avatar_path, balance_rub, topup_balance_rub, earnings_balance_rub,
      seller_earnings_balance_rub, frozen_balance_rub
    INTO v_user
    FROM public.kds_users
    WHERE auth_user_id = p_auth_user_id
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_require_web_consent THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.kds_legal_acceptances
      WHERE user_id = v_user.id
        AND privacy_policy_version = '2026-12-02-2'
        AND user_agreement_version = '2026-12-02-1'
        AND acceptance_channel = 'web'
    ) INTO v_legal;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'user', pg_catalog.to_jsonb(v_user),
    'legal_accepted', COALESCE(v_legal, false)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_marketplace_get_user_context_v1(bigint,uuid,text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_marketplace_get_user_context_v1(bigint,uuid,text,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.kds_record_account_access_event(
  p_user_id uuid,
  p_telegram_user_id bigint,
  p_ip_address inet,
  p_device_model text,
  p_user_agent text,
  p_channel text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_model text;
BEGIN
  v_role := COALESCE(
    NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', ''),
    current_setting('request.jwt.claim.role', true),
    ''
  );
  IF v_role <> 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_REQUIRED';
  END IF;

  IF p_channel NOT IN ('website','telegram') THEN
    RAISE EXCEPTION 'INVALID_ACCESS_CHANNEL';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.kds_users
    WHERE id = p_user_id AND telegram_user_id = p_telegram_user_id
  ) THEN
    RAISE EXCEPTION 'USER_ID_MISMATCH';
  END IF;

  v_model := NULLIF(LEFT(BTRIM(COALESCE(p_device_model,'')),100),'');
  IF LOWER(COALESCE(v_model,'')) IN ('android','iphone','ipad','unknown','k','generic','') THEN
    v_model := NULL;
  END IF;
  IF p_ip_address IS NULL AND v_model IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO kds_private.account_access_events (
    user_id, telegram_user_id, ip_address, device_model, user_agent, channel,
    first_seen_at, last_seen_at, seen_count
  ) VALUES (
    p_user_id, p_telegram_user_id, p_ip_address, v_model,
    LEFT(COALESCE(p_user_agent,''),500), p_channel, now(), now(), 1
  )
  ON CONFLICT (user_id, ip_address, device_model, channel)
  DO UPDATE SET
    last_seen_at = EXCLUDED.last_seen_at,
    seen_count = LEAST(kds_private.account_access_events.seen_count + 1, 2147483647),
    user_agent = COALESCE(NULLIF(EXCLUDED.user_agent,''), kds_private.account_access_events.user_agent)
  WHERE kds_private.account_access_events.last_seen_at < now() - interval '10 minutes';
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_record_account_access_event(uuid,bigint,inet,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_record_account_access_event(uuid,bigint,inet,text,text,text) TO service_role;
