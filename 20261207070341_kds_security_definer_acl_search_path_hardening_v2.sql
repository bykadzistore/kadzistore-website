-- KADZI STORE V79: harden every public SECURITY DEFINER function.
-- Applied to production Supabase project vpuaihznkswrpsqxgcvm on 2026-12-07.
-- Re-runnable: only function grants and two function-level search_path settings change.
-- No user data, balances, orders, listings, payments, or wallet rows are modified.

DO $kds_security_definer_hardening$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature,
           p.proname
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.prokind = 'f'
  LOOP
    IF f.proname IN ('kds_auth_get_profile', 'kds_auth_set_platform_username') THEN
      -- These two self-service profile RPCs are intentionally callable by
      -- authenticated users. Their implementations validate auth.uid().
      EXECUTE pg_catalog.format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.signature
      );
      EXECUTE pg_catalog.format(
        'GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.signature
      );
    ELSE
      -- All other SECURITY DEFINER functions are server-side only.
      EXECUTE pg_catalog.format(
        'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.signature
      );
      EXECUTE pg_catalog.format(
        'GRANT EXECUTE ON FUNCTION %s TO service_role', f.signature
      );
    END IF;
  END LOOP;
END
$kds_security_definer_hardening$;

-- Both function bodies fully schema-qualify their object references, so an
-- empty search_path is compatible and prevents object shadowing.
ALTER FUNCTION public.kds_marketplace_confirm_order(uuid, uuid) SET search_path = '';
ALTER FUNCTION public.kds_record_identity_signal(bigint, text, text, text) SET search_path = '';

-- Verification (run separately in SQL Editor):
-- SELECT
--   count(*) FILTER (WHERE has_function_privilege('anon', p.oid, 'EXECUTE'))
--     AS security_definer_executable_by_anon,
--   count(*) FILTER (
--     WHERE has_function_privilege('authenticated', p.oid, 'EXECUTE')
--       AND p.proname NOT IN ('kds_auth_get_profile', 'kds_auth_set_platform_username')
--   ) AS non_profile_definers_executable_by_authenticated,
--   count(*) FILTER (WHERE NOT has_function_privilege('service_role', p.oid, 'EXECUTE'))
--     AS not_executable_by_service_role,
--   count(*) AS total_security_definer_functions
-- FROM pg_catalog.pg_proc p
-- JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public' AND p.prosecdef = true AND p.prokind = 'f';
-- Expected on the production snapshot: 0, 0, 0, 75.
