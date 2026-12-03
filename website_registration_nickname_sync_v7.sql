-- KADZI STORE V7 — already applied to production on 2026-12-03.
-- This is a source-control snapshot only. Do not execute it again as part of deployment.
-- When a Google account chooses its one-time KADZI nickname, replace a legacy
-- auto-generated user_<id> marketplace alias with that registered nickname.
-- Existing non-generated marketplace nicknames remain immutable.

create or replace function public.kds_auth_set_platform_username(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_username text := pg_catalog.btrim(coalesce(p_username,''));
  v_user public.kds_users%rowtype;
  v_profile public.kds_marketplace_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if v_username !~ '^[A-Za-z0-9]{3,20}$' then raise exception 'PLATFORM_USERNAME_INVALID'; end if;
  select * into v_user from public.kds_users where auth_user_id=auth.uid() for update;
  if not found then raise exception 'KDS_PROFILE_NOT_FOUND'; end if;
  if v_user.platform_username is not null then
    return pg_catalog.jsonb_build_object(
      'success',true,'kds_id',v_user.id,
      'platform_username',v_user.platform_username,
      'unchanged',true
    );
  end if;
  update public.kds_users
  set platform_username=v_username, updated_at=pg_catalog.now()
  where id=v_user.id
  returning * into v_user;

  -- Only the generated legacy alias is synchronized. A custom nickname is not changed.
  select * into v_profile
  from public.kds_marketplace_profiles
  where user_id=v_user.id
  for update;
  if found and v_profile.seller_nickname ~ '^user_[0-9]{1,9}$' then
    perform pg_catalog.set_config('kds.nickname_moderation_override','on',true);
    update public.kds_marketplace_profiles
    set seller_nickname=v_user.platform_username,
        updated_at=pg_catalog.now()
    where user_id=v_user.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'success',true,'kds_id',v_user.id,
    'platform_username',v_user.platform_username,
    'unchanged',false
  );
exception
  when unique_violation then
    raise exception 'PLATFORM_USERNAME_TAKEN';
end;
$function$;
