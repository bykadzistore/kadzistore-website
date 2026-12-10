-- Allow web-only KADZI profiles with a NULL Telegram ID to record website access events.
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

  IF p_channel IS NULL OR p_channel NOT IN ('website','telegram') THEN
    RAISE EXCEPTION 'INVALID_ACCESS_CHANNEL';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.kds_users
    WHERE id = p_user_id AND telegram_user_id IS NOT DISTINCT FROM p_telegram_user_id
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
