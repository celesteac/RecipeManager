-- =====================================================================
-- Default sharing and copy credit (celeste's preview notes)
--   1. profiles.default_visibility: each person picks who sees their new
--      recipes (Settings). The app default for new people is 'friends'.
--   2. New recipes, from save_recipe or a plain insert, use it when no
--      visibility is given.
--   3. clone_recipe: a copy follows the copier's default sharing (not
--      always private), and "from the kitchen of" credits the person
--      you copied FROM, not whoever they got it from.
-- =====================================================================

-- 1.
alter table public.profiles
  add column default_visibility text not null default 'friends'
  check (default_visibility in ('private', 'friends', 'public'));

-- 2. Fill in visibility from the owner's default when it's left out.
--    (save_recipe passes null through when the app sends no visibility.)
create or replace function public.recipes_default_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility is null then
    new.visibility := coalesce(
      (select p.default_visibility from public.profiles p where p.id = new.owner_id),
      'friends');
  end if;
  return new;
end;
$$;
revoke execute on function public.recipes_default_visibility() from public, anon, authenticated;

-- A column default can't read another table, so the trigger does it.
-- BEFORE triggers run before NOT NULL is checked, so a left-out
-- visibility arrives here as null and leaves filled in.
alter table public.recipes alter column visibility drop default;
create trigger recipes_default_visibility before insert on public.recipes
  for each row execute function public.recipes_default_visibility();

create or replace function public.save_recipe(recipe jsonb, ingredients jsonb default '[]', tag_ids uuid[] default '{}')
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
    -- Pick the id here instead of using INSERT ... RETURNING: RETURNING
    -- must pass the recipes SELECT policy, and can_view_recipe() can't see
    -- a row inserted by the same statement yet.
    rid := gen_random_uuid();
    insert into public.recipes (id, owner_id, title, description, visibility, source_url,
      prep_minutes, cook_minutes, total_minutes, servings, materials, instructions, notes,
      nutrition)
    values (
      rid,
      me,
      trim(recipe ->> 'title'),
      nullif(trim(recipe ->> 'description'), ''),
      nullif(recipe ->> 'visibility', ''),  -- null: my default sharing
      nullif(trim(recipe ->> 'source_url'), ''),
      nullif(recipe ->> 'prep_minutes', '')::int,
      nullif(recipe ->> 'cook_minutes', '')::int,
      nullif(recipe ->> 'total_minutes', '')::int,
      nullif(trim(recipe ->> 'servings'), ''),
      nullif(trim(recipe ->> 'materials'), ''),
      nullif(trim(recipe ->> 'instructions'), ''),
      nullif(trim(recipe ->> 'notes'), ''),
      nullif(recipe -> 'nutrition', 'null'::jsonb)
    );
    -- recipes_after_insert has now created my recipe_metadata row.
  else
    update public.recipes set
      title         = trim(recipe ->> 'title'),
      description   = nullif(trim(recipe ->> 'description'), ''),
      visibility    = coalesce(nullif(recipe ->> 'visibility', ''), visibility),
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

  return rid;
end;
$$;

-- 3.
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

  -- visibility left out: recipes_default_visibility uses my default.
  insert into public.recipes (id, owner_id, cloned_from_id, title, description,
    source_url, prep_minutes, cook_minutes, total_minutes, servings, materials,
    instructions, notes, nutrition)
  select new_id, me, r.id, r.title, r.description,
    r.source_url, r.prep_minutes, r.cook_minutes, r.total_minutes, r.servings, r.materials,
    r.instructions, r.notes, r.nutrition
  from public.recipes r
  where r.id = source_recipe_id;
  -- recipes_after_insert has made my recipe_metadata row.

  -- Credit the person I copied it from.
  update public.recipe_metadata m
  set from_kitchen_of = (select p.display_name from public.recipes r
                         join public.profiles p on p.id = r.owner_id
                         where r.id = source_recipe_id)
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
