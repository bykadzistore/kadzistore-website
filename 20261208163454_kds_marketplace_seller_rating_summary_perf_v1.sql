-- KADZI STORE V99: aggregate visible seller ratings in PostgreSQL.
-- The Edge Function calls this RPC with the service-role client so it transfers
-- one row per seller instead of downloading every review to calculate averages.
create or replace function public.kds_marketplace_get_seller_rating_summary_v1(p_seller_ids uuid[])
returns table (
  seller_id uuid,
  rating_average numeric,
  review_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    r.reviewed_user_id as seller_id,
    round(avg(r.stars)::numeric, 2) as rating_average,
    count(*)::bigint as review_count
  from public.kds_marketplace_reviews as r
  where r.is_hidden = false
    and r.reviewed_user_id = any (coalesce(p_seller_ids, array[]::uuid[]))
  group by r.reviewed_user_id
$function$;

revoke all on function public.kds_marketplace_get_seller_rating_summary_v1(uuid[]) from public;
revoke all on function public.kds_marketplace_get_seller_rating_summary_v1(uuid[]) from anon, authenticated;
grant execute on function public.kds_marketplace_get_seller_rating_summary_v1(uuid[]) to service_role;
