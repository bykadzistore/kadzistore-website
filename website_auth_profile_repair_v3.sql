-- KADZI STORE website auth/profile repair v3.
-- Applied to project vpuaihznkswrpsqxgcvm on 2026-12-03.
-- Safe additive/function-only repair: no balances, wallet rows, Telegram IDs or usernames are changed.

CREATE OR REPLACE FUNCTION public.kds_auth_create_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_platform_username text;
  v_first_name text;
  v_kds_user_id uuid;
  v_privacy text;
  v_agreement text;
BEGIN
  v_platform_username := nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'platform_username','')), '');
  IF v_platform_username IS NOT NULL AND v_platform_username !~ '^[A-Za-z0-9_]{3,24}$' THEN
    RAISE EXCEPTION 'PLATFORM_USERNAME_INVALID';
  END IF;

  v_first_name := nullif(pg_catalog.btrim(coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    ''
  )), '');

  INSERT INTO public.kds_users(auth_user_id,platform_username,first_name)
  VALUES(new.id,v_platform_username,v_first_name)
  ON CONFLICT (auth_user_id) WHERE auth_user_id IS NOT NULL DO NOTHING;

  SELECT id INTO v_kds_user_id
  FROM public.kds_users
  WHERE auth_user_id=new.id;

  IF v_kds_user_id IS NULL THEN
    RAISE EXCEPTION 'KDS_PROFILE_CREATE_FAILED';
  END IF;

  v_privacy := coalesce(new.raw_user_meta_data->>'kds_privacy_version','');
  v_agreement := coalesce(new.raw_user_meta_data->>'kds_agreement_version','');

  IF v_privacy='2026-12-02-2' AND v_agreement='2026-12-02-1' THEN
    INSERT INTO public.kds_legal_acceptances(
      user_id,privacy_policy_version,user_agreement_version,acceptance_channel
    )
    VALUES(v_kds_user_id,v_privacy,v_agreement,'web')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.kds_auth_get_profile()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user public.kds_users%rowtype;
  v_legal boolean;
  v_first_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_user
  FROM public.kds_users
  WHERE auth_user_id=auth.uid();

  -- Repair only the authenticated caller's own KADZI row if an older Auth user
  -- exists without the companion KADZI profile.
  IF NOT FOUND THEN
    v_first_name := nullif(pg_catalog.btrim(coalesce(
      auth.jwt()->'user_metadata'->>'full_name',
      auth.jwt()->'user_metadata'->>'name',
      ''
    )), '');

    INSERT INTO public.kds_users(auth_user_id,first_name)
    VALUES(auth.uid(),v_first_name)
    ON CONFLICT (auth_user_id) WHERE auth_user_id IS NOT NULL DO NOTHING;

    SELECT * INTO v_user
    FROM public.kds_users
    WHERE auth_user_id=auth.uid();
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'KDS_PROFILE_NOT_FOUND';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.kds_legal_acceptances la
    WHERE la.user_id=v_user.id
      AND la.privacy_policy_version='2026-12-02-2'
      AND la.user_agreement_version='2026-12-02-1'
      AND la.acceptance_channel='web'
  ) INTO v_legal;

  RETURN jsonb_build_object(
    'kds_id',v_user.id,
    'platform_username',v_user.platform_username,
    'telegram_user_id',v_user.telegram_user_id,
    'created_at',v_user.created_at,
    'legal_accepted',v_legal
  );
END;
$function$;
