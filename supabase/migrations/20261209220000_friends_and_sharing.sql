-- =====================================================================
-- Feature 2: friends and recipe sharing
--
-- Friends
--   1. friendships_guard trigger: a request can only go pending -> accepted,
--      and nobody can rewrite who it is between.
--   2. Unfriending also removes the recipe_shares between the two people.
--   3. RPCs: search_users, friend_list, send_friend_request,
--      respond_friend_request, remove_friend.
--   9. Profile pages for other people: user_profile, profile_recipes,
--      profile_books (only what you're allowed to see).
--
-- Copying a friend's recipe (celeste's rules)
--   4. clone_recipe makes a static copy owned by the new user that never
--      updates. Only the cover photo comes along, and the copy points at
--      the SAME images row (no file is copied).
--   5. images rows can't be edited, so a shared cover can't change under
--      anyone. Replacing a cover moves only that recipe's recipe_images
--      row to a new image (save_recipe already does this).
--   6. images.uploaded_by is ON DELETE SET NULL, so deleting an account
--      doesn't take away covers that friends copied.
--   7. Orphan cleanup: when nothing points at an image any more (no
--      recipe, no profile avatar, no book cover), its images row is
--      deleted and its file is queued in images_to_delete. The
--      purge-images Edge Function deletes the queued files through the
--      Storage API (deleting storage.objects rows in SQL leaves the file
--      behind), and also sweeps photos that were uploaded but never used.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Friend requests can only be accepted, never rewritten.
-- The "addressee responds" UPDATE policy only checks addressee_id, so
-- without this the addressee could change requester_id to anyone.
-- ---------------------------------------------------------------------
create function public.friendships_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id then
    raise exception 'A friend request can''t be moved to other people';
  end if;
  if old.status = 'accepted' and new.status <> 'accepted' then
    raise exception 'To unfriend someone, remove the friendship instead';
  end if;
  return new;
end;
$$;
create trigger friendships_guard before update on public.friendships
  for each row execute function public.friendships_guard();

-- ---------------------------------------------------------------------
-- 2. Unfriend -> remove direct shares between the two people.
-- ---------------------------------------------------------------------
create function public.friendships_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.recipe_shares s
  using public.recipes r
  where r.id = s.recipe_id
    and ((r.owner_id = old.requester_id and s.shared_with = old.addressee_id)
      or (r.owner_id = old.addressee_id and s.shared_with = old.requester_id));
  return old;
end;
$$;
revoke execute on function public.friendships_after_delete() from public, anon, authenticated;
create trigger friendships_after_delete after delete on public.friendships
  for each row execute function public.friendships_after_delete();

-- ---------------------------------------------------------------------
-- 3. Friend RPCs
-- relationship values, always from the signed-in user's point of view:
--   'friend'    accepted, either direction
--   'outgoing'  I sent a request that is still pending
--   'incoming'  they sent me a request that is still pending
--   'none'      no row
-- ---------------------------------------------------------------------
create function public.relationship_with(other uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
             when f.status = 'accepted'          then 'friend'
             when f.requester_id = auth.uid()    then 'outgoing'
             else 'incoming'
           end
    from public.friendships f
    where (f.requester_id = auth.uid() and f.addressee_id = other)
       or (f.requester_id = other and f.addressee_id = auth.uid())
  ), 'none');
$$;

-- How many friends we have in common.
create function public.mutual_friend_count(other uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select case when requester_id = auth.uid() then addressee_id else requester_id end as id
    from public.friendships
    where status = 'accepted' and auth.uid() in (requester_id, addressee_id)
  ), theirs as (
    select case when requester_id = other then addressee_id else requester_id end as id
    from public.friendships
    where status = 'accepted' and other in (requester_id, addressee_id)
  )
  select count(*)::int from mine join theirs using (id);
$$;

-- Find people by username or display name (case-insensitive, partial).
-- Leaves out the signed-in user. Friends and requests sort first.
create function public.search_users(query text, max_results int default 20)
returns table (
  id               uuid,
  username         text,
  display_name     text,
  avatar_path      text,
  relationship     text,
  mutual_friends   int
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select '%' || replace(replace(replace(trim(query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat)
  select p.id, p.username, p.display_name, i.storage_path, public.relationship_with(p.id) as rel,
         public.mutual_friend_count(p.id)
  from public.profiles p
  cross join q
  left join public.images i on i.id = p.avatar_image_id
  where auth.uid() is not null
    and p.id <> auth.uid()
    and length(trim(query)) > 0
    and (p.username ilike q.pat or p.display_name ilike q.pat)
  order by (public.relationship_with(p.id) = 'none'), lower(coalesce(p.display_name, p.username))
  limit least(greatest(coalesce(max_results, 20), 1), 50);
$$;

-- My friends plus pending requests both ways, with how many of their
-- recipes I can see.
create function public.friend_list()
returns table (
  id            uuid,
  username      text,
  display_name  text,
  avatar_path   text,
  relationship  text,
  since         timestamptz,
  recipe_count  int
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, i.storage_path,
         case when f.status = 'accepted' then 'friend'
              when f.requester_id = auth.uid() then 'outgoing'
              else 'incoming' end,
         coalesce(f.responded_at, f.created_at),
         (select count(*)::int from public.recipes r
          where r.owner_id = p.id
            and (r.visibility in ('public', 'friends') and f.status = 'accepted'
                 or r.visibility = 'public'
                 or exists (select 1 from public.recipe_shares s
                            where s.recipe_id = r.id and s.shared_with = auth.uid())))
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  left join public.images i on i.id = p.avatar_image_id
  where auth.uid() in (f.requester_id, f.addressee_id)
  order by (f.status = 'accepted'), lower(coalesce(p.display_name, p.username));
$$;

-- Send a request. If they already asked me, this accepts theirs instead.
-- Returns the new relationship ('outgoing' or 'friend').
create function public.send_friend_request(other uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  rel text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if other is null or other = me then raise exception 'You can''t friend yourself'; end if;
  if not exists (select 1 from public.profiles where id = other) then
    raise exception 'User not found';
  end if;

  rel := public.relationship_with(other);
  if rel = 'incoming' then
    update public.friendships set status = 'accepted'
    where requester_id = other and addressee_id = me;
    return 'friend';
  elsif rel = 'none' then
    insert into public.friendships (requester_id, addressee_id) values (me, other)
    on conflict do nothing;
    return public.relationship_with(other);
  end if;
  return rel;  -- already 'friend' or 'outgoing'
end;
$$;

-- Accept or decline a request someone sent me. Declining deletes it, so
-- they can ask again later. Returns the new relationship.
create function public.respond_friend_request(requester uuid, accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if accept then
    update public.friendships set status = 'accepted'
    where requester_id = requester and addressee_id = me and status = 'pending';
    if not found then raise exception 'No friend request from that user'; end if;
    return 'friend';
  else
    delete from public.friendships
    where requester_id = requester and addressee_id = me and status = 'pending';
    if not found then raise exception 'No friend request from that user'; end if;
    return 'none';
  end if;
end;
$$;

-- Unfriend, or cancel a request I sent. Either direction.
create function public.remove_friend(other uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.friendships
  where (requester_id = auth.uid() and addressee_id = other)
     or (requester_id = other and addressee_id = auth.uid());
$$;

revoke execute on function public.relationship_with(uuid), public.search_users(text, int),
  public.friend_list(), public.send_friend_request(uuid),
  public.respond_friend_request(uuid, boolean), public.remove_friend(uuid) from public, anon;
grant execute on function public.relationship_with(uuid), public.search_users(text, int),
  public.friend_list(), public.send_friend_request(uuid),
  public.respond_friend_request(uuid, boolean), public.remove_friend(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. clone_recipe: static copy, cover photo only.
-- The copy's "from the kitchen of" keeps the original kitchen (the
-- owner's own from_kitchen_of, else their display name).
-- ---------------------------------------------------------------------
create or replace function public.clone_recipe(source_recipe_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     uuid := auth.uid();
  new_id uuid := gen_random_uuid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if not public.can_view_recipe(source_recipe_id) then
    raise exception 'Recipe not found';
  end if;

  insert into public.recipes (id, owner_id, cloned_from_id, title, description, visibility,
    source_url, prep_minutes, cook_minutes, total_minutes, servings, materials,
    instructions, notes, nutrition)
  select new_id, me, r.id, r.title, r.description, 'private',
    r.source_url, r.prep_minutes, r.cook_minutes, r.total_minutes, r.servings, r.materials,
    r.instructions, r.notes, r.nutrition
  from public.recipes r
  where r.id = source_recipe_id;
  -- recipes_after_insert has made my recipe_metadata row.

  update public.recipe_metadata m
  set from_kitchen_of = coalesce(
        (select om.from_kitchen_of from public.recipe_metadata om
         join public.recipes r on r.id = om.recipe_id and om.user_id = r.owner_id
         where om.recipe_id = source_recipe_id),
        (select p.display_name from public.recipes r
         join public.profiles p on p.id = r.owner_id
         where r.id = source_recipe_id))
  where m.user_id = me and m.recipe_id = new_id;

  insert into public.recipe_ingredients (recipe_id, position, section, quantity, unit, name, note)
  select new_id, i.position, i.section, i.quantity, i.unit, i.name, i.note
  from public.recipe_ingredients i
  where i.recipe_id = source_recipe_id;

  -- Cover only: point at the same images row. Gallery photos stay behind.
  insert into public.recipe_images (recipe_id, image_id, role, position)
  select new_id, ri.image_id, 'cover', 0
  from public.recipe_images ri
  where ri.recipe_id = source_recipe_id and ri.role = 'cover';

  return new_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. images rows are read-only once made. Changing a photo means a new
-- images row; cleanup (7) removes the old one when nothing uses it.
-- Deleting is cleanup's job too, so one person can't delete a cover
-- that a friend's copy still shows.
-- ---------------------------------------------------------------------
drop policy "images: update own" on public.images;
drop policy "images: delete own" on public.images;

-- Same for the files: you can only delete your own file while no images
-- row uses it (the app does this when a fresh upload fails half way).
drop policy "recipe-images: delete own" on storage.objects;
create policy "recipe-images: delete own unused" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recipe-images'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and not exists (select 1 from public.images i where i.storage_path = objects.name));

-- ---------------------------------------------------------------------
-- 6. Keep images when their uploader's account is deleted.
-- Built-in images still have no uploader; uploaded ones may now lose
-- theirs.
-- ---------------------------------------------------------------------
alter table public.images drop constraint images_uploaded_by_fkey;
alter table public.images
  add constraint images_uploaded_by_fkey
  foreign key (uploaded_by) references public.profiles (id) on delete set null;
alter table public.images drop constraint images_default_has_no_owner;
alter table public.images
  add constraint images_default_has_no_owner check (not is_default or uploaded_by is null);

-- ---------------------------------------------------------------------
-- 7. Orphan cleanup
-- ---------------------------------------------------------------------
-- Files waiting to be deleted from Storage. Only the service role (the
-- purge-images Edge Function) reads it.
create table public.images_to_delete (
  storage_path text primary key,
  queued_at    timestamptz not null default now()
);
alter table public.images_to_delete enable row level security;
revoke all on public.images_to_delete from anon, authenticated;

create function public.image_in_use(iid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.recipe_images where image_id = iid)
      or exists (select 1 from public.profiles where avatar_image_id = iid)
      or exists (select 1 from public.recipe_books where cover_image_id = iid);
$$;

-- Delete the image and queue its file if nothing uses it. Built-in
-- images are never deleted. Returns true if it was deleted.
create function public.delete_image_if_unused(iid uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  path text;
begin
  if iid is null or public.image_in_use(iid) then
    return false;
  end if;
  delete from public.images where id = iid and not is_default
  returning storage_path into path;
  if path is null then
    return false;
  end if;
  insert into public.images_to_delete (storage_path) values (path)
  on conflict (storage_path) do nothing;
  return true;
end;
$$;

-- Trigger body: the image this row USED to point at may now be unused.
-- Runs as a deferred constraint trigger, i.e. at COMMIT, so swapping a
-- cover inside one transaction (save_recipe deletes then re-adds the
-- cover row) never deletes an image that ends up still in use.
create function public.release_old_image()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  col    text := tg_argv[0];  -- the column that points at images
  old_id uuid := (to_jsonb(old) ->> col)::uuid;
begin
  if tg_op = 'UPDATE' and old_id is not distinct from (to_jsonb(new) ->> col)::uuid then
    return null;
  end if;
  perform public.delete_image_if_unused(old_id);
  return null;
end;
$$;

create constraint trigger recipe_images_release_image
  after delete or update of image_id on public.recipe_images
  deferrable initially deferred
  for each row execute function public.release_old_image('image_id');
create constraint trigger profiles_release_avatar
  after delete or update of avatar_image_id on public.profiles
  deferrable initially deferred
  for each row execute function public.release_old_image('avatar_image_id');
create constraint trigger recipe_books_release_cover
  after delete or update of cover_image_id on public.recipe_books
  deferrable initially deferred
  for each row execute function public.release_old_image('cover_image_id');

-- Photos uploaded but never attached to anything (the person picked a
-- cover, then cancelled the form). The Edge Function calls this before
-- each purge. Returns how many were queued.
create function public.queue_unused_images(older_than interval default interval '1 day')
returns int
language sql
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.images i
  where not i.is_default
    and i.created_at < now() - older_than
    and public.delete_image_if_unused(i.id);
$$;

revoke execute on function public.image_in_use(uuid), public.delete_image_if_unused(uuid),
  public.release_old_image(), public.queue_unused_images(interval)
  from public, anon, authenticated;
grant execute on function public.queue_unused_images(interval) to service_role;
grant all on public.images_to_delete to service_role;

-- Anything already orphaned before this migration (only images older
-- than a day, so nothing being uploaded right now).
select public.queue_unused_images();

-- ---------------------------------------------------------------------
-- 8. Metadata and books: own recipes only.
-- ---------------------------------------------------------------------
-- Rows like this can't be made through the app, but clear any that exist.
delete from public.recipe_metadata m
using public.recipes r
where r.id = m.recipe_id and m.user_id <> r.owner_id;   -- cascades to recipe_tags
delete from public.recipe_book_recipes br
using public.recipe_books b, public.recipes r
where b.id = br.book_id and r.id = br.recipe_id and b.owner_id <> r.owner_id;

drop policy "recipe_metadata: add own" on public.recipe_metadata;
create policy "recipe_metadata: add own, my recipes only" on public.recipe_metadata
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_recipe_owner(recipe_id));
-- recipe_tags rows need a recipe_metadata row (composite FK), so tags
-- follow the same rule.

drop policy "recipe_book_recipes: add" on public.recipe_book_recipes;
create policy "recipe_book_recipes: add my recipes" on public.recipe_book_recipes
  for insert to authenticated
  with check (exists (select 1 from public.recipe_books b
                      where b.id = book_id and b.owner_id = (select auth.uid()))
              and public.is_recipe_owner(recipe_id));


-- ---------------------------------------------------------------------
-- 9. Someone else's profile page.
-- Everything here is limited to what the signed-in user may see:
-- recipes pass can_view_recipe(), and books only count those recipes.
-- ---------------------------------------------------------------------
-- Header of a profile: who they are, how you're connected, and counts.
create function public.user_profile(uid uuid)
returns table (
  id             uuid,
  username       text,
  display_name   text,
  bio            text,
  avatar_path    text,
  joined_at      timestamptz,
  relationship   text,
  friends_since  timestamptz,
  friend_count   int,
  mutual_friends int,
  recipe_count   int,
  public_count   int,
  book_count     int
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.bio, i.storage_path, p.created_at,
         public.relationship_with(p.id),
         (select f.responded_at from public.friendships f
          where f.status = 'accepted'
            and ((f.requester_id = auth.uid() and f.addressee_id = p.id)
              or (f.requester_id = p.id and f.addressee_id = auth.uid()))),
         (select count(*)::int from public.friendships f
          where f.status = 'accepted' and p.id in (f.requester_id, f.addressee_id)),
         public.mutual_friend_count(p.id),
         (select count(*)::int from public.recipes r
          where r.owner_id = p.id and public.can_view_recipe(r.id)),
         (select count(*)::int from public.recipes r
          where r.owner_id = p.id and r.visibility = 'public'),
         (select count(*)::int from public.recipe_books b
          where b.owner_id = p.id and b.kind = 'collection'
            and exists (select 1 from public.recipe_book_recipes br
                        where br.book_id = b.id and public.can_view_recipe(br.recipe_id)))
  from public.profiles p
  left join public.images i on i.id = p.avatar_image_id
  where p.id = uid and auth.uid() is not null;
$$;

-- Their recipes that I can open, newest first, with THEIR tags (read
-- only; they stay on their recipe) and which of their books hold it.
create function public.profile_recipes(uid uuid)
returns table (
  id            uuid,
  title         text,
  total_minutes int,
  visibility    text,
  cover_path    text,
  tags          text[],
  book_ids      uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.title, r.total_minutes, r.visibility,
         (select i.storage_path from public.recipe_images ri
          join public.images i on i.id = ri.image_id
          where ri.recipe_id = r.id and ri.role = 'cover'),
         coalesce((select array_agg(t.name order by t.name) from public.recipe_tags rt
                   join public.tags t on t.id = rt.tag_id
                   where rt.recipe_id = r.id and rt.user_id = r.owner_id), '{}'),
         coalesce((select array_agg(br.book_id) from public.recipe_book_recipes br
                   join public.recipe_books b on b.id = br.book_id and b.owner_id = r.owner_id
                   where br.recipe_id = r.id), '{}')
  from public.recipes r
  where r.owner_id = uid and public.can_view_recipe(r.id)
  order by r.created_at desc;
$$;

-- Their hand-picked books that hold at least one recipe I can open,
-- counting only those recipes. (Smart books are saved searches over
-- their own tags and favorites, so they aren't shown.)
create function public.profile_books(uid uuid)
returns table (
  id           uuid,
  name         text,
  description  text,
  cover_path   text,
  recipe_count int
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.name, b.description, i.storage_path, c.n
  from public.recipe_books b
  left join public.images i on i.id = b.cover_image_id
  cross join lateral (
    select count(*)::int as n from public.recipe_book_recipes br
    where br.book_id = b.id and public.can_view_recipe(br.recipe_id)
  ) c
  where b.owner_id = uid and b.kind = 'collection' and c.n > 0
  order by b.position, b.created_at;
$$;

revoke execute on function public.mutual_friend_count(uuid), public.user_profile(uuid),
  public.profile_recipes(uuid), public.profile_books(uuid) from public, anon;
grant execute on function public.mutual_friend_count(uuid), public.user_profile(uuid),
  public.profile_recipes(uuid), public.profile_books(uuid) to authenticated;
