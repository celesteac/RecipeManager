-- Tests for feature 3, part 1: search_recipes, smart and collection
-- books (my_book_recipes), the filter check, and book sharing.
-- Run against the local stack:  npx supabase test db
-- Everything runs in one transaction that is rolled back at the end.

begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

-- Ana and Ben are friends, Cy is a stranger.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@test.local', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@test.local', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'cy@test.local',  '{"display_name":"Cy"}');
insert into public.friendships (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'accepted');
update public.profiles set username = 'benny' where id = '00000000-0000-0000-0000-0000000000b2';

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
  '{"title": "Tomato Soup", "prep_minutes": 10, "cook_minutes": 20, "total_minutes": 30, "servings": "4-6", "visibility": "private"}',
  '[{"name": "tomatoes"}, {"name": "onion"}]',
  array(select id from public.tags where name in ('Lunch', 'Dinner')));
insert into ids select 'tacos', public.save_recipe(
  '{"title": "Chicken Tacos", "total_minutes": 25, "servings": "2", "visibility": "friends", "source_url": "https://example.com/tacos"}',
  '[{"name": "chicken thighs"}, {"name": "tortillas"}, {"name": "peanuts"}]',
  array(select id from public.tags where name in ('Dinner', 'spicy')));
insert into ids select 'cookies', public.save_recipe(
  '{"title": "Peanut Cookies", "total_minutes": 45, "servings": "24 cookies", "visibility": "public"}',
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
update public.recipe_metadata set is_favorite = true, from_kitchen_of = '@[00000000-0000-0000-0000-0000000000b2]'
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
-- One rule, as a filter.
create function pg_temp.rule(field text, op text, value jsonb) returns jsonb language sql as $$
  select jsonb_build_object('rules', jsonb_build_array(jsonb_build_object('field', field, 'op', op, 'value', value)));
$$;
grant execute on function pg_temp.rule(text, text, jsonb) to authenticated;

select is(pg_temp.found('{}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'empty filter: all of my recipes, none of Ben''s public ones');

-- Search box: name, ingredient or tag contains the text, any case
select is(pg_temp.found('{"q": "SOUP"}'), array['Tomato Soup'], 'q matches the name, any case');
select is(pg_temp.found('{"q": "chick"}'), array['Chicken Tacos'], 'q matches part of a name or ingredient');
select is(pg_temp.found('{"q": "spic"}'), array['Chicken Tacos'], 'q matches part of my own tag');
select is(pg_temp.found('{"q": "  "}'), array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'],
  'a blank q is ignored');
select is(pg_temp.found('{"q": "%%"}'), '{}'::text[], '% is matched literally, not as a wildcard');
select is(pg_temp.found('{"q": "0%_s"}'), array['Mystery Stew'], '% and _ in the text still match themselves');
select results_eq(
  $$select (select r.title from public.recipes r where r.id = s.recipe_id), s.match_kind, s.match_text
    from public.search_recipes('{"q": "peanut"}') s$$,
  $$values ('Peanut Cookies'::text, 'title'::text, 'Peanut Cookies'::text),
           ('Chicken Tacos', 'ingredient', 'peanuts')$$,
  'name matches come before ingredient matches, and say what matched');
select results_eq(
  $$select s.match_kind, s.match_text from public.search_recipes('{"q": "spicy"}') s$$,
  $$values ('tag'::text, 'spicy'::text)$$, 'a tag match says which tag');

-- Title and ingredient rules
select is(pg_temp.found(pg_temp.rule('title', 'contains', '"soup"')), array['Tomato Soup'], 'title contains');
select is(pg_temp.found(pg_temp.rule('title', 'not_contains', '"o"')), array['Mystery Stew'], 'title doesn''t contain');
select is(pg_temp.found(pg_temp.rule('ingredient', 'contains', '"peanut"')), array['Chicken Tacos', 'Peanut Cookies'],
  'ingredient contains');
select is(pg_temp.found(pg_temp.rule('ingredient', 'not_contains', '"peanut"')), array['Mystery Stew', 'Tomato Soup'],
  'leave out an ingredient (allergies)');

-- Tags
select is(pg_temp.found(pg_temp.rule('tags', 'all', '["dinner"]')), array['Chicken Tacos', 'Tomato Soup'], 'one tag, any case');
select is(pg_temp.found(pg_temp.rule('tags', 'all', '["Dinner", "Lunch"]')), array['Tomato Soup'], 'all of these tags');
select is(pg_temp.found(pg_temp.rule('tags', 'any', '["Lunch", "Dessert"]')), array['Peanut Cookies', 'Tomato Soup'],
  'any of these tags');
select is(pg_temp.found(pg_temp.rule('tags', 'none', '["spicy", "dessert"]')), array['Mystery Stew', 'Tomato Soup'],
  'none of these tags');
select is(pg_temp.found(pg_temp.rule('tags', 'all', '["holiday"]')), '{}'::text[], 'an unknown tag matches nothing');

-- My marks
select is(pg_temp.found(pg_temp.rule('favorite', 'is', 'true')), array['Peanut Cookies', 'Tomato Soup'], 'favorites');
select is(pg_temp.found(pg_temp.rule('favorite', 'is', 'false')), array['Chicken Tacos', 'Mystery Stew'], 'not favorites');
select is(pg_temp.found(pg_temp.rule('made_it', 'is', 'true')), array['Chicken Tacos', 'Tomato Soup'], 'made it');
select is(pg_temp.found(pg_temp.rule('made_it', 'is', 'false')), array['Mystery Stew', 'Peanut Cookies'], 'not made yet');
select is(pg_temp.found(pg_temp.rule('from_kitchen_of', 'contains', '"grandma"')), array['Chicken Tacos'],
  'from the kitchen of contains');
select is(pg_temp.found(pg_temp.rule('from_kitchen_of', 'not_contains', '"grandma"')),
  array['Mystery Stew', 'Peanut Cookies', 'Tomato Soup'], 'not from the kitchen of (blank counts as not)');
select is(pg_temp.found(pg_temp.rule('from_kitchen_of', 'contains', '"@benny"')), array['Peanut Cookies'],
  'from the kitchen of a tagged friend, by @username');
select is(pg_temp.found(pg_temp.rule('from_kitchen_of', 'contains', '"ben"')), array['Peanut Cookies'],
  'from the kitchen of a tagged friend, by name');
select is(pg_temp.found(pg_temp.rule('from_kitchen_of', 'not_contains', '"@benny"')),
  array['Chicken Tacos', 'Mystery Stew', 'Tomato Soup'], 'not from the kitchen of a tagged friend');
select is(pg_temp.found(pg_temp.rule('date_added', 'within_days', '1')),
  array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'], 'added in the last day');
select is(pg_temp.found(pg_temp.rule('date_added', 'older_than_days', '1')), '{}'::text[], 'added more than a day ago');

-- Times and servings
select is(pg_temp.found(pg_temp.rule('total_minutes', 'at_most', '30')), array['Chicken Tacos', 'Tomato Soup'],
  'total time at most 30; a recipe with no time is left out');
select is(pg_temp.found(pg_temp.rule('total_minutes', 'at_least', '30')), array['Peanut Cookies', 'Tomato Soup'],
  'total time at least 30');
select is(pg_temp.found(pg_temp.rule('prep_minutes', 'at_most', '10')), array['Tomato Soup'], 'prep time');
select is(pg_temp.found(pg_temp.rule('cook_minutes', 'at_least', '20')), array['Tomato Soup'], 'cook time');
select is(pg_temp.found(pg_temp.rule('servings', 'at_least', '4')), array['Peanut Cookies', 'Tomato Soup'],
  'servings uses the leading number ("4-6" is 4)');

-- The recipe itself
select is(pg_temp.found(pg_temp.rule('sharing', 'is', '["friends", "public"]')), array['Chicken Tacos', 'Peanut Cookies'],
  'sharing is any of');
select is(pg_temp.found(pg_temp.rule('owner', 'is', '"original"')),
  array['Chicken Tacos', 'Mystery Stew', 'Peanut Cookies', 'Tomato Soup'], 'my originals');
select is(pg_temp.found(pg_temp.rule('owner', 'is', '"copy"')), '{}'::text[], 'copies');

-- Match all / any
select is(pg_temp.found('{"match": "all", "rules": [
    {"field": "tags", "op": "all", "value": ["dinner"]},
    {"field": "total_minutes", "op": "at_most", "value": 30},
    {"field": "made_it", "op": "is", "value": true},
    {"field": "favorite", "op": "is", "value": false}]}'),
  array['Chicken Tacos'], 'match all: every rule must match');
select is(pg_temp.found('{"match": "any", "rules": [
    {"field": "tags", "op": "all", "value": ["dessert"]},
    {"field": "ingredient", "op": "contains", "value": "beef"}]}'),
  array['Mystery Stew', 'Peanut Cookies'], 'match any: one rule is enough');
select is(pg_temp.found('{"q": "soup", "match": "any", "rules": [
    {"field": "tags", "op": "all", "value": ["dessert"]},
    {"field": "favorite", "op": "is", "value": true}]}'),
  array['Tomato Soup'], 'the search text still has to match with match any');

-- Bad filters
select throws_ok($$select * from public.search_recipes('{"colour": "red"}')$$, '22023', null, 'unknown key is rejected');
select throws_ok($$select * from public.search_recipes('{"rules": [{"field": "colour", "op": "is", "value": "red"}]}')$$,
  '22023', null, 'unknown field is rejected');
select throws_ok($$select * from public.search_recipes('{"rules": [{"field": "favorite", "op": "is", "value": "yes"}]}')$$,
  '22023', null, 'wrong value type is rejected');
select throws_ok($$select * from public.search_recipes('{"rules": [{"field": "total_minutes", "op": "at_most", "value": -1}]}')$$,
  '22023', null, 'negative time is rejected');
select throws_ok($$select * from public.search_recipes('{"rules": [{"field": "tags", "op": "all", "value": []}]}')$$,
  '22023', null, 'an empty tag list is rejected');
select throws_ok($$select * from public.search_recipes('{"match": "most"}')$$, '22023', null, 'unknown match is rejected');

-- ---------------------------------------------------------------------
-- Books
-- ---------------------------------------------------------------------
insert into ids select 'quick', public.create_book(
  '{"name": " Quick dinners ", "kind": "smart", "filter": {"rules": [
     {"field": "tags", "op": "all", "value": ["dinner"]},
     {"field": "total_minutes", "op": "at_most", "value": 30}]}}');
insert into ids select 'party', public.create_book('{"name": "Party", "kind": "collection"}',
  array[(select id from ids where name = 'cookies'), (select id from ids where name = 'tacos')]);
select is((select name from public.recipe_books where id = (select id from ids where name = 'quick')),
  'Quick dinners', 'create_book trims the name');

select is((select visibility from public.recipe_books where id = (select id from ids where name = 'party')),
  'private', 'new books follow the default book sharing, which starts at private');

select throws_ok($$select public.create_book('{"name": "Bad", "kind": "smart", "filter": {"tag": "dinner"}}')$$,
  '23514', null, 'a smart book can''t be saved with a bad filter');
select throws_ok($$select public.create_book('{"name": "Sneaky", "kind": "collection"}',
                     array[(select id from ids where name = 'ben soup')])$$,
  '42501', null, 'create_book can''t add someone else''s recipe');

select results_eq(
  $$select r.title from public.my_book_recipes() b join public.recipes r on r.id = b.recipe_id
    where b.book_id = (select id from ids where name = 'party') order by b.pos$$,
  array['Peanut Cookies', 'Chicken Tacos'], 'collection book: its recipes in the order they were added');
select public.reorder_book((select id from ids where name = 'party'),
  array[(select id from ids where name = 'tacos'), (select id from ids where name = 'cookies')]);
select results_eq(
  $$select r.title from public.my_book_recipes() b join public.recipes r on r.id = b.recipe_id
    where b.book_id = (select id from ids where name = 'party') order by b.pos$$,
  array['Chicken Tacos', 'Peanut Cookies'], 'reorder_book saves the new order');
select results_eq(
  $$select r.title from public.my_book_recipes() b join public.recipes r on r.id = b.recipe_id
    where b.book_id = (select id from ids where name = 'quick') order by r.title$$,
  array['Chicken Tacos', 'Tomato Soup'], 'smart book: recipes matching its filter');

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
select public.create_book('{"name": "Picnic"}');
select is((select visibility from public.recipe_books where name = 'Picnic'), 'friends',
  'new books use the default book sharing from Settings');

select * from finish();
rollback;
