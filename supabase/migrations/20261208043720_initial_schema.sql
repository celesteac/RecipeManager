-- =====================================================================
-- Initial schema for RecipeManager (matches docs/erd.drawio)
-- Users/social: profiles, friendships, user_ai_settings, notes
-- Recipe content: recipes, recipe_ingredients, images, recipe_images, recipe_shares
-- Per-user organization: recipe_metadata, tags, recipe_tags,
--                        recipe_books, recipe_book_recipes
-- Every table has row level security (RLS) turned on.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Shared helper: keep updated_at current
-- ---------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =====================================================================
-- TABLES
-- =====================================================================

-- One row per auth user. Created automatically by a trigger (see below).
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  username        text unique check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name    text,
  avatar_image_id uuid,  -- FK added after images exists
  bio             text,
  created_at      timestamptz not null default now()
);

-- Uploaded photos AND the built-in icons/graphics.
-- Built-in images: is_default = true and uploaded_by is null.
-- The file itself lives in Supabase Storage at storage_path.
create table public.images (
  id           uuid primary key default gen_random_uuid(),
  uploaded_by  uuid references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  is_default   boolean not null default false,
  category     text check (category in ('avatar', 'cover', 'icon')),
  alt_text     text,
  created_at   timestamptz not null default now(),
  constraint images_default_has_no_owner check (is_default = (uploaded_by is null))
);
create index images_uploaded_by_idx on public.images (uploaded_by);

alter table public.profiles
  add constraint profiles_avatar_image_id_fkey
  foreign key (avatar_image_id) references public.images (id) on delete set null;

-- Friend requests. A pair of users can only have one row, in either direction.
create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
create unique index friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

-- Bring-your-own AI key. The key itself goes in Supabase Vault;
-- this table only stores the Vault secret's id.
create table public.user_ai_settings (
  user_id           uuid primary key references public.profiles (id) on delete cascade,
  provider          text,
  model             text,
  api_key_secret_id uuid,
  updated_at        timestamptz not null default now()
);

create table public.recipes (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete cascade,
  cloned_from_id uuid references public.recipes (id) on delete set null,
  title          text not null check (length(trim(title)) > 0),
  description    text,
  visibility     text not null default 'private'
                 check (visibility in ('private', 'friends', 'public')),
  source_url     text,
  prep_minutes   int check (prep_minutes >= 0),
  cook_minutes   int check (cook_minutes >= 0),
  total_minutes  int check (total_minutes >= 0),
  servings       text,
  materials      text,
  instructions   text,  -- markdown
  notes          text,
  nutrition      jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index recipes_owner_idx on public.recipes (owner_id);
create index recipes_public_idx on public.recipes (created_at desc) where visibility = 'public';
create index recipes_cloned_from_idx on public.recipes (cloned_from_id);

create table public.recipe_ingredients (
  id        uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position  int not null default 0,
  quantity  numeric check (quantity >= 0),
  unit      text,
  name      text not null,
  note      text
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);
create index recipe_ingredients_name_idx on public.recipe_ingredients (lower(name));  -- search by ingredient

-- Links images to recipes. Cloning a recipe copies these rows, not the files.
create table public.recipe_images (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  image_id  uuid not null references public.images (id) on delete cascade,
  role      text not null default 'gallery' check (role in ('cover', 'source', 'gallery')),
  position  int not null default 0,
  primary key (recipe_id, image_id)
);
create index recipe_images_image_idx on public.recipe_images (image_id);
-- at most one cover per recipe
create unique index recipe_images_one_cover_idx on public.recipe_images (recipe_id) where role = 'cover';

-- Share a recipe with a specific friend.
create table public.recipe_shares (
  recipe_id   uuid not null references public.recipes (id) on delete cascade,
  shared_with uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (recipe_id, shared_with)
);
create index recipe_shares_shared_with_idx on public.recipe_shares (shared_with);

-- A user's own info about a recipe (theirs or someone else's).
create table public.recipe_metadata (
  user_id         uuid not null references public.profiles (id) on delete cascade,
  recipe_id       uuid not null references public.recipes (id) on delete cascade,
  is_favorite     boolean not null default false,
  from_kitchen_of text,
  saved_at        timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
create index recipe_metadata_recipe_idx on public.recipe_metadata (recipe_id);

-- Default tags have owner_id = null. Custom tags belong to one user.
create table public.tags (
  id       uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete cascade,
  name     text not null check (length(trim(name)) > 0),
  unique nulls not distinct (owner_id, name)
);

-- A user's tag on a recipe. Hangs off recipe_metadata, so tags are per user.
create table public.recipe_tags (
  user_id   uuid not null,
  recipe_id uuid not null,
  tag_id    uuid not null references public.tags (id) on delete cascade,
  primary key (user_id, recipe_id, tag_id),
  foreign key (user_id, recipe_id)
    references public.recipe_metadata (user_id, recipe_id) on delete cascade
);
create index recipe_tags_tag_idx on public.recipe_tags (tag_id);

-- Two kinds of book:
--   collection: hand-picked recipes in recipe_book_recipes
--   smart:      a saved search stored in filter (jsonb)
create table public.recipe_books (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete cascade,
  cover_image_id uuid references public.images (id) on delete set null,
  name           text not null check (length(trim(name)) > 0),
  description    text,
  kind           text not null default 'collection' check (kind in ('collection', 'smart')),
  filter         jsonb,
  position       int not null default 0,
  created_at     timestamptz not null default now(),
  constraint recipe_books_filter_matches_kind check ((kind = 'smart') = (filter is not null))
);
create index recipe_books_owner_idx on public.recipe_books (owner_id, position);

create table public.recipe_book_recipes (
  book_id   uuid not null references public.recipe_books (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position  int not null default 0,
  added_at  timestamptz not null default now(),
  primary key (book_id, recipe_id)
);
create index recipe_book_recipes_recipe_idx on public.recipe_book_recipes (recipe_id);

-- Home screen notes. body is markdown (headings, bullets, - [ ] checkboxes).
create table public.notes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  title      text not null default 'Untitled',
  body       text not null default '',
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notes_owner_idx on public.notes (owner_id, position);

-- updated_at triggers
create trigger recipes_set_updated_at before update on public.recipes
  for each row execute function public.set_updated_at();
create trigger notes_set_updated_at before update on public.notes
  for each row execute function public.set_updated_at();
create trigger user_ai_settings_set_updated_at before update on public.user_ai_settings
  for each row execute function public.set_updated_at();

-- =====================================================================
-- New user -> profile row
-- =====================================================================
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Stamp responded_at when the addressee accepts.
create function public.friendships_set_responded_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.responded_at = now();
  end if;
  return new;
end;
$$;
create trigger friendships_responded_at before update on public.friendships
  for each row execute function public.friendships_set_responded_at();

-- A recipe can only be added to a 'collection' book.
create function public.check_book_is_collection()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.recipe_books b where b.id = new.book_id and b.kind = 'collection') then
    raise exception 'Recipes can only be added to collection books, not smart books';
  end if;
  return new;
end;
$$;
create trigger recipe_book_recipes_collection_only before insert or update on public.recipe_book_recipes
  for each row execute function public.check_book_is_collection();

-- =====================================================================
-- RLS helper functions
-- security definer so policies can look across tables without
-- triggering each other's policies (which would recurse).
-- =====================================================================
create function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a))
  );
$$;

create function public.is_recipe_owner(rid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.recipes r where r.id = rid and r.owner_id = auth.uid());
$$;

-- Owner, public, friends-only (if friends), or shared directly with me.
create function public.can_view_recipe(rid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.recipes r
    where r.id = rid
      and (
        r.owner_id = auth.uid()
        or r.visibility = 'public'
        or (r.visibility = 'friends' and public.are_friends(r.owner_id, auth.uid()))
        or exists (select 1 from public.recipe_shares s
                   where s.recipe_id = r.id and s.shared_with = auth.uid())
      )
  );
$$;

-- I can see an image if it's built in, mine, someone's avatar,
-- or attached to a recipe I can see.
create function public.can_view_image(iid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.images i
    where i.id = iid
      and (
        i.is_default
        or i.uploaded_by = auth.uid()
        or exists (select 1 from public.profiles p where p.avatar_image_id = i.id)
        or exists (select 1 from public.recipe_images ri
                   where ri.image_id = i.id and public.can_view_recipe(ri.recipe_id))
      )
  );
$$;

revoke execute on function public.are_friends(uuid, uuid), public.is_recipe_owner(uuid),
  public.can_view_recipe(uuid), public.can_view_image(uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid), public.is_recipe_owner(uuid),
  public.can_view_recipe(uuid), public.can_view_image(uuid) to authenticated;

-- =====================================================================
-- ROW LEVEL SECURITY
-- The app requires sign-in, so policies are for the authenticated role.
-- =====================================================================
alter table public.profiles            enable row level security;
alter table public.images              enable row level security;
alter table public.friendships         enable row level security;
alter table public.user_ai_settings    enable row level security;
alter table public.recipes             enable row level security;
alter table public.recipe_ingredients  enable row level security;
alter table public.recipe_images       enable row level security;
alter table public.recipe_shares       enable row level security;
alter table public.recipe_metadata     enable row level security;
alter table public.tags                enable row level security;
alter table public.recipe_tags         enable row level security;
alter table public.recipe_books        enable row level security;
alter table public.recipe_book_recipes enable row level security;
alter table public.notes               enable row level security;

-- profiles: everyone signed in can see profiles (for friend search); edit your own
create policy "profiles: read all" on public.profiles
  for select to authenticated using (true);
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- images
create policy "images: read visible" on public.images
  for select to authenticated using (public.can_view_image(id));
create policy "images: upload own" on public.images
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and is_default = false);
create policy "images: update own" on public.images
  for update to authenticated
  using (uploaded_by = (select auth.uid())) with check (uploaded_by = (select auth.uid()) and is_default = false);
create policy "images: delete own" on public.images
  for delete to authenticated using (uploaded_by = (select auth.uid()));

-- friendships: both people see the row; only the requester creates it;
-- only the addressee accepts; either one can remove it
create policy "friendships: read mine" on public.friendships
  for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));
create policy "friendships: send request" on public.friendships
  for insert to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending');
create policy "friendships: addressee responds" on public.friendships
  for update to authenticated
  using (addressee_id = (select auth.uid()))
  with check (addressee_id = (select auth.uid()));
create policy "friendships: either removes" on public.friendships
  for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- user_ai_settings: only your own
create policy "user_ai_settings: own" on public.user_ai_settings
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- recipes
create policy "recipes: read visible" on public.recipes
  for select to authenticated using (public.can_view_recipe(id));
create policy "recipes: create own" on public.recipes
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "recipes: update own" on public.recipes
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "recipes: delete own" on public.recipes
  for delete to authenticated using (owner_id = (select auth.uid()));

-- recipe_ingredients: visible with the recipe, editable by the recipe owner
create policy "recipe_ingredients: read" on public.recipe_ingredients
  for select to authenticated using (public.can_view_recipe(recipe_id));
create policy "recipe_ingredients: owner writes" on public.recipe_ingredients
  for all to authenticated
  using (public.is_recipe_owner(recipe_id)) with check (public.is_recipe_owner(recipe_id));

-- recipe_images: same, and you can only attach images you can see
create policy "recipe_images: read" on public.recipe_images
  for select to authenticated using (public.can_view_recipe(recipe_id));
create policy "recipe_images: owner adds" on public.recipe_images
  for insert to authenticated
  with check (public.is_recipe_owner(recipe_id) and public.can_view_image(image_id));
create policy "recipe_images: owner updates" on public.recipe_images
  for update to authenticated
  using (public.is_recipe_owner(recipe_id))
  with check (public.is_recipe_owner(recipe_id) and public.can_view_image(image_id));
create policy "recipe_images: owner removes" on public.recipe_images
  for delete to authenticated using (public.is_recipe_owner(recipe_id));

-- recipe_shares: owner shares with friends; the friend can see the share
create policy "recipe_shares: read" on public.recipe_shares
  for select to authenticated
  using (shared_with = (select auth.uid()) or public.is_recipe_owner(recipe_id));
create policy "recipe_shares: owner shares with friend" on public.recipe_shares
  for insert to authenticated
  with check (public.is_recipe_owner(recipe_id)
              and public.are_friends((select auth.uid()), shared_with));
create policy "recipe_shares: owner or recipient removes" on public.recipe_shares
  for delete to authenticated
  using (shared_with = (select auth.uid()) or public.is_recipe_owner(recipe_id));

-- recipe_metadata: only your own, only for recipes you can see
create policy "recipe_metadata: read own" on public.recipe_metadata
  for select to authenticated using (user_id = (select auth.uid()));
create policy "recipe_metadata: add own" on public.recipe_metadata
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_recipe(recipe_id));
create policy "recipe_metadata: update own" on public.recipe_metadata
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "recipe_metadata: delete own" on public.recipe_metadata
  for delete to authenticated using (user_id = (select auth.uid()));

-- tags: default tags are readable by everyone; custom tags are private
create policy "tags: read default and own" on public.tags
  for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy "tags: create own" on public.tags
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "tags: update own" on public.tags
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "tags: delete own" on public.tags
  for delete to authenticated using (owner_id = (select auth.uid()));

-- recipe_tags: your own, using default tags or your own tags
create policy "recipe_tags: read own" on public.recipe_tags
  for select to authenticated using (user_id = (select auth.uid()));
create policy "recipe_tags: add own" on public.recipe_tags
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.tags t
                where t.id = tag_id and (t.owner_id is null or t.owner_id = (select auth.uid())))
  );
create policy "recipe_tags: delete own" on public.recipe_tags
  for delete to authenticated using (user_id = (select auth.uid()));

-- recipe_books: your own
create policy "recipe_books: own" on public.recipe_books
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
              and (cover_image_id is null or public.can_view_image(cover_image_id)));

-- recipe_book_recipes: books you own, recipes you can see
create policy "recipe_book_recipes: read own" on public.recipe_book_recipes
  for select to authenticated
  using (exists (select 1 from public.recipe_books b
                 where b.id = book_id and b.owner_id = (select auth.uid())));
create policy "recipe_book_recipes: add" on public.recipe_book_recipes
  for insert to authenticated
  with check (exists (select 1 from public.recipe_books b
                      where b.id = book_id and b.owner_id = (select auth.uid()))
              and public.can_view_recipe(recipe_id));
create policy "recipe_book_recipes: reorder" on public.recipe_book_recipes
  for update to authenticated
  using (exists (select 1 from public.recipe_books b
                 where b.id = book_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.recipe_books b
                      where b.id = book_id and b.owner_id = (select auth.uid())));
create policy "recipe_book_recipes: remove" on public.recipe_book_recipes
  for delete to authenticated
  using (exists (select 1 from public.recipe_books b
                 where b.id = book_id and b.owner_id = (select auth.uid())));

-- notes: your own
create policy "notes: own" on public.notes
  for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- =====================================================================
-- clone_recipe(recipe_id): copy a recipe you can see into your account.
-- Copies the recipe and its ingredients, and links the same images
-- (no image files are copied). Returns the new recipe's id.
-- =====================================================================
create function public.clone_recipe(source_recipe_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     uuid := auth.uid();
  new_id uuid;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if not public.can_view_recipe(source_recipe_id) then
    raise exception 'Recipe not found';
  end if;

  insert into public.recipes (owner_id, cloned_from_id, title, description, visibility,
    source_url, prep_minutes, cook_minutes, total_minutes, servings, materials,
    instructions, notes, nutrition)
  select me, r.id, r.title, r.description, 'private',
    r.source_url, r.prep_minutes, r.cook_minutes, r.total_minutes, r.servings, r.materials,
    r.instructions, r.notes, r.nutrition
  from public.recipes r
  where r.id = source_recipe_id
  returning id into new_id;

  insert into public.recipe_ingredients (recipe_id, position, quantity, unit, name, note)
  select new_id, i.position, i.quantity, i.unit, i.name, i.note
  from public.recipe_ingredients i
  where i.recipe_id = source_recipe_id;

  insert into public.recipe_images (recipe_id, image_id, role, position)
  select new_id, ri.image_id, ri.role, ri.position
  from public.recipe_images ri
  where ri.recipe_id = source_recipe_id;

  return new_id;
end;
$$;
revoke execute on function public.clone_recipe(uuid) from public, anon;
grant execute on function public.clone_recipe(uuid) to authenticated;

-- =====================================================================
-- Table privileges for the API roles (RLS above still decides which rows)
-- =====================================================================
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

-- =====================================================================
-- Seed: default tags
-- (Built-in icons/graphics get added once their files are in Storage.)
-- =====================================================================
insert into public.tags (owner_id, name) values
  (null, 'Breakfast'),
  (null, 'Lunch'),
  (null, 'Dinner'),
  (null, 'Meal Prep'),
  (null, 'Snack'),
  (null, 'Dessert');
