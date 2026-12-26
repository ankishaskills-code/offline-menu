-- SaaS Phase 4: Super Admin. The platform owner sees every restaurant, records payments
-- (UPI / cash / bank, entered by hand), sets plans and prices, pauses or resumes a menu and
-- switches the 3D add-on. Restaurant owners see their own plan and payments and pay by UPI.

-- Who is a platform admin (added by hand: insert into public.platform_admins values ('<user id>');)
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.platform_admins where user_id = auth.uid()) $$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- Plans and prices (editable in Super Admin)
create table public.plans (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,19}$' and id <> 'trial'),
  name text not null check (char_length(name) between 1 and 40),
  price_minor integer not null check (price_minor between 0 and 100000000),
  months integer not null default 1 check (months between 1 and 36),
  includes_3d boolean not null default false,
  is_active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select, insert, update on public.plans to authenticated;
create policy "signed-in users read plans" on public.plans for select to authenticated
  using (is_active or (select public.is_platform_admin()));
create policy "admins add plans" on public.plans for insert to authenticated with check ((select public.is_platform_admin()));
create policy "admins change plans" on public.plans for update to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));
insert into public.plans (id, name, price_minor, months, includes_3d, sort) values
  ('basic', 'Basic', 15000, 1, false, 1),
  ('basic-year', 'Basic (1 year)', 150000, 12, false, 2),
  ('pro', 'Pro with 3D', 49900, 1, true, 3);

-- How owners pay the platform (one row)
create table public.platform_settings (
  id integer primary key default 1 check (id = 1),
  upi_id text not null default '' check (char_length(upi_id) <= 60),
  payee_name text not null default '' check (char_length(payee_name) <= 60),
  whatsapp text not null default '' check (char_length(whatsapp) <= 20),
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);
alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to authenticated;
grant update (upi_id, payee_name, whatsapp, updated_at) on public.platform_settings to authenticated;
create policy "signed-in users read payment details" on public.platform_settings for select to authenticated using (true);
create policy "admins change payment details" on public.platform_settings for update to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- Restaurants: plan is 'trial' or a plan id; paid_until after a payment; 3D add-on switch
alter table public.restaurants drop constraint if exists restaurants_plan_check;
alter table public.restaurants
  add column paid_until timestamptz,
  add column allow_3d boolean not null default false,
  add column paused_reason text not null default '' check (char_length(paused_reason) <= 120);

-- Payments, entered by the platform admin
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  plan_id text references public.plans(id),
  amount_minor integer not null check (amount_minor > 0 and amount_minor <= 100000000),
  method text not null check (method in ('upi', 'cash', 'bank', 'other')),
  reference text not null default '' check (char_length(reference) <= 80),
  note text not null default '' check (char_length(note) <= 200),
  period_start timestamptz not null,
  period_end timestamptz not null,
  recorded_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index payments_restaurant_idx on public.payments (restaurant_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
create policy "owners read own payments, admins all" on public.payments for select to authenticated
  using ((select public.is_platform_admin())
    or exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = (select auth.uid())));

-- Admins also read every restaurant (owners still see only their own)
create policy "admins read all restaurants" on public.restaurants for select to authenticated
  using ((select public.is_platform_admin()));

-- All restaurants with owner email and status, for Super Admin
create or replace function public.admin_restaurants()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not_admin'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'name', r.name, 'plan', r.plan, 'is_active', r.is_active,
      'paused_reason', r.paused_reason, 'allow_3d', r.allow_3d, 'trial_ends_at', r.trial_ends_at,
      'paid_until', r.paid_until, 'published_at', r.published_at, 'created_at', r.created_at,
      'owner_email', u.email,
      'items', coalesce(jsonb_array_length(m.data -> 'menu' -> 'items'), 0),
      'last_payment', (select jsonb_build_object('amount', p.amount_minor, 'at', p.created_at)
                       from public.payments p where p.restaurant_id = r.id order by p.created_at desc limit 1),
      'paid_total', (select coalesce(sum(p.amount_minor), 0) from public.payments p where p.restaurant_id = r.id)
    ) order by r.created_at desc)
    from public.restaurants r
    left join auth.users u on u.id = r.owner_id
    left join public.menus m on m.restaurant_id = r.id), '[]'::jsonb);
end $$;

-- Record a payment: the paid period starts when the current one ends (or today)
create or replace function public.admin_record_payment(p_restaurant uuid, p_plan text, p_amount integer,
  p_method text, p_reference text default '', p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pl public.plans;
  r public.restaurants;
  start_at timestamptz;
  end_at timestamptz;
  pay public.payments;
begin
  if not public.is_platform_admin() then raise exception 'not_admin'; end if;
  select * into pl from public.plans where id = p_plan;
  if pl.id is null then raise exception 'unknown_plan'; end if;
  select * into r from public.restaurants where id = p_restaurant for update;
  if r.id is null then raise exception 'not_found'; end if;
  start_at := greatest(now(), coalesce(r.paid_until, now()));
  end_at := start_at + make_interval(months => pl.months);
  insert into public.payments (restaurant_id, plan_id, amount_minor, method, reference, note, period_start, period_end)
    values (r.id, pl.id, p_amount, p_method, left(coalesce(p_reference, ''), 80), left(coalesce(p_note, ''), 200), start_at, end_at)
    returning * into pay;
  update public.restaurants set plan = pl.id, paid_until = end_at, allow_3d = allow_3d or pl.includes_3d where id = r.id;
  return jsonb_build_object('id', pay.id, 'period_start', start_at, 'period_end', end_at);
end $$;

-- Undo a payment entered by mistake (the paid period goes back by the same length)
create or replace function public.admin_delete_payment(p_payment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pay public.payments;
begin
  if not public.is_platform_admin() then raise exception 'not_admin'; end if;
  delete from public.payments where id = p_payment returning * into pay;
  if pay.id is null then raise exception 'not_found'; end if;
  update public.restaurants set
    paid_until = (select max(period_end) from public.payments where restaurant_id = pay.restaurant_id),
    plan = coalesce((select plan_id from public.payments where restaurant_id = pay.restaurant_id order by created_at desc limit 1), 'trial')
  where id = pay.restaurant_id;
end $$;

-- Change a restaurant: pause/resume, 3D add-on, trial end, plan
create or replace function public.admin_update_restaurant(p_restaurant uuid, p_patch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'not_admin'; end if;
  if p_patch ? 'plan' and p_patch ->> 'plan' <> 'trial' and not exists (select 1 from public.plans where id = p_patch ->> 'plan') then
    raise exception 'unknown_plan';
  end if;
  update public.restaurants set
    is_active = coalesce((p_patch ->> 'is_active')::boolean, is_active),
    paused_reason = coalesce(left(p_patch ->> 'paused_reason', 120), paused_reason),
    allow_3d = coalesce((p_patch ->> 'allow_3d')::boolean, allow_3d),
    trial_ends_at = coalesce((p_patch ->> 'trial_ends_at')::timestamptz, trial_ends_at),
    plan = coalesce(p_patch ->> 'plan', plan)
  where id = p_restaurant;
  if not found then raise exception 'not_found'; end if;
end $$;

revoke all on function public.admin_restaurants() from public, anon;
revoke all on function public.admin_record_payment(uuid, text, integer, text, text, text) from public, anon;
revoke all on function public.admin_delete_payment(uuid) from public, anon;
revoke all on function public.admin_update_restaurant(uuid, jsonb) from public, anon;
grant execute on function public.admin_restaurants() to authenticated;
grant execute on function public.admin_record_payment(uuid, text, integer, text, text, text) to authenticated;
grant execute on function public.admin_delete_payment(uuid) to authenticated;
grant execute on function public.admin_update_restaurant(uuid, jsonb) to authenticated;

create or replace function public.may_add_model(p_name text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select (storage.foldername(p_name))[1] <> 'r' or (storage.foldername(p_name))[3] is distinct from 'models'
    or exists (select 1 from public.restaurants r where r.id::text = (storage.foldername(p_name))[2] and r.allow_3d)
$$;
revoke all on function public.may_add_model(text) from public, anon;
grant execute on function public.may_add_model(text) to authenticated;

-- Files: 3D models only with the 3D add-on; admins may move a paused menu's published file
create policy "admins manage published menus" on storage.objects for all to authenticated
  using (bucket_id = 'menu' and (storage.foldername(name))[1] in ('published', 'paused') and (select public.is_platform_admin()))
  with check (bucket_id = 'menu' and (storage.foldername(name))[1] in ('published', 'paused') and (select public.is_platform_admin()));

drop policy "owners add own files" on storage.objects;
create policy "owners add own files" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu' and public.owns_menu_path(name) and public.may_add_model(name));
drop policy "owners replace own files" on storage.objects;
create policy "owners replace own files" on storage.objects for update to authenticated
  using (bucket_id = 'menu' and public.owns_menu_path(name))
  with check (bucket_id = 'menu' and public.owns_menu_path(name) and public.may_add_model(name));

-- The restaurant that existed before this step keeps 3D, which it could already use
update public.restaurants set allow_3d = true where created_at < '2026-12-27';
