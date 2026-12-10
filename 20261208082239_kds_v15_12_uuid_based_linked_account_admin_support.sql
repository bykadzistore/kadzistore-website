-- Allow admin linked-account tools to use the canonical KADZI user UUID.
-- Telegram IDs remain supported by the existing bigint overloads.
DO $migration$
DECLARE
  def text;
BEGIN
  SELECT pg_get_functiondef('public.kds_admin_detect_linked_accounts(bigint,bigint)'::regprocedure) INTO def;
  def := replace(def,
    'kds_admin_detect_linked_accounts(p_user_telegram_id bigint, p_admin_telegram_id bigint)',
    'kds_admin_detect_linked_accounts(p_user_id uuid, p_admin_telegram_id bigint)');
  def := replace(def,
    'select id into uid from public.kds_users where telegram_user_id=p_user_telegram_id;',
    'uid := p_user_id; if not exists(select 1 from public.kds_users where id=uid) then raise exception ''USER_NOT_FOUND''; end if;');
  EXECUTE def;

  SELECT pg_get_functiondef('public.kds_admin_list_linked_accounts(bigint,bigint)'::regprocedure) INTO def;
  def := replace(def,
    'kds_admin_list_linked_accounts(p_user_telegram_id bigint, p_admin_telegram_id bigint)',
    'kds_admin_list_linked_accounts(p_user_id uuid, p_admin_telegram_id bigint)');
  def := replace(def,
    'select id into uid from public.kds_users where telegram_user_id=p_user_telegram_id;',
    'uid := p_user_id; if not exists(select 1 from public.kds_users where id=uid) then raise exception ''USER_NOT_FOUND''; end if;');
  EXECUTE def;

  SELECT pg_get_functiondef('public.kds_admin_link_user_accounts(bigint,bigint,bigint,text)'::regprocedure) INTO def;
  def := replace(def,
    'kds_admin_link_user_accounts(p_user_telegram_id bigint, p_linked_telegram_id bigint, p_admin_telegram_id bigint, p_verification_note text)',
    'kds_admin_link_user_accounts(p_user_id uuid, p_linked_user_id uuid, p_admin_telegram_id bigint, p_verification_note text)');
  def := replace(def, 'if p_user_telegram_id=p_linked_telegram_id then', 'if p_user_id=p_linked_user_id then');
  def := replace(def,
    'select id into a from public.kds_users where telegram_user_id=p_user_telegram_id;',
    'select id into a from public.kds_users where id=p_user_id;');
  def := replace(def,
    'select id into b from public.kds_users where telegram_user_id=p_linked_telegram_id;',
    'select id into b from public.kds_users where id=p_linked_user_id;');
  def := replace(def,
    'jsonb_build_object(''telegram_user_id'',p_user_telegram_id,''linked_telegram_user_id'',p_linked_telegram_id,''verification_note'',left(trim(p_verification_note),1000))',
    'jsonb_build_object(''user_id'',p_user_id,''linked_user_id'',p_linked_user_id,''verification_note'',left(trim(p_verification_note),1000))');
  EXECUTE def;
END
$migration$;

REVOKE ALL ON FUNCTION public.kds_admin_detect_linked_accounts(uuid,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_admin_list_linked_accounts(uuid,bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_admin_link_user_accounts(uuid,uuid,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_admin_detect_linked_accounts(uuid,bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_admin_list_linked_accounts(uuid,bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_admin_link_user_accounts(uuid,uuid,bigint,text) TO service_role;
