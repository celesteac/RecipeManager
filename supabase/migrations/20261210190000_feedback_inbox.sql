-- =====================================================================
-- Feedback inbox: one admin account can read and triage all feedback.
--
-- The admin is whoever signs in as happyrecipes.support@gmail.com, but
-- only once that address is confirmed, so nobody can claim it by signing
-- up with it first. is_admin() reads auth.users (users can't change
-- their own row there), so it can't be faked from the app.
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    where u.id = (select auth.uid())
      and lower(u.email) = 'happyrecipes.support@gmail.com'
      and u.email_confirmed_at is not null
  );
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------
-- feedback: done flag, sender's profile for embedding, admin access.
-- ---------------------------------------------------------------------
alter table public.feedback add column if not exists done_at timestamptz;

-- Lets the app embed the sender's name: select('*, profiles(...)').
alter table public.feedback
  add constraint feedback_user_profile_fkey foreign key (user_id) references public.profiles (id) on delete cascade;

create policy "feedback: admin reads all" on public.feedback
  for select to authenticated
  using ((select public.is_admin()));

-- The admin can only change done_at (column grant below).
create policy "feedback: admin marks done" on public.feedback
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
grant update (done_at) on public.feedback to authenticated;

create policy "feedback-images: admin reads all" on storage.objects
  for select to authenticated
  using (bucket_id = 'feedback-images' and (select public.is_admin()));

-- ---------------------------------------------------------------------
-- Live Google Sheet: a secret key in the feedback-csv function's link.
-- Only the admin can see or replace it; the function checks it with the
-- service role. No policies, so the app can't read this table directly.
-- ---------------------------------------------------------------------
create table if not exists public.admin_secrets (
  name text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.admin_secrets enable row level security;
revoke all on public.admin_secrets from anon, authenticated;
grant all on public.admin_secrets to service_role;

-- Returns the sheet key, making one the first time. Pass renew => true to
-- replace it, which turns the old link off.
create or replace function public.feedback_sheet_key(renew boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  k text;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can do that' using errcode = '42501';
  end if;
  if not renew then
    select value into k from public.admin_secrets where name = 'feedback_sheet_key';
    if k is not null then return k; end if;
  end if;
  k := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.admin_secrets (name, value) values ('feedback_sheet_key', k)
  on conflict (name) do update set value = excluded.value, updated_at = now();
  return k;
end;
$$;
revoke execute on function public.feedback_sheet_key(boolean) from public, anon;
grant execute on function public.feedback_sheet_key(boolean) to authenticated;
