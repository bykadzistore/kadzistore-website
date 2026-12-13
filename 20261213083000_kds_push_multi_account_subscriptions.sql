-- Allow one browser Push endpoint to be independently linked to multiple authenticated KADZI accounts.
-- Each account still owns its own row and notification preferences; no account is silently unlinked.
alter table kds_private.web_push_subscriptions drop constraint if exists web_push_subscriptions_endpoint_key;
create unique index if not exists web_push_subscriptions_user_endpoint_key
  on kds_private.web_push_subscriptions (user_id, endpoint);
create or replace function public.kds_notification_save_push(
  p_user_id uuid, p_endpoint text, p_p256dh text, p_auth_secret text,
  p_expiration_time timestamp with time zone, p_user_agent text
) returns void
language plpgsql security definer
set search_path to 'public', 'kds_private', 'pg_temp'
as $function$
begin
  if coalesce(nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', ''),
    current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED';
  end if;
  insert into kds_private.web_push_subscriptions(
    user_id, endpoint, p256dh, auth_secret, expiration_time, user_agent, disabled_at, updated_at
  ) values (p_user_id, p_endpoint, p_p256dh, p_auth_secret, p_expiration_time, p_user_agent, null, now())
  on conflict (user_id, endpoint) do update set
    p256dh=excluded.p256dh, auth_secret=excluded.auth_secret,
    expiration_time=excluded.expiration_time, user_agent=excluded.user_agent,
    disabled_at=null, updated_at=now();
end;
$function$;
