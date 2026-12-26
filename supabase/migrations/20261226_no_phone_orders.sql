-- Phone ordering was tried and dropped: the QR menu replaces the printed menu only, and guests
-- order with the waiter as usual. This removes everything the ordering step had added.
drop function if exists public.place_order(text, text, jsonb, text);
drop function if exists public.order_status(uuid, uuid);
drop function if exists public.kitchen_orders(text, text, timestamptz);
drop function if exists public.kitchen_update(text, text, uuid, text);
drop function if exists public.reset_kitchen_key(uuid);
drop function if exists public.order_json(public.orders, boolean);
drop table if exists public.orders;
alter table public.menus drop column if exists published;
alter table public.restaurants drop column if exists kitchen_key;
