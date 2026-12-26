-- SaaS Phase 3: guests order from their phones, the kitchen sees and updates orders.
-- Guests and kitchen screens have no login: everything goes through the functions below,
-- which check the restaurant, the published price list, a per-order guest token or the
-- restaurant's secret kitchen key.

alter table public.restaurants
  add column kitchen_key text not null default encode(extensions.gen_random_bytes(12), 'hex');

-- What guests may order, written by "Publish": {"ordering": bool, "items": {id: {"n": name, "p": price, "a": available}}}
alter table public.menus add column published jsonb;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  number int not null,
  table_label text not null check (char_length(table_label) between 1 and 12),
  items jsonb not null,
  total_minor bigint not null,
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'new' check (status in ('new', 'accepted', 'ready', 'served', 'rejected')),
  guest_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_restaurant_updated_idx on public.orders (restaurant_id, updated_at);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;

create or replace function public.order_json(o public.orders, with_token boolean default false)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'number', o.number, 'table', o.table_label, 'items', o.items, 'total', o.total_minor,
    'note', o.note, 'status', o.status, 'created_at', o.created_at, 'updated_at', o.updated_at)
    || case when with_token then jsonb_build_object('token', o.guest_token) else '{}'::jsonb end
$$;
revoke all on function public.order_json(public.orders, boolean) from public, anon, authenticated;

-- A guest places an order. Prices and names come from the published menu, never from the phone.
create or replace function public.place_order(p_slug text, p_table text, p_items jsonb, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  rid uuid;
  active boolean;
  pub jsonb;
  line jsonb;
  it jsonb;
  lines jsonb := '[]'::jsonb;
  total bigint := 0;
  qty int;
  n int;
  tbl text := btrim(left(regexp_replace(coalesce(p_table, ''), '[^[:alnum:] -]', '', 'g'), 12));
  o public.orders;
begin
  select id, is_active into rid, active from public.restaurants where slug = lower(p_slug);
  if rid is null or not active then raise exception 'not_found'; end if;
  select published into pub from public.menus where restaurant_id = rid;
  if pub is null or coalesce((pub ->> 'ordering')::boolean, false) is false then raise exception 'ordering_off'; end if;
  if tbl = '' then raise exception 'no_table'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 60 then
    raise exception 'bad_items';
  end if;
  -- Against pranks and mistakes: a few orders per table, a sensible number per restaurant
  if (select count(*) from public.orders where restaurant_id = rid and created_at > now() - interval '10 minutes') >= 80 then
    raise exception 'busy';
  end if;
  if (select count(*) from public.orders where restaurant_id = rid and table_label = tbl and created_at > now() - interval '10 minutes') >= 6 then
    raise exception 'too_many';
  end if;
  for line in select value from jsonb_array_elements(p_items) loop
    it := pub -> 'items' -> (line ->> 'id');
    if it is null then raise exception 'unknown_item'; end if;
    if coalesce((it ->> 'a')::boolean, true) is false then raise exception 'sold_out'; end if;
    if jsonb_typeof(line -> 'qty') is distinct from 'number' then raise exception 'bad_qty'; end if;
    qty := (line ->> 'qty')::numeric::int;
    if qty < 1 or qty > 20 then raise exception 'bad_qty'; end if;
    lines := lines || jsonb_build_object('id', line ->> 'id', 'name', it ->> 'n', 'qty', qty, 'price', (it ->> 'p')::bigint,
      'note', left(coalesce(line ->> 'note', ''), 120));
    total := total + qty * (it ->> 'p')::bigint;
  end loop;
  -- Order numbers start from 1 every day (India time)
  perform pg_advisory_xact_lock(hashtext(rid::text));
  select count(*) + 1 into n from public.orders
    where restaurant_id = rid and created_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata');
  insert into public.orders (restaurant_id, number, table_label, items, total_minor, note)
    values (rid, n, tbl, lines, total, left(coalesce(p_note, ''), 200))
    returning * into o;
  return public.order_json(o, true);
end $$;

-- A guest checks their own order (needs the token they got when placing it).
create or replace function public.order_status(p_id uuid, p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.order_json(o) from public.orders o where o.id = p_id and o.guest_token = p_token
$$;

-- Kitchen screen: orders of the last 24 hours that changed since p_since (all of them when null).
create or replace function public.kitchen_orders(p_slug text, p_key text, p_since timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare rid uuid;
begin
  select id into rid from public.restaurants where slug = lower(p_slug) and kitchen_key = p_key;
  if rid is null then raise exception 'bad_key'; end if;
  return jsonb_build_object('now', now(), 'orders', coalesce((
    select jsonb_agg(public.order_json(o) order by o.created_at)
    from public.orders o
    where o.restaurant_id = rid and o.created_at > now() - interval '24 hours'
      and (p_since is null or o.updated_at > p_since)), '[]'::jsonb));
end $$;

create or replace function public.kitchen_update(p_slug text, p_key text, p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare rid uuid; o public.orders;
begin
  select id into rid from public.restaurants where slug = lower(p_slug) and kitchen_key = p_key;
  if rid is null then raise exception 'bad_key'; end if;
  if p_status not in ('new', 'accepted', 'ready', 'served', 'rejected') then raise exception 'bad_status'; end if;
  update public.orders set status = p_status, updated_at = now() where id = p_id and restaurant_id = rid returning * into o;
  if o.id is null then raise exception 'not_found'; end if;
  return public.order_json(o);
end $$;

-- Owner: new kitchen link (the old one stops working).
create or replace function public.reset_kitchen_key(p_restaurant uuid)
returns text language sql security definer set search_path = '' as $$
  update public.restaurants set kitchen_key = encode(extensions.gen_random_bytes(12), 'hex')
  where id = p_restaurant and owner_id = auth.uid()
  returning kitchen_key
$$;

revoke all on function public.place_order(text, text, jsonb, text) from public;
revoke all on function public.order_status(uuid, uuid) from public;
revoke all on function public.kitchen_orders(text, text, timestamptz) from public;
revoke all on function public.kitchen_update(text, text, uuid, text) from public;
revoke all on function public.reset_kitchen_key(uuid) from public, anon;
grant execute on function public.place_order(text, text, jsonb, text) to anon, authenticated;
grant execute on function public.order_status(uuid, uuid) to anon, authenticated;
grant execute on function public.kitchen_orders(text, text, timestamptz) to anon, authenticated;
grant execute on function public.kitchen_update(text, text, uuid, text) to anon, authenticated;
grant execute on function public.reset_kitchen_key(uuid) to authenticated;
