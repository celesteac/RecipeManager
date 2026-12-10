-- Tests for feature 3, part 1: search_recipes, smart and collection
-- books (my_book_recipes), the filter check, and book sharing.
-- Run against the local stack:  npx supabase test db
-- Everything runs in one transaction that is rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- Ana and Ben are friends, Cy is a stranger.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@test.local', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'cy@test.local',  '{"display_name":"Cy"}');
insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'accepted');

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

-- Recipe titles matching a filter, sorted, for easy comparison.
create function pg_temp.found(f jsonb) returns text[] language sql as $$
  select coalesce(array_agg(r.title order by r.title), '{}')
  from public.search_recipes(f) s join public.recipes r on r.id = s.recipe_id;
$$;
grant execute on function pg_temp.found(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Ana's library
--   Tomato Soup      lunch, dinner   30 min (10 prep, 20 cook)  tomatoes, onion   favorite, made
--   Chicken Tacos    dinner, spicy   25 min                     chicken thighs, tortillas, peanuts   made
--   Peanut Cookies   dessert         45 min                     peanut butter, flour   favorite
--   Mystery Stew     (no tags)       (no time)                  beef, 50%_salt
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into public.tags (owner_id, name) values ('00000000-0000-0000-0000-0000000000a1', 'spicy');

insert into ids select 'soup', public.save_recipe(
  '{"title": "Tomato Soup", "prep_minutes": 10, "cook_minutes": 20, "total_minutes": 30, "visibility": "private"}',
  '[{"name": "tomatoes"}, {"name": "onion"}]',
  array(select id from public.tags where name in ('Lunch', 'Dinner')));
insert into ids select 'tacos', public.save_recipe(
  '{"title": "Chicken Tacos", "total_minutes": 25, "visibility": "friends", "source_url": "https://example.com/tacos"}',
  '[{"name": "chicken thighs"}, {"name": "tortillas"}, {"name": "peanuts"}]',
  array(select id from public.tags where name in ('Dinner', 'spicy')));
insert into ids select 'cookies', public.save_recipe(
  '{"title": "Peanut Cookies", "total_minutes": 45, "visibility": "public"}',
  '[{"name": "peanut butter"}, {"name": "flour"}]',
  array(select id from public.tags where name = 'Dessert'));
insert into ids select 'stew', public.save_recipe(
  '{"title": "Mystery Stew", "visibility": "private"}',
  '[{"name": "beef"}, {"name": "50%_salt"}]',
  '{}');

update public.recipe_metadata set is_favorite = true, made_it = true
  where recipe_id = (select id from ids where name = 'soup');
update public.recipe_metadata set made_it = true, from_kitchen_of = 'Grandma Rosa'
  where recipe_id = (select id from ids where name = 'tacos');
update public.recipe_metadata set is_favorite = true
  where recipe_id = (select id from ids where name = 'cookies');

-- Ben has his own soup, which Ana must never get back.
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
insert into ids select 'ben soup', public.save_recipe(
  '{"title": "Ben''s Tomato Soup", "total_minutes": 20, "visibility": "public"}', '[{"name": "tomatoes"}]',
  array(select id from public.tags where name = 'Dinner'));
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------
-- search_recipes
-- ---------------------------------------------------------------------
select is(pg_temp.found('{}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'empty filter: all of my recipes, none of Ben''s public ones');

-- Search box: name, ingredient or tag contains the text, any case
select is(pg_temp.found('{"q": "SOUP"}'), array['Tomato Soup'], 'q matches the name, any case');
select is(pg_temp.found('{"q": "chick"}'), array['Chicken Tacos'], 'q matches part of an ingredient');
select is(pg_temp.found('{"q": "spic"}'), array['Chicken Tacos'], 'q matches part of my own tag');
select is(pg_temp.found('{"q": "peanut"}'), array['Chicken Tacos', 'Peanut Cookies'], 'q matches name or ingredient');
select is(pg_temp.found('{"q": "  "}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'a blank q is ignored');
select is(pg_temp.found('{"q": "%%"}'), '{}'::text[], '% is matched literally, not as a wildcard');
select is(pg_temp.found('{"q": "0%_s"}'), array['Mystery Stew'], '% and _ in the text still match themselves');
select is((select array_agg(r.title order by s.title_match desc, s.saved_at desc)
           from public.search_recipes('{"q": "peanut"}') s join public.recipes r on r.id = s.recipe_id)::text[],
  array['Peanut Cookies', 'Chicken Tacos'], 'name matches come before ingredient matches');

-- Tags
select is(pg_temp.found('{"tags": ["dinner"]}'), array['Chicken Tacos', 'Tomato Soup'], 'one tag, any case');
select is(pg_temp.found('{"tags": ["Dinner", "Lunch"]}'), array['Tomato Soup'], 'all tags (default)');
select is(pg_temp.found('{"tags": ["Lunch", "Dessert"], "tag_match": "any"}'),
  array['Peanut Cookies', 'Tomato Soup'], 'any tag');
select is(pg_temp.found('{"tags": ["Dinner"], "exclude_tags": ["spicy"]}'), array['Tomato Soup'], 'exclude a tag');
select is(pg_temp.found('{"tags": ["holiday"]}'), '{}'::text[], 'an unknown tag matches nothing');

-- Ingredients
select is(pg_temp.found('{"ingredients": ["peanut"]}'), array['Chicken Tacos', 'Peanut Cookies'],
  'ingredient contains');
select is(pg_temp.found('{"ingredients": ["peanut", "flour"]}'), array['Peanut Cookies'], 'all ingredients');
select is(pg_temp.found('{"exclude_ingredients": ["peanut"]}'), array['Mystery Stew', 'Tomato Soup'],
  'exclude an ingredient (allergies)');

-- My marks
select is(pg_temp.found('{"favorite": true}'), array['Peanut Cookies', 'Tomato Soup'], 'favorites');
select is(pg_temp.found('{"favorite": false}'), array['Chicken Tacos', 'Mystery Stew'], 'not favorites');
select is(pg_temp.found('{"made_it": true}'), array['Chicken Tacos', 'Tomato Soup'], 'made it');
select is(pg_temp.found('{"made_it": false}'), array['Mystery Stew', 'Peanut Cookies'], 'not made yet');
select is(pg_temp.found('{"made_it": null}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'a null rule means any');
select is(pg_temp.found('{"from_kitchen_of": "grandma"}'), array['Chicken Tacos'], 'from the kitchen of contains');
select is(pg_temp.found('{"added_within_days": 1}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'added in the last day');

-- Times
select is(pg_temp.found('{"total_minutes": {"max": 30}}'), array['Chicken Tacos', 'Tomato Soup'],
  'total time at most 30; a recipe with no time is left out');
select is(pg_temp.found('{"total_minutes": {"min": 26, "max": 45}}'), array['Peanut Cookies', 'Tomato Soup'],
  'total time range');
select is(pg_temp.found('{"prep_minutes": {"max": 10}, "cook_minutes": {"min": 20}}'), array['Tomato Soup'],
  'prep and cook time');

-- The recipe itself
select is(pg_temp.found('{"visibility": ["friends", "public"]}'), array['Chicken Tacos', 'Peanut Cookies'], 'visibility');
select is(pg_temp.found('{"has_source": true}'), array['Chicken Tacos'], 'has an original link');
select is(pg_temp.found('{"has_cover": true}'), '{}'::text[], 'has a cover photo');
select is(pg_temp.found('{"is_copy": false}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'not copies');

-- Several rules together
select is(pg_temp.found('{"tags": ["dinner"], "total_minutes": {"max": 30}, "made_it": true, "favorite": false}'),
  array['Chicken Tacos'], 'every rule must match');

-- Bad filters
select throws_ok($$select * from public.search_recipes('{"colour": "red"}')$$, '22023', null, 'unknown rule is rejected');
select throws_ok($$select * from public.search_recipes('{"favorite": "yes"}')$$, '22023', null, 'wrong type is rejected');
select throws_ok($$select * from public.search_recipes('{"total_minutes": {"max": -1}}')$$, '22023', null,
  'negative time is rejected');
select throws_ok($$select * from public.search_recipes('{"visibility": ["secret"]}')$$, '22023', null,
  'unknown visibility is rejected');

-- ---------------------------------------------------------------------
-- Books
-- ---------------------------------------------------------------------
insert into public.recipe_books (owner_id, name, kind, filter) values
  ('00000000-0000-0000-0000-0000000000a1', 'Quick dinners', 'smart', '{"tags": ["dinner"], "total_minutes": {"max": 30}}');
insert into ids select 'quick', id from public.recipe_books where name = 'Quick dinners';
insert into public.recipe_books (owner_id, name, kind) values
  ('00000000-0000-0000-0000-0000000000a1', 'Party', 'collection');
insert into ids select 'party', id from public.recipe_books where name = 'Party';
insert into public.recipe_book_recipes (book_id, recipe_id, position) values
  ((select id from ids where name = 'party'), (select id from ids where name = 'cookies'), 0),
  ((select id from ids where name = 'party'), (select id from ids where name = 'tacos'), 1);

select is((select visibility from public.recipe_books where id = (select id from ids where name = 'party')),
  'private', 'new books follow the default book sharing, which starts at private');

select throws_ok($$insert into public.recipe_books (owner_id, name, kind, filter)
                   values ('00000000-0000-0000-0000-0000000000a1', 'Bad', 'smart', '{"tag": "dinner"}')$$,
  '23514', null, 'a smart book can''t be saved with a bad filter');

select results_eq(
  $$select r.title from public.my_book_recipes() b join public.recipes r on r.id = b.recipe_id
    where b.book_key = (select id::text from ids where name = 'party') order by b.pos$$,
  array['Peanut Cookies', 'Chicken Tacos'], 'collection book: its recipes in saved order');
select results_eq(
  $$select r.title from public.my_book_recipes() b join public.recipes r on r.id = b.recipe_id
    where b.book_key = (select id::text from ids where name = 'quick') order by r.title$$,
  array['Chicken Tacos', 'Tomato Soup'], 'smart book: recipes matching its filter');
select results_eq(
  $$select r.title from public.my_book_recipes('{"fav": {"favorite": true}}') b
    join public.recipes r on r.id = b.recipe_id where b.book_key = 'fav' order by r.title$$,
  array['Peanut Cookies', 'Tomato Soup'], 'extra filters come back under their key');

-- Ben never gets Ana's books
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.my_book_recipes()), 0, 'my_book_recipes only covers my own books');

-- ---------------------------------------------------------------------
-- Book sharing on profiles
-- ---------------------------------------------------------------------
select is((select count(*)::int from public.profile_books('00000000-0000-0000-0000-0000000000a1')), 0,
  'a friend doesn''t see a private book');

select pg_temp.logout();
update public.recipe_books set visibility = 'friends' where id = (select id from ids where name = 'party');

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select is((select recipe_count from public.profile_books('00000000-0000-0000-0000-0000000000a1')), 2,
  'a friend sees a friends book, with the recipes they can open');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.profile_books('00000000-0000-0000-0000-0000000000a1')), 0,
  'a stranger doesn''t see a friends book');

select pg_temp.logout();
update public.recipe_books set visibility = 'public' where id = (select id from ids where name = 'party');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is((select recipe_count from public.profile_books('00000000-0000-0000-0000-0000000000a1')), 1,
  'a stranger sees a public book, counting only the public recipe');

-- Default book sharing comes from Settings
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
update public.profiles set default_book_visibility = 'friends' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.recipe_books (owner_id, name, kind) values ('00000000-0000-0000-0000-0000000000a1', 'Picnic', 'collection');
select is((select visibility from public.recipe_books where name = 'Picnic'), 'friends',
  'new books use the default book sharing from Settings');

select * from finish();
rollback;
