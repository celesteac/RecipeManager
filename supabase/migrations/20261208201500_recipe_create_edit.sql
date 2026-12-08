-- =====================================================================
-- Feature 1: add, edit and delete recipes
--   1. recipes_after_insert trigger: every new recipe gets its owner's
--      recipe_metadata row, so it shows up on the home page.
--   2. save_recipe(): create or update a recipe, its ingredients, the
--      owner's tags, its cover image and which of the owner's collection
--      books it is in, in ONE transaction.
--   3. recipe-images Storage bucket with row level security.
--   5. New recipes default to visibility 'friends'.
--   4. recipe_ingredients.section: optional subheading such as "Sauce",
--      so one recipe can list ingredients in groups.
-- Delete needs no new SQL: deleting a recipes row cascades to
-- recipe_ingredients, recipe_images, recipe_metadata, recipe_tags,
-- recipe_shares and recipe_book_recipes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New recipe -> owner's recipe_metadata row
-- security definer so it works the same whether the insert comes from
-- the API, save_recipe() or clone_recipe().
-- ---------------------------------------------------------------------
create function public.recipes_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recipe_metadata (user_id, recipe_id, from_kitchen_of)
  select new.owner_id, new.id, p.display_name
  from public.profiles p
  where p.id = new.owner_id
  on conflict (user_id, recipe_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.recipes_after_insert() from public, anon, authenticated;

create trigger recipes_after_insert
  after insert on public.recipes
  for each row execute function public.recipes_after_insert();

-- Backfill: recipes created before this trigger existed.
insert into public.recipe_metadata (user_id, recipe_id, from_kitchen_of)
select r.owner_id, r.id, p.display_name
from public.recipes r
join public.profiles p on p.id = r.owner_id
on conflict (user_id, recipe_id) do nothing;

-- ---------------------------------------------------------------------
-- 5. Sharing defaults to friends for new recipes (copies made with
-- clone_recipe still start private).
-- ---------------------------------------------------------------------
alter table public.recipes alter column visibility set default 'friends';

-- ---------------------------------------------------------------------
-- 4. Ingredient groups ("For the sauce"). Rows keep one position order
-- across the whole recipe; consecutive rows with the same section are a
-- group, and null means the ungrouped list at the top.
-- ---------------------------------------------------------------------
alter table public.recipe_ingredients
  add column section text check (section is null or length(trim(section)) > 0);

-- clone_recipe must copy the new column too.
create or replace function public.clone_recipe(source_recipe_id uuid)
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

  insert into public.recipe_ingredients (recipe_id, position, section, quantity, unit, name, note)
  select new_id, i.position, i.section, i.quantity, i.unit, i.name, i.note
  from public.recipe_ingredients i
  where i.recipe_id = source_recipe_id;

  insert into public.recipe_images (recipe_id, image_id, role, position)
  select new_id, ri.image_id, ri.role, ri.position
  from public.recipe_images ri
  where ri.recipe_id = source_recipe_id;

  return new_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. save_recipe(recipe, ingredients, tag_ids, book_ids) -> recipe id
--
-- recipe:      {"id": null | uuid, "title": ..., "description": ...,
--               "visibility": ..., "source_url": ..., "prep_minutes": ...,
--               "cook_minutes": ..., "total_minutes": ..., "servings": ...,
--               "materials": ..., "instructions": ..., "notes": ...,
--               "nutrition": {...} | null,
--               "from_kitchen_of": text  (key optional; my metadata row),
--               "cover_image_id": uuid | null   (key optional; omit to
--                                                leave the cover alone)}
-- ingredients: [{"section": null | "Sauce", "quantity": 1.5, "unit": "cup",
--                "name": "flour", "note": "sifted"}, ...]  in display order
-- tag_ids:     the signed-in user's tags for this recipe (replaces them)
-- book_ids:    the signed-in user's collection books this recipe should be
--              in (replaces its membership in their books); null = leave
--              book membership alone. Smart books are rejected by the
--              existing check_book_is_collection trigger.
--
-- security invoker: every statement runs as the caller, so the RLS
-- policies on recipes, recipe_ingredients, recipe_tags and
-- recipe_images still decide what is allowed. A function body is a
-- single transaction, so if any statement fails (a blank ingredient
-- name, someone else's recipe id, a tag you can't use) nothing is saved.
-- ---------------------------------------------------------------------
create function public.save_recipe(
  recipe      jsonb,
  ingredients jsonb  default '[]',
  tag_ids     uuid[] default '{}',
  book_ids    uuid[] default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me  uuid := auth.uid();
  rid uuid := nullif(recipe ->> 'id', '')::uuid;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  if rid is null then
    insert into public.recipes (owner_id, title, description, visibility, source_url,
      prep_minutes, cook_minutes, total_minutes, servings, materials, instructions, notes,
      nutrition)
    values (
      me,
      trim(recipe ->> 'title'),
      nullif(trim(recipe ->> 'description'), ''),
      coalesce(nullif(recipe ->> 'visibility', ''), 'friends'),
      nullif(trim(recipe ->> 'source_url'), ''),
      nullif(recipe ->> 'prep_minutes', '')::int,
      nullif(recipe ->> 'cook_minutes', '')::int,
      nullif(recipe ->> 'total_minutes', '')::int,
      nullif(trim(recipe ->> 'servings'), ''),
      nullif(trim(recipe ->> 'materials'), ''),
      nullif(trim(recipe ->> 'instructions'), ''),
      nullif(trim(recipe ->> 'notes'), ''),
      nullif(recipe -> 'nutrition', 'null'::jsonb)
    )
    returning id into rid;
    -- recipes_after_insert has now created my recipe_metadata row.
  else
    update public.recipes set
      title         = trim(recipe ->> 'title'),
      description   = nullif(trim(recipe ->> 'description'), ''),
      visibility    = coalesce(nullif(recipe ->> 'visibility', ''), 'friends'),
      source_url    = nullif(trim(recipe ->> 'source_url'), ''),
      prep_minutes  = nullif(recipe ->> 'prep_minutes', '')::int,
      cook_minutes  = nullif(recipe ->> 'cook_minutes', '')::int,
      total_minutes = nullif(recipe ->> 'total_minutes', '')::int,
      servings      = nullif(trim(recipe ->> 'servings'), ''),
      materials     = nullif(trim(recipe ->> 'materials'), ''),
      instructions  = nullif(trim(recipe ->> 'instructions'), ''),
      notes         = nullif(trim(recipe ->> 'notes'), ''),
      nutrition     = nullif(recipe -> 'nutrition', 'null'::jsonb)
    where id = rid;
    -- RLS hides other people's recipes from UPDATE, so 0 rows = not yours.
    if not found then
      raise exception 'Recipe not found, or it isn''t yours to edit';
    end if;
  end if;

  -- Ingredients: replace the whole list, keeping the order given.
  delete from public.recipe_ingredients where recipe_id = rid;
  insert into public.recipe_ingredients (recipe_id, position, section, quantity, unit, name, note)
  select rid, (t.ord - 1)::int,
         nullif(trim(t.item ->> 'section'), ''),
         nullif(t.item ->> 'quantity', '')::numeric,
         nullif(trim(t.item ->> 'unit'), ''),
         trim(t.item ->> 'name'),
         nullif(trim(t.item ->> 'note'), '')
  from jsonb_array_elements(coalesce(ingredients, '[]'::jsonb)) with ordinality as t(item, ord);

  -- Tags hang off my recipe_metadata row (composite FK), so make sure it exists.
  insert into public.recipe_metadata (user_id, recipe_id)
  values (me, rid)
  on conflict (user_id, recipe_id) do nothing;

  if recipe ? 'from_kitchen_of' then
    update public.recipe_metadata
    set from_kitchen_of = nullif(trim(recipe ->> 'from_kitchen_of'), '')
    where user_id = me and recipe_id = rid;
  end if;

  delete from public.recipe_tags where user_id = me and recipe_id = rid;
  insert into public.recipe_tags (user_id, recipe_id, tag_id)
  select distinct me, rid, t.tag_id
  from unnest(coalesce(tag_ids, '{}'::uuid[])) as t(tag_id);

  -- Cover image: only touched when the key is present.
  if recipe ? 'cover_image_id' then
    delete from public.recipe_images where recipe_id = rid and role = 'cover';
    if nullif(recipe ->> 'cover_image_id', '') is not null then
      insert into public.recipe_images (recipe_id, image_id, role, position)
      values (rid, (recipe ->> 'cover_image_id')::uuid, 'cover', 0)
      on conflict (recipe_id, image_id) do update set role = 'cover', position = 0;
    end if;
  end if;

  -- Collections: RLS on recipe_book_recipes only shows and changes rows in
  -- my own books, so this never touches anyone else's books.
  if book_ids is not null then
    delete from public.recipe_book_recipes
    where recipe_id = rid and book_id <> all (book_ids);

    insert into public.recipe_book_recipes (book_id, recipe_id, position)
    select b.book_id, rid,
           coalesce((select max(x.position) + 1 from public.recipe_book_recipes x
                     where x.book_id = b.book_id), 0)
    from unnest(book_ids) as b(book_id)
    on conflict (book_id, recipe_id) do nothing;
  end if;

  return rid;
end;
$$;
revoke execute on function public.save_recipe(jsonb, jsonb, uuid[], uuid[]) from public, anon;
grant execute on function public.save_recipe(jsonb, jsonb, uuid[], uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 3. recipe-images Storage bucket
-- Private bucket; the app reads files through signed URLs.
-- Files go under a folder named after the uploader: <user id>/<file>.
-- images.storage_path holds the object name inside this bucket.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "recipe-images: upload to own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'recipe-images'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "recipe-images: update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'recipe-images'
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'recipe-images'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "recipe-images: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recipe-images'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Read: your own files, or any file whose images row you may see
-- (built in, an avatar, or attached to a recipe you can see).
create policy "recipe-images: read visible" on storage.objects
  for select to authenticated
  using (bucket_id = 'recipe-images'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or exists (select 1 from public.images i
                         where i.storage_path = name
                           and public.can_view_image(i.id))));
