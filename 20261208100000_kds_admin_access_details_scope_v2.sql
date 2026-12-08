CREATE OR REPLACE FUNCTION public.kds_admin_get_user_access_details(
  p_user_id uuid,
  p_admin_telegram_id bigint,
  p_include_all boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  target public.kds_users%rowtype;
  events jsonb;
  ip_list jsonb;
  device_list jsonb;
  event_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.kds_admins WHERE telegram_user_id = p_admin_telegram_id) THEN
    RAISE EXCEPTION 'ADMIN_NOT_AUTHORIZED';
  END IF;
  SELECT * INTO target FROM public.kds_users WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;

  WITH selected_events AS (
    SELECT e.* FROM kds_private.account_access_events e
    WHERE e.user_id = p_user_id
    ORDER BY e.last_seen_at DESC
    LIMIT CASE WHEN p_include_all THEN 2147483647 ELSE 3 END
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'ip_address', e.ip_address::text,
      'device_model', e.device_model,
      'channel', e.channel,
      'first_seen_at', e.first_seen_at,
      'last_seen_at', e.last_seen_at,
      'seen_count', e.seen_count
    ) ORDER BY e.last_seen_at DESC), '[]'::jsonb), COUNT(*)::integer
  INTO events, event_count FROM selected_events e;

  WITH selected_events AS (
    SELECT e.ip_address, e.last_seen_at FROM kds_private.account_access_events e
    WHERE e.user_id = p_user_id
    ORDER BY e.last_seen_at DESC
    LIMIT CASE WHEN p_include_all THEN 2147483647 ELSE 3 END
  ), ips AS (
    SELECT ip_address::text AS value, MAX(last_seen_at) AS last_seen
    FROM selected_events WHERE ip_address IS NOT NULL GROUP BY ip_address
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(value) ORDER BY last_seen DESC), '[]'::jsonb)
  INTO ip_list FROM ips;

  WITH selected_events AS (
    SELECT e.device_model, e.last_seen_at FROM kds_private.account_access_events e
    WHERE e.user_id = p_user_id
    ORDER BY e.last_seen_at DESC
    LIMIT CASE WHEN p_include_all THEN 2147483647 ELSE 3 END
  ), devices AS (
    SELECT device_model AS value, MAX(last_seen_at) AS last_seen
    FROM selected_events
    WHERE NULLIF(trim(device_model),'') IS NOT NULL GROUP BY device_model
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(value) ORDER BY last_seen DESC), '[]'::jsonb)
  INTO device_list FROM devices;

  INSERT INTO public.kds_admin_audit(admin_telegram_id, action, target_type, target_id, details)
  VALUES (p_admin_telegram_id, 'view_user_access_details', 'user', p_user_id,
    jsonb_build_object('event_count', event_count,
      'scope', CASE WHEN p_include_all THEN 'all_history' ELSE 'latest_3' END,
      'ip_count', jsonb_array_length(ip_list),
      'device_count', jsonb_array_length(device_list)));

  RETURN jsonb_build_object('user_id', p_user_id, 'events', events,
    'ip_addresses', ip_list, 'device_models', device_list,
    'scope', CASE WHEN p_include_all THEN 'all_history' ELSE 'latest_3' END);
END;
$function$;
REVOKE ALL ON FUNCTION public.kds_admin_get_user_access_details(uuid,bigint,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_admin_get_user_access_details(uuid,bigint,boolean) TO service_role;
DROP FUNCTION IF EXISTS public.kds_admin_get_user_access_details(uuid,bigint);
