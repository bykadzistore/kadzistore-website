-- KADZI STORE V4 backend audit snapshot.
-- Applied live to Supabase project vpuaihznkswrpsqxgcvm on 2026-12-03.
-- DO NOT RUN AGAIN for the website ZIP deployment. This file is retained for history.

-- 1) Platform nickname RPC: first assignment only, 3-20 Latin letters/digits.
CREATE OR REPLACE FUNCTION public.kds_auth_set_platform_username(p_username text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_username text := pg_catalog.btrim(coalesce(p_username,''));
  v_user public.kds_users%rowtype;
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

-- 2) Marketplace nickname guard. Users cannot edit an existing nickname.
-- Trusted moderation code can still change the nickname by setting
-- kds.nickname_moderation_override=on within its transaction.
CREATE OR REPLACE FUNCTION public.kds_marketplace_profile_nickname_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  candidate text;
  attempts integer := 0;
  registered_username text;
begin
  if tg_op = 'INSERT' then
    select u.platform_username into registered_username
    from public.kds_users u where u.id = new.user_id;

    if registered_username is not null then
      if registered_username !~ '^[A-Za-z0-9]{3,20}$' then
        raise exception 'PLATFORM_USERNAME_INVALID' using errcode = '22023';
      end if;
      if exists (
        select 1 from public.kds_marketplace_profiles p
        where p.user_id <> new.user_id
          and lower(btrim(p.seller_nickname)) = lower(btrim(registered_username))
      ) then
        raise exception 'NICKNAME_ALREADY_TAKEN' using errcode = '23505';
      end if;
      new.seller_nickname := registered_username;
      new.nickname_changed_at := coalesce(new.nickname_changed_at, now());
      new.nickname_moderation_retry_available := false;
      new.nickname_moderation_retry_used_at := null;
      new.nickname_moderation_confirmed_violations := 0;
      return new;
    end if;

    if coalesce(new.seller_nickname, '') !~ '^user_[0-9]{1,9}$'
       or exists (
         select 1 from public.kds_marketplace_profiles p
         where lower(btrim(p.seller_nickname)) = lower(btrim(new.seller_nickname))
       ) then
      loop
        candidate := 'user_' || floor(random() * 999999999 + 1)::bigint::text;
        exit when not exists (
          select 1 from public.kds_marketplace_profiles p
          where lower(btrim(p.seller_nickname)) = lower(candidate)
        );
        attempts := attempts + 1;
        if attempts > 100 then
          raise exception 'Could not generate a unique KADZI nickname';
        end if;
      end loop;
      new.seller_nickname := candidate;
    end if;
    new.nickname_changed_at := null;
    new.nickname_moderation_retry_available := false;
    new.nickname_moderation_retry_used_at := null;
    new.nickname_moderation_confirmed_violations := 0;
    return new;
  end if;

  if current_setting('kds.nickname_moderation_override', true) = 'on' then
    if new.seller_nickname is distinct from old.seller_nickname then
      if length(btrim(new.seller_nickname)) < 3
         or length(btrim(new.seller_nickname)) > 20
         or (btrim(new.seller_nickname) !~ '^[A-Za-z0-9]+$'
             and btrim(new.seller_nickname) !~ '^user_[0-9]{1,9}$') then
        raise exception 'NICKNAME_INVALID' using errcode = '22023';
      end if;
      if exists (
        select 1 from public.kds_marketplace_profiles p
        where p.user_id <> new.user_id
          and lower(btrim(p.seller_nickname)) = lower(btrim(new.seller_nickname))
      ) then
        raise exception 'NICKNAME_ALREADY_TAKEN' using errcode = '23505';
      end if;
      new.seller_nickname := btrim(new.seller_nickname);
      new.nickname_changed_at := coalesce(old.nickname_changed_at, now());
    end if;
    return new;
  end if;

  if new.seller_nickname is distinct from old.seller_nickname then
    raise exception 'NICKNAME_IMMUTABLE' using errcode = 'P0001';
  end if;

  new.nickname_changed_at := old.nickname_changed_at;
  new.nickname_moderation_retry_available := old.nickname_moderation_retry_available;
  new.nickname_moderation_retry_used_at := old.nickname_moderation_retry_used_at;
  new.nickname_moderation_confirmed_violations := old.nickname_moderation_confirmed_violations;
  return new;
end;
$function$;

-- 3) One-time synchronization of existing profiles with the canonical signup name.
-- This statement was executed with the override enabled in the same transaction.
-- select set_config('kds.nickname_moderation_override','on',true);
-- update public.kds_marketplace_profiles p
-- set seller_nickname = u.platform_username,
--     nickname_changed_at = coalesce(p.nickname_changed_at, now()),
--     updated_at = now()
-- from public.kds_users u
-- where u.id = p.user_id
--   and u.platform_username is not null
--   and p.seller_nickname is distinct from u.platform_username;

-- Verification after deployment: nickname_mismatches = 0.
