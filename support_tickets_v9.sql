-- KADZI STORE V9 support ticket system.
-- Already applied to production project vpuaihznkswrpsqxgcvm. Reference snapshot only.

create table if not exists public.kds_support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique,
  user_id uuid not null references public.kds_users(id) on delete cascade,
  category text not null check (category in ('order','payment','account','other')),
  category_label text not null,
  topic text not null,
  role text null check (role is null or role in ('buyer','seller')),
  order_reference text null,
  status text not null default 'open' check (status in ('open','in_progress','waiting_user','closed','closed_final')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  closed_at timestamptz null,
  closed_by uuid null references public.kds_users(id) on delete set null,
  final_closed_at timestamptz null,
  final_closed_by uuid null references public.kds_users(id) on delete set null
);

create index if not exists kds_support_tickets_user_updated_idx
  on public.kds_support_tickets(user_id, updated_at desc);
create index if not exists kds_support_tickets_status_updated_idx
  on public.kds_support_tickets(status, updated_at desc);

create table if not exists public.kds_support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.kds_support_tickets(id) on delete cascade,
  sender_user_id uuid null references public.kds_users(id) on delete set null,
  sender_role text not null check (sender_role in ('user','admin','system')),
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists kds_support_messages_ticket_created_idx
  on public.kds_support_messages(ticket_id, created_at asc);

alter table public.kds_support_tickets enable row level security;
alter table public.kds_support_messages enable row level security;
revoke all on public.kds_support_tickets from public, anon, authenticated;
revoke all on public.kds_support_messages from public, anon, authenticated;
grant select, insert, update, delete on public.kds_support_tickets to service_role;
grant select, insert, update, delete on public.kds_support_messages to service_role;
