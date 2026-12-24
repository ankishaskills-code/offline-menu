-- SaaS Phase 2 schema (applied to the "menu3d" Supabase project, region ap-south-1).
-- Restaurants and their draft menu. The guest site reads only the published menu.json from
-- storage; it never queries these tables.

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slug text not null unique
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and slug not in ('demo', 'admin', 'www', 'api', 'app', 'menu', 'test')),
  name text not null check (char_length(name) between 1 and 80),
  plan text not null default 'trial' check (plan in ('trial', 'basic', 'pro')),
  is_active boolean not null default true,
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index restaurants_owner_idx on public.restaurants (owner_id);

create table public.menus (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  data jsonb not null check (pg_column_size(data) < 3000000),
  updated_at timestamptz not null default now()
);

alter table public.restaurants enable row level security;
alter table public.menus enable row level security;

-- Owners create a restaurant (slug + name only; plan, trial and status are set by us), rename it,
-- and may delete it. The slug is fixed once QR codes may have been printed.
revoke all on public.restaurants from anon, authenticated;
grant select, delete on public.restaurants to authenticated;
grant insert (slug, name) on public.restaurants to authenticated;
grant update (name, published_at) on public.restaurants to authenticated;

create policy "owner reads own restaurants" on public.restaurants
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "owner creates restaurants" on public.restaurants
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owner updates own restaurants" on public.restaurants
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner deletes own restaurants" on public.restaurants
  for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.menus from anon, authenticated;
grant select, insert, update on public.menus to authenticated;

create policy "owner reads own menu" on public.menus
  for select to authenticated
  using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = (select auth.uid())));
create policy "owner creates own menu" on public.menus
  for insert to authenticated
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = (select auth.uid())));
create policy "owner saves own menu" on public.menus
  for update to authenticated
  using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = (select auth.uid())));

-- Is a link name free? (Other restaurants' rows are hidden by RLS, so this answers yes/no only.)
create or replace function public.slug_available(p_slug text)
returns boolean language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from public.restaurants where slug = lower(p_slug)) $$;
revoke all on function public.slug_available(text) from public, anon;
grant execute on function public.slug_available(text) to authenticated;

-- Files: one public bucket. Guests read published files by public URL.
--   r/<restaurant id>/...          photos, logos, 3D models, turning sheets
--   published/<slug>/menu.json     what guests' phones load
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu', 'menu', true, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'model/gltf-binary', 'application/json'])
on conflict (id) do nothing;

create or replace function public.owns_menu_path(p_name text)
returns boolean language sql stable security invoker set search_path = ''
as $$
  select case (storage.foldername(p_name))[1]
    when 'r' then exists (select 1 from public.restaurants r where r.id::text = (storage.foldername(p_name))[2] and r.owner_id = auth.uid())
    when 'published' then exists (select 1 from public.restaurants r where r.slug = (storage.foldername(p_name))[2] and r.owner_id = auth.uid() and r.is_active)
    else false
  end
$$;
revoke all on function public.owns_menu_path(text) from public, anon;
grant execute on function public.owns_menu_path(text) to authenticated;

create policy "owners read own files" on storage.objects
  for select to authenticated using (bucket_id = 'menu' and public.owns_menu_path(name));
create policy "owners add own files" on storage.objects
  for insert to authenticated with check (bucket_id = 'menu' and public.owns_menu_path(name));
create policy "owners replace own files" on storage.objects
  for update to authenticated using (bucket_id = 'menu' and public.owns_menu_path(name)) with check (bucket_id = 'menu' and public.owns_menu_path(name));
create policy "owners delete own files" on storage.objects
  for delete to authenticated using (bucket_id = 'menu' and public.owns_menu_path(name));
