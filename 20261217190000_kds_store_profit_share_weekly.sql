-- KADZI STORE: weekly 5% share of STORE gross profit for one designated partner.
-- Store orders only (public.kds_orders); marketplace orders are intentionally excluded.
-- Weekly periods are Monday-Sunday in Europe/Moscow. First eligible sale is after this migration.

CREATE TABLE IF NOT EXISTS public.kds_store_profit_share_config (
  config_key text PRIMARY KEY CHECK (config_key = 'primary'),
  recipient_user_id uuid NOT NULL REFERENCES public.kds_users(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES public.kds_users(id) ON DELETE RESTRICT,
  rate_percent numeric(5,2) NOT NULL DEFAULT 5.00 CHECK (rate_percent > 0 AND rate_percent <= 100),
  eligible_from timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.kds_store_profit_share_config (
  config_key, recipient_user_id, owner_user_id, rate_percent, eligible_from
) VALUES (
  'primary',
  '304471e8-a943-4a2d-b5c2-37c3c9505f23',
  'd3fbe094-a4fd-477d-9f7b-9cc31bf71603',
  5.00,
  now()
)
ON CONFLICT (config_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.kds_store_profit_share_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid NOT NULL REFERENCES public.kds_users(id) ON DELETE RESTRICT,
  week_start date NOT NULL,
  week_end date NOT NULL,
  eligible_orders_count integer NOT NULL DEFAULT 0 CHECK (eligible_orders_count >= 0),
  excluded_missing_cost_count integer NOT NULL DEFAULT 0 CHECK (excluded_missing_cost_count >= 0),
  revenue_rub numeric(18,2) NOT NULL DEFAULT 0,
  cost_rub numeric(18,2) NOT NULL DEFAULT 0,
  profit_rub numeric(18,2) NOT NULL DEFAULT 0,
  rate_percent numeric(5,2) NOT NULL DEFAULT 5.00,
  amount_rub numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount_rub >= 0),
  status text NOT NULL CHECK (status IN ('held','available')),
  hold_until timestamptz NOT NULL,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kds_store_profit_share_week_unique UNIQUE (recipient_user_id, week_start),
  CONSTRAINT kds_store_profit_share_week_range CHECK (week_end >= week_start)
);

CREATE INDEX IF NOT EXISTS kds_store_profit_share_batches_history_idx
  ON public.kds_store_profit_share_batches (recipient_user_id, week_start DESC);
CREATE INDEX IF NOT EXISTS kds_store_profit_share_batches_release_idx
  ON public.kds_store_profit_share_batches (hold_until)
  WHERE status = 'held';

ALTER TABLE public.kds_store_profit_share_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kds_store_profit_share_batches ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS kds_store_profit_share_config_recipient_idx
  ON public.kds_store_profit_share_config (recipient_user_id);
CREATE INDEX IF NOT EXISTS kds_store_profit_share_config_owner_idx
  ON public.kds_store_profit_share_config (owner_user_id);

DO $policies$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='kds_store_profit_share_config' AND policyname='kds_store_profit_share_config_service_role') THEN
    CREATE POLICY kds_store_profit_share_config_service_role
      ON public.kds_store_profit_share_config FOR ALL TO service_role
      USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='kds_store_profit_share_batches' AND policyname='kds_store_profit_share_batches_service_role') THEN
    CREATE POLICY kds_store_profit_share_batches_service_role
      ON public.kds_store_profit_share_batches FOR ALL TO service_role
      USING (true) WITH CHECK (true);
  END IF;
END;
$policies$;
REVOKE ALL ON TABLE public.kds_store_profit_share_config FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.kds_store_profit_share_batches FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.kds_store_profit_share_config TO service_role;
GRANT ALL ON TABLE public.kds_store_profit_share_batches TO service_role;

CREATE OR REPLACE FUNCTION public.kds_store_profit_share_weekly()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_config public.kds_store_profit_share_config%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_local_now timestamp;
  v_week_end date;
  v_week_start date;
  v_from timestamptz;
  v_to timestamptz;
  v_total_orders integer := 0;
  v_eligible_orders integer := 0;
  v_missing_cost integer := 0;
  v_revenue numeric(18,2) := 0;
  v_cost numeric(18,2) := 0;
  v_profit numeric(18,2) := 0;
  v_amount numeric(18,2) := 0;
  v_batch_id uuid;
  v_hold_until timestamptz;
BEGIN
  SELECT * INTO v_config
  FROM public.kds_store_profit_share_config
  WHERE config_key = 'primary'
  FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'STORE_PROFIT_SHARE_CONFIG_MISSING'; END IF;

  v_local_now := v_now AT TIME ZONE 'Europe/Moscow';
  v_week_end := date_trunc('week', v_local_now)::date;
  v_week_start := v_week_end - 7;
  v_from := v_week_start::timestamp AT TIME ZONE 'Europe/Moscow';
  v_to := v_week_end::timestamp AT TIME ZONE 'Europe/Moscow';

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE o.cost_rub IS NOT NULL)::integer,
    count(*) FILTER (WHERE o.cost_rub IS NULL)::integer,
    coalesce(sum(o.amount_rub) FILTER (WHERE o.cost_rub IS NOT NULL), 0),
    coalesce(sum(o.cost_rub) FILTER (WHERE o.cost_rub IS NOT NULL), 0),
    coalesce(sum(o.amount_rub - o.cost_rub) FILTER (WHERE o.cost_rub IS NOT NULL), 0)
  INTO v_total_orders, v_eligible_orders, v_missing_cost, v_revenue, v_cost, v_profit
  FROM public.kds_orders AS o
  WHERE o.status = 'fulfilled'
    AND o.fulfilled_at >= v_from
    AND o.fulfilled_at < v_to
    AND o.fulfilled_at >= v_config.eligible_from;

  IF v_total_orders = 0 THEN
    RETURN jsonb_build_object('created', false, 'reason', 'NO_COMPLETED_STORE_SALES',
      'week_start', v_week_start, 'week_end', v_week_end - 1);
  END IF;

  v_amount := round(greatest(0, v_profit) * v_config.rate_percent / 100, 2);
  v_hold_until := v_to + interval '48 hours';

  INSERT INTO public.kds_store_profit_share_batches (
    recipient_user_id, week_start, week_end, eligible_orders_count,
    excluded_missing_cost_count, revenue_rub, cost_rub, profit_rub,
    rate_percent, amount_rub, status, hold_until
  ) VALUES (
    v_config.recipient_user_id, v_week_start, v_week_end - 1, v_eligible_orders,
    v_missing_cost, v_revenue, v_cost, v_profit, v_config.rate_percent,
    v_amount, CASE WHEN v_amount > 0 THEN 'held' ELSE 'available' END, v_hold_until
  )
  ON CONFLICT (recipient_user_id, week_start) DO NOTHING
  RETURNING id INTO v_batch_id;

  IF v_batch_id IS NOT NULL AND v_amount > 0 THEN
    UPDATE public.kds_users
    SET frozen_balance_rub = frozen_balance_rub + v_amount,
        updated_at = v_now
    WHERE id = v_config.recipient_user_id;
  END IF;

  RETURN jsonb_build_object(
    'created', v_batch_id IS NOT NULL,
    'batch_id', v_batch_id,
    'week_start', v_week_start,
    'week_end', v_week_end - 1,
    'eligible_orders_count', v_eligible_orders,
    'excluded_missing_cost_count', v_missing_cost,
    'revenue_rub', v_revenue,
    'cost_rub', v_cost,
    'profit_rub', v_profit,
    'rate_percent', v_config.rate_percent,
    'amount_rub', v_amount,
    'hold_until', v_hold_until
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.kds_store_profit_share_release_due()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_row record;
  v_balance numeric(18,2);
  v_count integer := 0;
  v_total numeric(18,2) := 0;
BEGIN
  FOR v_row IN
    SELECT id, recipient_user_id, amount_rub, week_start, week_end
    FROM public.kds_store_profit_share_batches
    WHERE status = 'held' AND hold_until <= clock_timestamp() AND amount_rub > 0
    ORDER BY hold_until
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.kds_users
    SET frozen_balance_rub = greatest(0, frozen_balance_rub - v_row.amount_rub),
        balance_rub = balance_rub + v_row.amount_rub,
        earnings_balance_rub = earnings_balance_rub + v_row.amount_rub,
        updated_at = clock_timestamp()
    WHERE id = v_row.recipient_user_id
    RETURNING balance_rub INTO v_balance;

    UPDATE public.kds_store_profit_share_batches
    SET status = 'available', released_at = clock_timestamp()
    WHERE id = v_row.id AND status = 'held';

    INSERT INTO public.kds_wallet_transactions (
      user_id, kind, amount_rub, balance_after_rub, note,
      topup_delta_rub, earnings_delta_rub
    ) VALUES (
      v_row.recipient_user_id, 'adjustment', v_row.amount_rub, v_balance,
      'Доля прибыли KADZI STORE · 5% · ' || to_char(v_row.week_start, 'DD.MM.YYYY') || '–' || to_char(v_row.week_end, 'DD.MM.YYYY'),
      0, v_row.amount_rub
    );

    v_count := v_count + 1;
    v_total := v_total + v_row.amount_rub;
  END LOOP;

  RETURN jsonb_build_object('released_count', v_count, 'released_rub', v_total);
END;
$function$;

CREATE OR REPLACE FUNCTION public.kds_store_profit_share_overview(p_viewer_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_config public.kds_store_profit_share_config%ROWTYPE;
  v_week jsonb;
  v_month jsonb;
  v_all jsonb;
  v_history jsonb;
  v_held numeric(18,2);
  v_available numeric(18,2);
BEGIN
  SELECT * INTO v_config
  FROM public.kds_store_profit_share_config
  WHERE config_key = 'primary';
  IF NOT FOUND OR p_viewer_user_id NOT IN (v_config.recipient_user_id, v_config.owner_user_id) THEN
    RETURN jsonb_build_object('enabled', false);
  END IF;

  PERFORM public.kds_store_profit_share_release_due();

  SELECT jsonb_build_object(
    'amount_rub', coalesce(sum(amount_rub), 0),
    'profit_rub', coalesce(sum(profit_rub), 0)
  ) INTO v_week
  FROM public.kds_store_profit_share_batches
  WHERE recipient_user_id = v_config.recipient_user_id
    AND created_at >= now() - interval '7 days';

  SELECT jsonb_build_object(
    'amount_rub', coalesce(sum(amount_rub), 0),
    'profit_rub', coalesce(sum(profit_rub), 0)
  ) INTO v_month
  FROM public.kds_store_profit_share_batches
  WHERE recipient_user_id = v_config.recipient_user_id
    AND created_at >= now() - interval '30 days';

  SELECT jsonb_build_object(
    'amount_rub', coalesce(sum(amount_rub), 0),
    'profit_rub', coalesce(sum(profit_rub), 0)
  ) INTO v_all
  FROM public.kds_store_profit_share_batches
  WHERE recipient_user_id = v_config.recipient_user_id;

  SELECT coalesce(sum(amount_rub), 0) INTO v_held
  FROM public.kds_store_profit_share_batches
  WHERE recipient_user_id = v_config.recipient_user_id AND status = 'held';

  SELECT coalesce(sum(amount_rub), 0) INTO v_available
  FROM public.kds_store_profit_share_batches
  WHERE recipient_user_id = v_config.recipient_user_id AND status = 'available';

  SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.week_start DESC), '[]'::jsonb)
  INTO v_history
  FROM (
    SELECT id, week_start, week_end, eligible_orders_count,
      excluded_missing_cost_count, revenue_rub, cost_rub, profit_rub,
      rate_percent, amount_rub, status, hold_until, released_at, created_at
    FROM public.kds_store_profit_share_batches
    WHERE recipient_user_id = v_config.recipient_user_id
    ORDER BY week_start DESC
    LIMIT 100
  ) AS h;

  RETURN jsonb_build_object(
    'enabled', true,
    'viewer_role', CASE WHEN p_viewer_user_id = v_config.owner_user_id THEN 'owner_preview' ELSE 'recipient' END,
    'rate_percent', v_config.rate_percent,
    'eligible_from', v_config.eligible_from,
    'periods', jsonb_build_object('last_7_days', v_week, 'last_30_days', v_month, 'all_time', v_all),
    'held_rub', v_held,
    'available_rub', v_available,
    'history', v_history
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kds_store_profit_share_weekly() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_store_profit_share_release_due() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_store_profit_share_overview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_store_profit_share_weekly() TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_store_profit_share_release_due() TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_store_profit_share_overview(uuid) TO service_role;

DO $schedule$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT jobid FROM cron.job
    WHERE jobname IN ('kds-store-profit-share-weekly', 'kds-store-profit-share-release')
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;
END;
$schedule$;

-- Supabase pg_cron runs in UTC. Sunday 21:00 UTC = Monday 00:00 Europe/Moscow.
SELECT cron.schedule(
  'kds-store-profit-share-weekly',
  '0 21 * * 0',
  'SELECT public.kds_store_profit_share_weekly();'
);
SELECT cron.schedule(
  'kds-store-profit-share-release',
  '0 21 * * 2',
  'SELECT public.kds_store_profit_share_release_due();'
);

COMMENT ON TABLE public.kds_store_profit_share_batches IS
  'Weekly 5% share of KADZI STORE gross profit for the configured beneficiary; excludes marketplace transactions.';
