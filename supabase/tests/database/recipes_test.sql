-- Tests for feature 1: add, edit and delete recipes.
-- Run against the local stack:  npx supabase test db
-- Everything runs in one transaction that is rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- ---------------------------------------------------------------------
-- Test users: Ana and Ben are friends, Cy is a stranger.
-- handle_new_user() makes their profiles.
-- ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@test.local', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'cy@test.local',  '{"display_name":"Cy"}');
insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'accepted');

-- Act as a user: the same role and JWT claims PostgREST would set.
create function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- ---------------------------------------------------------------------
-- Create
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');

insert into ids
select 'soup', public.save_recipe(
  '{"title": "  Tomato Soup ", "prep_minutes": "10", "cook_minutes": 25, "servings": "4"}',
  '[{"quantity": 2, "unit": "lb", "name": "tomatoes"},
    {"quantity": 1, "name": "onion", "note": "diced"},
    {"section": "Garnish", "quantity": 0.5, "unit": "cup", "name": "cream"},
    {"section": "Garnish", "name": "basil"}]',
  array(select id from public.tags where name in ('Lunch', 'Dinner')));

select isnt((select id from ids where name = 'soup'), null, 'save_recipe returns the new recipe id');
select is((select title from public.recipes where id = (select id from ids where name = 'soup')),
  'Tomato Soup', 'title is trimmed');
select is((select visibility from public.recipes where id = (select id from ids where name = 'soup')),
  'friends', 'new recipes default to friends');
select is((select owner_id from public.recipes where id = (select id from ids where name = 'soup')),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'owner is the signed-in user');
select is((select from_kitchen_of from public.recipe_metadata
           where recipe_id = (select id from ids where name = 'soup')
             and user_id = '00000000-0000-0000-0000-0000000000a1'),
  null, 'trigger made the owner''s recipe_metadata row, with "from the kitchen of" left blank');
select results_eq(
  $$select position, section, quantity, unit, name, note from public.recipe_ingredients
    where recipe_id = (select id from ids where name = 'soup') order by position$$,
  $$values (0, null::text, 2::numeric, 'lb'::text, 'tomatoes'::text, null::text),
           (1, null, 1, null, 'onion', 'diced'),
           (2, 'Garnish', 0.5, 'cup', 'cream', null),
           (3, 'Garnish', null, null, 'basil', null)$$,
  'ingredients are saved in order with their subheadings');
select is((select count(*)::int from public.recipe_tags where recipe_id = (select id from ids where name = 'soup')),
  2, 'tags are saved');

-- A plain insert (not through save_recipe) also gets a metadata row.
insert into public.recipes (owner_id, title) values ('00000000-0000-0000-0000-0000000000a1', 'Plain insert');
select is((select count(*)::int from public.recipe_metadata m join public.recipes r on r.id = m.recipe_id
           where r.title = 'Plain insert' and m.user_id = r.owner_id),
  1, 'recipes_after_insert works for any insert');

-- ---------------------------------------------------------------------
-- Edit
-- ---------------------------------------------------------------------
select lives_ok(
  format($$select public.save_recipe(
    '{"id": "%s", "title": "Tomato Basil Soup", "visibility": "public", "from_kitchen_of": "Grandma"}',
    '[{"name": "tomatoes"}, {"name": "basil"}]',
    array(select id from public.tags where name = 'Dinner'))$$, (select id from ids where name = 'soup')),
  'owner can edit');
select is((select title from public.recipes where id = (select id from ids where name = 'soup')),
  'Tomato Basil Soup', 'title updated');
select is((select visibility from public.recipes where id = (select id from ids where name = 'soup')),
  'public', 'visibility updated');
select is((select count(*)::int from public.recipe_ingredients where recipe_id = (select id from ids where name = 'soup')),
  2, 'ingredient list replaced, not appended');
select is((select count(*)::int from public.recipe_tags where recipe_id = (select id from ids where name = 'soup')),
  1, 'tags replaced');
select is((select from_kitchen_of from public.recipe_metadata
           where recipe_id = (select id from ids where name = 'soup')
             and user_id = '00000000-0000-0000-0000-0000000000a1'),
  'Grandma', 'from_kitchen_of updated');
select is((select prep_minutes from public.recipes where id = (select id from ids where name = 'soup')),
  null, 'fields left out are cleared (the form always sends the whole recipe)');

-- ---------------------------------------------------------------------
-- One transaction: a bad ingredient rolls back the whole save
-- ---------------------------------------------------------------------
select throws_ok(
  format($$select public.save_recipe('{"id": "%s", "title": "SHOULD NOT SAVE"}',
    '[{"name": "ok"}, {"quantity": 1}]')$$, (select id from ids where name = 'soup')),
  '23502', null, 'an ingredient with no name fails the save');
select is((select title from public.recipes where id = (select id from ids where name = 'soup')),
  'Tomato Basil Soup', '...and the title change was rolled back');
select is((select count(*)::int from public.recipe_ingredients where recipe_id = (select id from ids where name = 'soup')),
  2, '...and the old ingredients are still there');
select throws_ok($$select public.save_recipe('{"title": "   "}')$$, '23514', null, 'a blank title is rejected');
select throws_ok($$select public.save_recipe('{"title": "x", "visibility": "everyone"}')$$,
  '23514', null, 'an unknown visibility is rejected');

-- ---------------------------------------------------------------------
-- Other users (RLS)
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select throws_ok(
  format($$select public.save_recipe('{"id": "%s", "title": "hijacked"}')$$, (select id from ids where name = 'soup')),
  'P0001', 'Recipe not found, or it isn''t yours to edit', 'a stranger cannot edit someone else''s recipe');
select is_empty(
  format($$delete from public.recipes where id = '%s' returning id$$, (select id from ids where name = 'soup')),
  'a stranger cannot delete someone else''s recipe');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.save_recipe(format('{"id": "%s", "title": "Tomato Basil Soup", "visibility": "friends"}',
  (select id from ids where name = 'soup'))::jsonb, '[{"section": "Garnish", "name": "basil"}]');

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.recipes where id = (select id from ids where name = 'soup')),
  1, 'a friend can see a friends-only recipe');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.recipes where id = (select id from ids where name = 'soup')),
  0, 'a stranger cannot see a friends-only recipe');

-- ---------------------------------------------------------------------
-- Copying keeps subheadings; copies follow the copier's default sharing
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
insert into ids select 'copy', public.clone_recipe((select id from ids where name = 'soup'));
select is((select section from public.recipe_ingredients where recipe_id = (select id from ids where name = 'copy')),
  'Garnish', 'clone_recipe copies ingredient subheadings');
select is((select visibility from public.recipes where id = (select id from ids where name = 'copy')),
  'friends', 'copies follow the copier''s default sharing (friends)');

-- ---------------------------------------------------------------------
-- Cover image
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into public.images (uploaded_by, storage_path, category)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1/soup.jpg', 'cover');
select public.save_recipe(format('{"id": "%s", "title": "Tomato Basil Soup", "cover_image_id": "%s"}',
  (select id from ids where name = 'soup'),
  (select id from public.images where storage_path like '%soup.jpg'))::jsonb);
select is((select count(*)::int from public.recipe_images
           where recipe_id = (select id from ids where name = 'soup') and role = 'cover'),
  1, 'save_recipe sets the cover');
select public.save_recipe(format('{"id": "%s", "title": "Tomato Basil Soup"}', (select id from ids where name = 'soup'))::jsonb);
select is((select count(*)::int from public.recipe_images
           where recipe_id = (select id from ids where name = 'soup') and role = 'cover'),
  1, 'leaving out cover_image_id keeps the cover');

-- ---------------------------------------------------------------------
-- Delete cascades
-- ---------------------------------------------------------------------
insert into ids select 'soup_id_copy', (select id from ids where name = 'soup');
delete from public.recipes where id = (select id from ids where name = 'soup');
select pg_temp.logout();
select is((select count(*)::int from public.recipe_ingredients where recipe_id = (select id from ids where name = 'soup_id_copy')),
  0, 'deleting a recipe deletes its ingredients');
select is((select count(*)::int from public.recipe_metadata where recipe_id = (select id from ids where name = 'soup_id_copy')),
  0, '...its metadata rows');
select is((select count(*)::int from public.recipe_images where recipe_id = (select id from ids where name = 'soup_id_copy')),
  0, '...and its image links');

select * from finish();
rollback;
