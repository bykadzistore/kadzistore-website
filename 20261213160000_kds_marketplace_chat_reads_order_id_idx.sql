-- KADZI STORE marketplace performance: support order_id lookups in chat read markers.
-- The existing primary key starts with user_id and does not efficiently cover order_id-only lookups.
create index if not exists kds_marketplace_chat_reads_order_id_idx
on public.kds_marketplace_chat_reads (order_id);
