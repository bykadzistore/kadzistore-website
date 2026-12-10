-- Product-level Google Drive instructions, copied to each order at delivery time.
ALTER TABLE public.kds_products
  ADD COLUMN IF NOT EXISTS delivery_instruction_url text;

COMMENT ON COLUMN public.kds_products.delivery_instruction_url IS
  'Admin-configured HTTPS URL to the Google Drive guide/files shown with delivered orders.';

-- Legacy six-argument admin fulfillment endpoint: retain behaviour, but use product guide by default.
CREATE OR REPLACE FUNCTION public.kds_admin_fulfill_order(
  p_order_id uuid,
  p_admin_telegram_id bigint,
  p_delivery_type text,
  p_message text DEFAULT NULL::text,
  p_download_url text DEFAULT NULL::text,
  p_storage_path text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_order public.kds_orders%rowtype;
  v_instruction text;
begin
  if not exists (
    select 1 from public.kds_admins
    where telegram_user_id = p_admin_telegram_id
  ) then
    raise exception 'ADMIN_NOT_AUTHORIZED';
  end if;

  if p_delivery_type not in ('text', 'activation_key', 'download_link', 'file') then
    raise exception 'INVALID_DELIVERY_TYPE';
  end if;

  if p_delivery_type in ('text', 'activation_key') and nullif(btrim(p_message), '') is null then
    raise exception 'DELIVERY_MESSAGE_REQUIRED';
  end if;
  if p_delivery_type = 'download_link' and nullif(btrim(p_download_url), '') is null then
    raise exception 'DELIVERY_URL_REQUIRED';
  end if;
  if p_delivery_type = 'file' and nullif(btrim(p_storage_path), '') is null
     and nullif(btrim(p_download_url), '') is null then
    raise exception 'DELIVERY_FILE_REQUIRED';
  end if;

  select * into v_order
  from public.kds_orders
  where id = p_order_id
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'processing' then
    raise exception 'ORDER_NOT_IN_PROCESSING';
  end if;

  select p.delivery_instruction_url into v_instruction
  from public.kds_product_plans pp
  join public.kds_products p on p.id = pp.product_id
  where pp.id = v_order.plan_id;

  insert into public.kds_order_deliveries(
    order_id, delivery_type, message, download_url, storage_path, created_by, instruction
  )
  values (
    p_order_id, p_delivery_type, nullif(btrim(p_message), ''),
    nullif(btrim(p_download_url), ''), nullif(btrim(p_storage_path), ''),
    p_admin_telegram_id, nullif(left(btrim(coalesce(v_instruction, '')), 5000), '')
  )
  on conflict (order_id) do update set
    delivery_type = excluded.delivery_type,
    message = excluded.message,
    download_url = excluded.download_url,
    storage_path = excluded.storage_path,
    created_by = excluded.created_by,
    instruction = excluded.instruction,
    created_at = now();

  update public.kds_orders
  set status = 'fulfilled',
      fulfilled_at = now(),
      fulfilled_by = p_admin_telegram_id
  where id = p_order_id
  returning * into v_order;

  insert into public.kds_admin_audit(admin_telegram_id, action, target_type, target_id, details)
  values (p_admin_telegram_id, 'order_fulfilled', 'order', p_order_id,
          jsonb_build_object('delivery_type', p_delivery_type, 'instruction_saved', v_instruction is not null));

  return jsonb_build_object('success', true, 'order_id', v_order.id, 'status', v_order.status);
end;
$function$;

-- Current seven-argument fulfillment endpoint: explicit per-order URL overrides product default.
CREATE OR REPLACE FUNCTION public.kds_admin_fulfill_order(
  p_order_id uuid,
  p_admin_telegram_id bigint,
  p_delivery_type text,
  p_message text DEFAULT NULL::text,
  p_download_url text DEFAULT NULL::text,
  p_storage_path text DEFAULT NULL::text,
  p_instruction text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_order public.kds_orders%rowtype;
  v_instruction text;
begin
  if not exists (
    select 1 from public.kds_admins
    where telegram_user_id = p_admin_telegram_id
  ) then
    raise exception 'ADMIN_NOT_AUTHORIZED';
  end if;

  if p_delivery_type not in ('activation_key', 'text', 'download_link', 'file') then
    raise exception 'INVALID_DELIVERY_TYPE';
  end if;

  if p_delivery_type in ('activation_key', 'text') and nullif(btrim(p_message), '') is null then
    raise exception 'DELIVERY_MESSAGE_REQUIRED';
  end if;
  if p_delivery_type = 'download_link' and nullif(btrim(p_download_url), '') is null then
    raise exception 'DELIVERY_URL_REQUIRED';
  end if;
  if p_delivery_type = 'file' and nullif(btrim(p_storage_path), '') is null
     and nullif(btrim(p_download_url), '') is null then
    raise exception 'DELIVERY_FILE_REQUIRED';
  end if;

  select * into v_order
  from public.kds_orders
  where id = p_order_id
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status not in ('processing', 'in_delivery') then
    raise exception 'ORDER_NOT_IN_DELIVERABLE_STATE';
  end if;

  v_instruction := nullif(btrim(coalesce(p_instruction, '')), '');
  if v_instruction is null then
    select p.delivery_instruction_url into v_instruction
    from public.kds_product_plans pp
    join public.kds_products p on p.id = pp.product_id
    where pp.id = v_order.plan_id;
  end if;
  v_instruction := nullif(left(btrim(coalesce(v_instruction, '')), 5000), '');

  insert into public.kds_order_deliveries(
    order_id, delivery_type, message, download_url, storage_path, created_by, instruction
  )
  values (
    p_order_id, p_delivery_type, nullif(btrim(p_message), ''),
    nullif(btrim(p_download_url), ''), nullif(btrim(p_storage_path), ''),
    p_admin_telegram_id, v_instruction
  )
  on conflict (order_id) do update set
    delivery_type = excluded.delivery_type,
    message = excluded.message,
    download_url = excluded.download_url,
    storage_path = excluded.storage_path,
    created_by = excluded.created_by,
    instruction = excluded.instruction,
    created_at = now();

  update public.kds_orders
  set status = 'fulfilled', fulfilled_at = now(), fulfilled_by = p_admin_telegram_id
  where id = p_order_id
  returning * into v_order;

  insert into public.kds_admin_audit(admin_telegram_id, action, target_type, target_id, details)
  values (
    p_admin_telegram_id, 'order_fulfilled', 'order', p_order_id,
    jsonb_build_object('delivery_type', p_delivery_type, 'instruction_saved', v_instruction is not null)
  );

  return jsonb_build_object('success', true, 'order_id', v_order.id, 'status', v_order.status);
end;
$function$;

-- Automatically issue a locally stocked key with the product's configured guide URL.
CREATE OR REPLACE FUNCTION public.kds_auto_fulfill_key(
  p_order_id uuid,
  p_system_admin_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_order public.kds_orders%rowtype;
  v_key public.kds_key_inventory%rowtype;
  v_instruction text;
begin
  select * into v_order
  from public.kds_orders
  where id = p_order_id
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'awaiting_fulfillment' then
    return jsonb_build_object('issued', false, 'reason', 'ORDER_NOT_WAITING');
  end if;

  select p.delivery_instruction_url into v_instruction
  from public.kds_product_plans pp
  join public.kds_products p on p.id = pp.product_id
  where pp.id = v_order.plan_id;

  select * into v_key
  from public.kds_key_inventory
  where plan_id = v_order.plan_id and status = 'available'
  order by created_at, id
  for update skip locked
  limit 1;

  if not found then
    return jsonb_build_object('issued', false, 'reason', 'OUT_OF_STOCK');
  end if;

  update public.kds_key_inventory
  set status = 'issued', order_id = v_order.id, issued_at = now()
  where id = v_key.id;

  insert into public.kds_order_deliveries(order_id, delivery_type, message, created_by, instruction)
  values (
    v_order.id, 'activation_key', v_key.key_value, p_system_admin_id,
    nullif(left(btrim(coalesce(v_instruction, '')), 5000), '')
  )
  on conflict (order_id) do update set
    delivery_type = excluded.delivery_type,
    message = excluded.message,
    download_url = null,
    storage_path = null,
    created_by = excluded.created_by,
    instruction = excluded.instruction,
    created_at = now();

  update public.kds_orders
  set status = 'fulfilled', fulfilled_at = now(), fulfilled_by = p_system_admin_id
  where id = v_order.id;

  insert into public.kds_admin_audit(admin_telegram_id, action, target_type, target_id, details)
  values (
    p_system_admin_id, 'order_auto_fulfilled', 'order', v_order.id,
    jsonb_build_object('inventory_id', v_key.id, 'plan_id', v_order.plan_id, 'instruction_saved', v_instruction is not null)
  );

  return jsonb_build_object('issued', true, 'key', v_key.key_value, 'order_id', v_order.id);
end;
$function$;

-- Security: order fulfillment modifies paid orders and exposes delivery secrets.
-- Only the trusted server API may invoke these endpoints.
REVOKE ALL ON FUNCTION public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kds_auto_fulfill_key(uuid,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_admin_fulfill_order(uuid,bigint,text,text,text,text,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.kds_auto_fulfill_key(uuid,bigint)
  TO service_role;
