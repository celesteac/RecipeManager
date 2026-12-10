-- =====================================================================
-- Usernames and @mentions
--   1. make_username(): turn any text into a free, valid username.
--   2. Give every existing profile a username and a display name, then
--      make username required.
--   3. Sign-up reads the username the person picked (falls back to a
--      generated one), and the display name defaults to the username.
--   4. username_available(): lets the sign-up form check as you type.
--   5. Mentions. Text fields store a mention as @[<profile id>], so a
--      person can rename themselves without breaking old links. The app
--      shows each one as a chip with the person's current name.
--      clone_recipe credits the person a copy came from with a mention.
--   6. Existing copies whose "from the kitchen of" is exactly the
--      original owner's display name become mentions of that owner.
-- =====================================================================

-- 1.
create or replace function public.make_username(base text, skip uuid default null)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  stem      text;
  candidate text;
  n         int := 1;
begin
  stem := regexp_replace(lower(coalesce(base, '')), '[^a-z0-9_]+', '_', 'g');
  stem := left(trim(both '_' from stem), 24);
  if stem = '' then
    stem := 'cook';
  elsif length(stem) < 3 then
    stem := stem || '_cook';
  end if;
  candidate := stem;
  while exists (select 1 from public.profiles p
                where p.username = candidate and p.id is distinct from skip) loop
    n := n + 1;
    -- test_1 -> test_1_2 rather than the confusing test_12
    candidate := stem || case when stem ~ '[0-9]$' then '_' else '' end || n;
  end loop;
  return candidate;
end;
$$;

-- 2.
do $$
declare
  p record;
begin
  for p in
    select pr.id, pr.display_name, u.email
    from public.profiles pr
    left join auth.users u on u.id = pr.id
    where pr.username is null
    order by pr.created_at
  loop
    update public.profiles
    set username = public.make_username(coalesce(nullif(trim(p.display_name), ''),
                                                 split_part(p.email, '@', 1)), p.id)
    where id = p.id;
  end loop;
end;
$$;

update public.profiles
set display_name = username
where display_name is null or trim(display_name) = '';

alter table public.profiles alter column username set not null;

-- 3.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  picked text := lower(trim(new.raw_user_meta_data ->> 'username'));
  shown  text := nullif(trim(new.raw_user_meta_data ->> 'display_name'), '');
  uname  text;
begin
  if picked ~ '^[a-z0-9_]{3,30}$'
     and not exists (select 1 from public.profiles where username = picked) then
    uname := picked;
  else
    uname := public.make_username(coalesce(picked, shown, split_part(new.email, '@', 1)));
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, uname, coalesce(shown, uname));
  return new;
end;
$$;

-- 4.
create or replace function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select lower(trim(name)) ~ '^[a-z0-9_]{3,30}$'
     and not exists (select 1 from public.profiles p
                     where p.username = lower(trim(name))
                       and p.id is distinct from auth.uid());
$$;

grant execute on function public.username_available(text) to anon, authenticated;
revoke execute on function public.make_username(text, uuid) from public, anon, authenticated;

-- 5.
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

  -- Credit the person I copied it from, as a mention.
  update public.recipe_metadata m
  set from_kitchen_of = (select '@[' || r.owner_id::text || ']' from public.recipes r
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

-- 6.
update public.recipe_metadata m
set from_kitchen_of = '@[' || o.owner_id::text || ']'
from public.recipes c
join public.recipes o on o.id = c.cloned_from_id
join public.profiles p on p.id = o.owner_id
where c.id = m.recipe_id
  and m.user_id = c.owner_id
  and m.from_kitchen_of = p.display_name;
