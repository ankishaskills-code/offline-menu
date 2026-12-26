-- A platform admin can be named by email before they have an account: as soon as that email
-- signs up and is confirmed (only its inbox can do that), the account becomes a platform admin.
--   insert into public.platform_admin_invites (email) values ('<email, lower case>');
create table public.platform_admin_invites (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.platform_admin_invites enable row level security;
revoke all on public.platform_admin_invites from anon, authenticated;

create or replace function public.grant_invited_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and exists (select 1 from public.platform_admin_invites where email = lower(new.email)) then
    insert into public.platform_admins (user_id) values (new.id) on conflict do nothing;
    delete from public.platform_admin_invites where email = lower(new.email);
  end if;
  return new;
end $$;
revoke all on function public.grant_invited_admin() from public, anon, authenticated;

create trigger grant_invited_admin after insert or update of email_confirmed_at on auth.users
  for each row execute function public.grant_invited_admin();
