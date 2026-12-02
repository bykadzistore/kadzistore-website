CREATE OR REPLACE FUNCTION public.kds_request_withdrawal(p_telegram_user_id bigint, p_amount_rub numeric, p_payout_method text, p_payout_details text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  u public.kds_users%rowtype;
  req public.kds_withdrawal_requests%rowtype;
  enabled boolean;
  min_amount numeric(14,2);
  max_amount numeric(14,2);
  risk jsonb;
  score integer := 0;
  review_required boolean := false;
  case_id uuid;
  seller_part numeric(14,2) := 0;
  media_part numeric(14,2) := 0;
BEGIN
  SELECT withdrawals_enabled, withdrawal_min_rub, withdrawal_max_rub
  INTO enabled, min_amount, max_amount
  FROM public.kds_wallet_settings
  WHERE singleton = true;

  IF COALESCE(enabled, false) = false THEN RAISE EXCEPTION 'WITHDRAWALS_TEMPORARILY_DISABLED'; END IF;
  IF p_amount_rub IS NULL OR p_amount_rub <> round(p_amount_rub, 2) THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  IF p_amount_rub < min_amount THEN RAISE EXCEPTION 'WITHDRAWAL_BELOW_MINIMUM'; END IF;
  IF p_amount_rub > max_amount THEN RAISE EXCEPTION 'WITHDRAWAL_ABOVE_MAXIMUM'; END IF;
  IF p_payout_method NOT IN ('bank_kg', 'kaspi_kz', 'sbp', 'cryptobot', 'usdt_trc20', 'usdt_bep20', 'ltc', 'gram_ton') THEN
    RAISE EXCEPTION 'INVALID_PAYOUT_METHOD';
  END IF;
  IF char_length(btrim(COALESCE(p_payout_details, ''))) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'INVALID_PAYOUT_DETAILS';
  END IF;
  IF p_payout_method = 'gram_ton' AND btrim(p_payout_details) !~ '^(UQ|EQ)[A-Za-z0-9_-]{46}$' THEN
    RAISE EXCEPTION 'INVALID_TON_ADDRESS';
  END IF;

  SELECT * INTO u
  FROM public.kds_users
  WHERE telegram_user_id = p_telegram_user_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;
  IF COALESCE(u.marketplace_debt_rub, 0) > 0 THEN
    RAISE EXCEPTION 'MARKETPLACE_DEBT_BLOCKS_FINANCIAL';
  END IF;
  IF EXISTS(
    SELECT 1 FROM public.kds_withdrawal_requests
    WHERE user_id = u.id AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'WITHDRAWAL_REQUEST_ALREADY_PENDING';
  END IF;
  seller_part := LEAST(GREATEST(0,COALESCE(u.seller_earnings_balance_rub,0)),p_amount_rub);
  media_part := p_amount_rub-seller_part;
  IF GREATEST(0,COALESCE(u.earnings_balance_rub,0)) < p_amount_rub
     OR media_part > GREATEST(0,COALESCE(u.earnings_balance_rub,0)-seller_part) THEN
    RAISE EXCEPTION 'INSUFFICIENT_WITHDRAWABLE_EARNINGS';
  END IF;

  risk := public.kds_evaluate_user_risk(u.id, NULL);
  score := COALESCE((risk->>'risk_score')::integer, 0);
  review_required := COALESCE((risk->>'withdrawal_blocked')::boolean, false);
  case_id := NULLIF(risk->>'case_id', '')::uuid;

  UPDATE public.kds_users
  SET balance_rub = balance_rub - p_amount_rub,
      earnings_balance_rub = earnings_balance_rub - p_amount_rub,
      seller_earnings_balance_rub = GREATEST(0,COALESCE(seller_earnings_balance_rub,0)-seller_part),
      updated_at = now()
  WHERE id = u.id
  RETURNING * INTO u;

  INSERT INTO public.kds_withdrawal_requests(
    user_id, amount_rub, payout_method, payout_details,
    risk_score_at_request, risk_review_required, risk_case_id,
    seller_earnings_amount_rub, media_earnings_amount_rub
  )
  VALUES(
    u.id, p_amount_rub, btrim(p_payout_method), btrim(p_payout_details),
    score, review_required, case_id, seller_part, media_part
  )
  RETURNING * INTO req;

  IF case_id IS NOT NULL THEN
    UPDATE public.kds_aml_cases
    SET related_withdrawal_id = req.id
    WHERE id = case_id;
  END IF;

  INSERT INTO public.kds_wallet_transactions(
    user_id, kind, amount_rub, balance_after_rub, note,
    topup_delta_rub, earnings_delta_rub
  )
  VALUES(
    u.id, 'withdrawal', -p_amount_rub, u.balance_rub,
    'Заявка на вывод средств #' || req.id::text, 0, -p_amount_rub
  );

  RETURN jsonb_build_object(
    'success', true,
    'request_id', req.id,
    'amount_rub', req.amount_rub,
    'status', req.status,
    'balance_rub', u.balance_rub,
    'earnings_balance_rub', u.earnings_balance_rub,
    'seller_earnings_amount_rub', seller_part,
    'media_earnings_amount_rub', media_part,
    'withdrawal_min_rub', min_amount,
    'withdrawal_max_rub', max_amount,
    'risk_review_required', review_required,
    'risk_score', score,
    'risk_case_id', case_id
  );
END;
$function$;
