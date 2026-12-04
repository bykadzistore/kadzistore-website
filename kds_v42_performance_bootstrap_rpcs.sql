-- KADZI STORE V42 performance RPCs
-- Applied to production project vpuaihznkswrpsqxgcvm on 2026-12-04.
-- Do not re-apply to the same project; keep this file for reproducibility.

create or replace function public.kds_store_product_meta_v1(
  p_user_id uuid,
  p_product_ids uuid[]
)
returns table (
  product_id uuid,
  rating_average numeric,
  rating_count bigint,
  my_rating integer,
  can_rate boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with target_products as (
    select distinct unnest(coalesce(p_product_ids, array[]::uuid[])) as product_id
  ),
  rating_summary as (
    select r.product_id,
           round(avg(r.stars)::numeric, 2) as rating_average,
           count(*)::bigint as rating_count
    from public.kds_product_ratings r
    join target_products t on t.product_id = r.product_id
    group by r.product_id
  ),
  own_ratings as (
    select r.product_id, max(r.stars)::integer as my_rating
    from public.kds_product_ratings r
    join target_products t on t.product_id = r.product_id
    where r.user_id = p_user_id
    group by r.product_id
  ),
  eligible_products as (
    select distinct pp.product_id
    from public.kds_orders o
    join public.kds_product_plans pp on pp.id = o.plan_id
    join target_products t on t.product_id = pp.product_id
    where o.user_id = p_user_id
      and o.status = 'fulfilled'
  )
  select t.product_id,
         rs.rating_average,
         coalesce(rs.rating_count, 0)::bigint,
         own.my_rating,
         (ep.product_id is not null) as can_rate
  from target_products t
  left join rating_summary rs on rs.product_id = t.product_id
  left join own_ratings own on own.product_id = t.product_id
  left join eligible_products ep on ep.product_id = t.product_id;
$$;

revoke all on function public.kds_store_product_meta_v1(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.kds_store_product_meta_v1(uuid, uuid[]) to service_role;

create or replace function public.kds_marketplace_top_games_v1()
returns table (game_id uuid, activity_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with listing_activity as (
    select l.game_id, count(*)::bigint as activity_count
    from public.kds_marketplace_listings l
    where l.status = 'active' and l.quantity_available > 0
    group by l.game_id
  ),
  order_activity as (
    select l.game_id, count(*)::bigint as activity_count
    from public.kds_marketplace_orders o
    join public.kds_marketplace_listings l on l.id = o.listing_id
    where o.status in ('paid', 'delivered', 'confirmed', 'disputed')
    group by l.game_id
  ),
  combined as (
    select * from listing_activity
    union all
    select * from order_activity
  )
  select c.game_id, sum(c.activity_count)::bigint as activity_count
  from combined c
  where c.game_id is not null
  group by c.game_id
  order by activity_count desc, c.game_id
  limit 3;
$$;

revoke all on function public.kds_marketplace_top_games_v1() from public, anon, authenticated;
grant execute on function public.kds_marketplace_top_games_v1() to service_role;
