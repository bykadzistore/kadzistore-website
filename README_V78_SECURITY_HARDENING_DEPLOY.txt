KADZI STORE V78 - SENSITIVE RPC SECURITY HARDENING

BASE
- KADZI_STORE_V77_AUTH_PROVIDER_FIX.zip
- Existing site UI, sign-in flows, catalog, marketplace, wallet display and payment flow are preserved.

WHAT WAS FIXED IN THE SOURCE PACKAGE
1. Added supabase/migrations/20261207124500_kds_sensitive_rpc_execute_hardening.sql.
2. Sensitive financial and fulfillment RPC functions are restricted to service_role:
   - kds_request_withdrawal
   - both kds_admin_fulfill_order overloads
   - kds_auto_fulfill_key
   - kds_media_award_order
   - server context, bootstrap and maintenance RPCs listed in the migration
3. Profile RPCs remain available to authenticated users only:
   - kds_auth_get_profile
   - kds_auth_set_platform_username
4. Trigger-only profile/nickname helper functions have direct EXECUTE privileges revoked.
5. Added the corresponding explicit service_role-only grants to the standalone withdrawal SQL and fulfillment SQL snapshots, so those files do not reintroduce broad client access if reused.
6. No frontend JavaScript/HTML was changed. The published website interface and its existing RPC call flow remain unchanged.

REQUIRED SUPABASE STEP
This is a database permission change. A GitHub Pages/Vercel commit alone does NOT apply it.
1. Open Supabase Dashboard for project vpuaihznkswrpsqxgcvm.
2. Open SQL Editor.
3. Paste and run the complete contents of:
   supabase/migrations/20261207124500_kds_sensitive_rpc_execute_hardening.sql
4. Run the verification query at the bottom of that migration separately.
Expected results:
- Sensitive server RPCs: anon_execute = false; authenticated_execute = false; service_role_execute = true.
- kds_auth_get_profile and kds_auth_set_platform_username: anon_execute = false; authenticated_execute = true.

IMPORTANT SERVER-SIDE REQUIREMENT
The browser must never receive the Supabase service-role key. The Edge/API endpoint handling request_withdrawal must derive the Telegram account ID from verified Telegram initData (or a verified website session), not trust a user ID supplied by the browser. This archive does not contain the deployed kds-api-v9 / kds-admin Edge Function source, so that server-side identity binding could not be independently audited or changed here.

TESTS AND SCOPE
- The migration uses exact function signatures and is safe to run again.
- The migration changes EXECUTE permissions only; it does not change financial data or order data.
- The ZIP does not deploy the SQL automatically.
- After applying SQL, test normal sign-in, profile nickname setup, a test withdrawal request, admin fulfillment, and automatic key delivery through the trusted server API.
