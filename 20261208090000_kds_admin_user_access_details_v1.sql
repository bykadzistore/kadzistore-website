CREATE OR REPLACE FUNCTION public.kds_admin_get_user_access_details(
  p_user_id uuid,
  p_admin_telegram_id bigint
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
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.kds_admins WHERE telegram_user_id = p_admin_telegram_id) THEN
    RAISE EXCEPTION 'ADMIN_NOT_AUTHORIZED';
  END IF;
  SELECT * INTO target FROM public.kds_users WHERE id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;
  SELECT
    COALESCE(jsonb_agg(jsonb_build_object(
      'ip_address', e.ip_address::text, 'device_model', e.device_model,
      'channel', e.channel, 'first_seen_at', e.first_seen_at,
      'last_seen_at', e.last_seen_at, 'seen_count', e.seen_count
    ) ORDER BY e.last_seen_at DESC), '[]'::jsonb),
    COALESCE(jsonb_agg(DISTINCT to_jsonb(e.ip_address::text)) FILTER (WHERE e.ip_address IS NOT NULL), '[]'::jsonb),
    COALESCE(jsonb_agg(DISTINCT to_jsonb(e.device_model)) FILTER (WHERE NULLIF(trim(e.device_model),'') IS NOT NULL), '[]'::jsonb)
  INTO events, ip_list, device_list
  FROM (
    SELECT * FROM kds_private.account_access_events
    WHERE user_id = p_user_id AND last_seen_at >= now() - interval '90 days'
    ORDER BY last_seen_at DESC LIMIT 100
  ) e;
  INSERT INTO public.kds_admin_audit(admin_telegram_id, action, target_type, target_id, details)
  VALUES (p_admin_telegram_id, 'view_user_access_details', 'user', p_user_id,
    jsonb_build_object('event_count',jsonb_array_length(events),'window_days',90,
      'ip_count',jsonb_array_length(ip_list),'device_count',jsonb_array_length(device_list)));
  RETURN jsonb_build_object('user_id',p_user_id,'events',events,
    'ip_addresses',ip_list,'device_models',device_list,'window_days',90);
END;
$function$;
REVOKE ALL ON FUNCTION public.kds_admin_get_user_access_details(uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_admin_get_user_access_details(uuid,bigint) TO service_role;
