-- =====================================================================
-- Fix: save_recipe() failed for NEW recipes with "new row violates
-- row-level security policy for table recipes".
--
-- INSERT ... RETURNING has to pass the SELECT policy on the returned row.
-- The recipes SELECT policy calls can_view_recipe(id), a stable function
-- that reads recipes with the statement's snapshot, which doesn't include
-- the row being inserted. So RETURNING failed even for the owner.
-- save_recipe now picks the id with gen_random_uuid() and inserts it
-- without RETURNING. Found by supabase/tests/database/recipes_test.sql.
-- (The app does the same for images rows, whose SELECT policy has the
-- same shape through can_view_image().)
-- =====================================================================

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
    );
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

  return rid;
end;
$$;
