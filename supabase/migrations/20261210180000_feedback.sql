-- =====================================================================
-- Feedback from testers: the "Send feedback" page.
-- One row per report: what it's about, the text, the page the tester
-- came from, and an optional picture in the private feedback-images bucket.
-- Testers can only add and read their own reports. Read them all in the
-- Supabase dashboard (Table editor > feedback), which bypasses RLS.
-- =====================================================================

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('bug', 'feature', 'idea')),
  message text not null check (length(btrim(message)) between 1 and 5000),
  page text check (length(page) <= 300),        -- route the tester came from, e.g. /book/<id>
  picture_path text check (length(picture_path) <= 300), -- object name in feedback-images
  user_agent text check (length(user_agent) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);
create index if not exists feedback_user_id_idx on public.feedback (user_id);

alter table public.feedback enable row level security;

-- New tables don't get the blanket grants from the initial schema.
grant select, insert on public.feedback to authenticated;
grant all on public.feedback to service_role;

create policy "feedback: insert own" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid())
              and (picture_path is null
                   or split_part(picture_path, '/', 1) = (select auth.uid())::text));

create policy "feedback: read own" on public.feedback
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- feedback-images Storage bucket: private, one folder per tester.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-images', 'feedback-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "feedback-images: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'feedback-images'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "feedback-images: read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'feedback-images'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
