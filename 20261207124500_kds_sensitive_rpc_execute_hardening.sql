-- KADZI STORE security hardening: restrict sensitive SECURITY DEFINER RPCs.
-- Apply once to Supabase project vpuaihznkswrpsqxgcvm.
-- This migration changes function EXECUTE grants only; it does not modify balances,
-- orders, users, listings, wallet rows, or existing business data.

DO $kds_hardening$
DECLARE
  v_signature text;
  v_proc regprocedure;
BEGIN
  -- These functions are server-only. The public browser must call the trusted
  -- Edge/API layer, which authenticates the Telegram/Web user before invoking them.
  FOREACH v_signature IN ARRAY ARRAY[
    'public.kds_request_withdrawal(bigint,numeric,text,text)',
    'public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text)',
    'public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text,text)',
    'public.kds_auto_fulfill_key(uuid,bigint)',
    'public.kds_media_award_order(uuid)',
    'public.kds_purge_support_device_metadata()',
    'public.kds_snapshot_delivery_instruction_file()',
    'public.kds_web_get_auth_context_v1(uuid)',
    'public.kds_marketplace_get_user_context_v1(bigint,uuid,text,text,boolean)',
    'public.kds_record_account_access_event(uuid,bigint,inet,text,text,text)',
    'public.kds_store_product_meta_v1(uuid,uuid[])',
    'public.kds_marketplace_top_games_v1()'
  ] LOOP
    v_proc := pg_catalog.to_regprocedure(v_signature);
    IF v_proc IS NOT NULL THEN
      EXECUTE pg_catalog.format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_proc
      );
      EXECUTE pg_catalog.format(
        'GRANT EXECUTE ON FUNCTION %s TO service_role', v_proc
      );
    END IF;
  END LOOP;

  -- These two RPCs are intentionally called by the signed-in website client.
  -- Keep them available to authenticated users only; the functions themselves
  -- enforce auth.uid() and only read/update the caller's own profile.
  FOREACH v_signature IN ARRAY ARRAY[
    'public.kds_auth_get_profile()',
    'public.kds_auth_set_platform_username(text)'
  ] LOOP
    v_proc := pg_catalog.to_regprocedure(v_signature);
    IF v_proc IS NOT NULL THEN
      EXECUTE pg_catalog.format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_proc
      );
      EXECUTE pg_catalog.format(
        'GRANT EXECUTE ON FUNCTION %s TO authenticated', v_proc
      );
    END IF;
  END LOOP;

  -- Trigger functions are intentionally left untouched: they are not callable
  -- through PostgREST as ordinary RPCs, and changing their ACLs is unnecessary.
END;
$kds_hardening$;

-- Post-deployment verification query (run separately in SQL Editor):
-- SELECT p.oid::regprocedure AS function_name,
--        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
--        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
--        has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_execute
-- FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.proname IN (
--   'kds_request_withdrawal','kds_admin_fulfill_order','kds_auto_fulfill_key',
--   'kds_media_award_order','kds_auth_get_profile','kds_auth_set_platform_username'
-- ) ORDER BY 1;
