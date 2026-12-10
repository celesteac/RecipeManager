-- =====================================================================
-- "From the kitchen of" stays blank unless someone fills it in.
-- New recipes used to get the owner's own name automatically, so a blank
-- field still showed "From the kitchen of <you>" on the recipe page.
--   1. recipes_after_insert no longer fills from_kitchen_of.
--      (clone_recipe still credits the person a copy came from.)
--   2. Clear the automatic self-credit on existing recipes that are not
--      copies, where it is exactly the owner's display name.
-- =====================================================================

-- 1.
create or replace function public.recipes_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.recipe_metadata (user_id, recipe_id)
  values (new.owner_id, new.id)
  on conflict (user_id, recipe_id) do nothing;
  return new;
end;
$$;

-- 2.
update public.recipe_metadata m
set from_kitchen_of = null
from public.recipes r
join public.profiles p on p.id = r.owner_id
where r.id = m.recipe_id
  and m.user_id = r.owner_id
  and r.cloned_from_id is null
  and m.from_kitchen_of = p.display_name;
