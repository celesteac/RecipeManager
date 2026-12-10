-- Tests for feature 2: friends and recipe sharing.
-- Run against the local stack:  npx supabase test db
-- Everything runs in one transaction that is rolled back at the end.
-- Image cleanup runs at COMMIT (deferred constraint triggers), so these
-- tests call "set constraints all immediate" to make it run right away.

begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

-- Ana, Ben and Cy start as strangers; Dee will be deleted later.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@test.local', '{"display_name":"Ana Banana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@test.local', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'cy@test.local',  '{"display_name":"Cy"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'dee@test.local', '{"display_name":"Dee"}');
update public.profiles set username = 'bennyb' where id = '00000000-0000-0000-0000-0000000000b2';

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
-- Search
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');

select results_eq($$select display_name, relationship from public.search_users('benn')$$,
  $$values ('Ben'::text, 'none'::text)$$, 'search finds a username, case-insensitive and partial');
select results_eq($$select display_name from public.search_users('BEN')$$,
  $$values ('Ben'::text)$$, 'search finds a display name');
select is((select count(*)::int from public.search_users('ana')), 0, 'search leaves out yourself');
select is((select count(*)::int from public.search_users('  ')), 0, 'blank search finds nobody');
select is((select count(*)::int from public.search_users('%')), 0, '% is matched literally, not as a wildcard');

-- ---------------------------------------------------------------------
-- Requests
-- ---------------------------------------------------------------------
select is(public.send_friend_request('00000000-0000-0000-0000-0000000000b2'), 'outgoing', 'Ana asks Ben');
select is(public.send_friend_request('00000000-0000-0000-0000-0000000000b2'), 'outgoing', 'asking twice is harmless');
select throws_ok($$select public.send_friend_request('00000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'You can''t friend yourself', 'cannot friend yourself');
select is(public.send_friend_request('00000000-0000-0000-0000-0000000000c3'), 'outgoing', 'Ana asks Cy');
select throws_ok($$select public.respond_friend_request('00000000-0000-0000-0000-0000000000b2', true)$$,
  'P0001', 'No friend request from that user', 'the requester cannot accept their own request');

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select results_eq($$select display_name, relationship from public.friend_list()$$,
  $$values ('Ana Banana'::text, 'incoming'::text)$$, 'Ben sees an incoming request');

-- The addressee can't rewrite the request to be from someone else.
select throws_ok($$update public.friendships set requester_id = '00000000-0000-0000-0000-0000000000c3'
                   where addressee_id = '00000000-0000-0000-0000-0000000000b2'$$,
  'P0001', 'A friend request can''t be moved to other people', 'a request cannot be redirected');

select is(public.respond_friend_request('00000000-0000-0000-0000-0000000000a1', true), 'friend', 'Ben accepts');
select ok(public.are_friends('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2'),
  'Ana and Ben are friends');

select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is(public.respond_friend_request('00000000-0000-0000-0000-0000000000a1', false), 'none', 'Cy declines');
select is(public.relationship_with('00000000-0000-0000-0000-0000000000a1'), 'none', 'declining removes the request');
-- Asking someone who already asked you accepts their request.
select is(public.send_friend_request('00000000-0000-0000-0000-0000000000b2'), 'outgoing', 'Cy asks Ben');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select is(public.send_friend_request('00000000-0000-0000-0000-0000000000c3'), 'friend',
  'Ben asking Cy back accepts Cy''s request');

-- ---------------------------------------------------------------------
-- Seeing a friend's recipes
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into ids select 'friends_recipe', public.save_recipe('{"title": "Pie", "visibility": "friends"}',
  '[{"name": "apples", "quantity": 6}]', array(select id from public.tags where name = 'Dessert'));
insert into ids select 'private_recipe', public.save_recipe('{"title": "Secret", "visibility": "private"}');
insert into ids select 'gallery_img', gen_random_uuid();
insert into ids select 'cover_img', gen_random_uuid();
insert into public.images (id, uploaded_by, storage_path, category) values
  ((select id from ids where name = 'cover_img'),   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1/cover.jpg', 'cover'),
  ((select id from ids where name = 'gallery_img'), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1/gallery.jpg', null);
select public.save_recipe(jsonb_build_object('id', (select id from ids where name = 'friends_recipe'),
  'title', 'Pie', 'visibility', 'friends', 'cover_image_id', (select id from ids where name = 'cover_img')),
  '[{"name": "apples", "quantity": 6}]', array(select id from public.tags where name = 'Dessert'));
insert into public.recipe_images (recipe_id, image_id, role, position)
values ((select id from ids where name = 'friends_recipe'), (select id from ids where name = 'gallery_img'), 'gallery', 1);

select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select results_eq($$select title from public.recipes where owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  $$values ('Pie'::text)$$, 'a friend sees friends-only recipes but not private ones');
select is((select recipe_count from public.friend_list() where id = '00000000-0000-0000-0000-0000000000a1'),
  1, 'friend_list counts the recipes I can see');

-- Profile pages
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into ids select 'ana_book', gen_random_uuid();
-- Books start private; this one is shared with friends.
insert into public.recipe_books (id, owner_id, name, visibility) values
  ((select id from ids where name = 'ana_book'), '00000000-0000-0000-0000-0000000000a1', 'Pies', 'friends');
insert into public.recipe_book_recipes (book_id, recipe_id) values
  ((select id from ids where name = 'ana_book'), (select id from ids where name = 'friends_recipe')),
  ((select id from ids where name = 'ana_book'), (select id from ids where name = 'private_recipe'));
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select results_eq($$select relationship, recipe_count, public_count, book_count, friend_count
                    from public.user_profile('00000000-0000-0000-0000-0000000000a1')$$,
  $$values ('friend'::text, 1, 0, 1, 1)$$, 'a friend''s profile header counts what I can see');
select results_eq($$select title, visibility, tags from public.profile_recipes('00000000-0000-0000-0000-0000000000a1')$$,
  $$values ('Pie'::text, 'friends'::text, array['Dessert']::text[])$$, 'profile_recipes shows the friend''s recipe with their tags');
select results_eq($$select name, recipe_count from public.profile_books('00000000-0000-0000-0000-0000000000a1')$$,
  $$values ('Pies'::text, 1)$$, 'profile_books counts only recipes I can open');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is((select relationship from public.user_profile('00000000-0000-0000-0000-0000000000a1')), 'none', 'a stranger sees no relationship');
select is((select count(*)::int from public.profile_recipes('00000000-0000-0000-0000-0000000000a1')), 0, 'a stranger sees no friends-only recipes');
select is((select count(*)::int from public.profile_books('00000000-0000-0000-0000-0000000000a1')), 0, 'books with nothing I can open are hidden');
select is(public.mutual_friend_count('00000000-0000-0000-0000-0000000000a1'), 1, 'Cy and Ana have Ben in common');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');

-- ---------------------------------------------------------------------
-- Copy: static, owned by me, cover only, same images row
-- ---------------------------------------------------------------------
insert into ids select 'copy', public.clone_recipe((select id from ids where name = 'friends_recipe'));
select is((select owner_id from public.recipes where id = (select id from ids where name = 'copy')),
  '00000000-0000-0000-0000-0000000000b2'::uuid, 'the copy belongs to Ben');
select is((select visibility from public.recipes where id = (select id from ids where name = 'copy')),
  'friends', 'the copy follows Ben''s default sharing');
select is((select from_kitchen_of from public.recipe_metadata
           where recipe_id = (select id from ids where name = 'copy')
             and user_id = '00000000-0000-0000-0000-0000000000b2'),
  '@[00000000-0000-0000-0000-0000000000a1]', 'the copy credits Ana with a mention');
select results_eq($$select image_id, role from public.recipe_images where recipe_id = (select id from ids where name = 'copy')$$,
  $$select id, 'cover'::text from ids where name = 'cover_img'$$,
  'only the cover comes along, pointing at the same images row');
select is((select count(*)::int from public.recipe_ingredients where recipe_id = (select id from ids where name = 'copy')),
  1, 'ingredients are copied');

-- Ben can't favorite, tag or book Ana's recipe: he has to copy it.
select throws_ok($$insert into public.recipe_metadata (user_id, recipe_id, is_favorite)
                   values ('00000000-0000-0000-0000-0000000000b2', (select id from ids where name = 'friends_recipe'), true)$$,
  '42501', null, 'cannot favorite someone else''s recipe');
insert into ids select 'ben_book', gen_random_uuid();
insert into public.recipe_books (id, owner_id, name)
values ((select id from ids where name = 'ben_book'), '00000000-0000-0000-0000-0000000000b2', 'Ben book');
select throws_ok($$insert into public.recipe_book_recipes (book_id, recipe_id)
                   values ((select id from ids where name = 'ben_book'), (select id from ids where name = 'friends_recipe'))$$,
  '42501', null, 'cannot add someone else''s recipe to your book');
select lives_ok($$insert into public.recipe_book_recipes (book_id, recipe_id)
                  values ((select id from ids where name = 'ben_book'), (select id from ids where name = 'copy'))$$,
  'can add your copy to your book');
select pg_temp.logout();
select is((select count(*)::int from public.recipe_metadata m join public.recipes r on r.id = m.recipe_id
           where m.user_id <> r.owner_id), 0, 'nobody has metadata on someone else''s recipe');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');

-- Default sharing: Cy shares new recipes publicly by default.
select pg_temp.logout();
update public.profiles set default_visibility = 'public' where id = '00000000-0000-0000-0000-0000000000c3';
-- Cy is friends with Ben (from the requests above), so Cy can copy Ben's copy.
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
update public.recipes set visibility = 'friends' where id = (select id from ids where name = 'copy');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
insert into ids select 'copy_of_copy', public.clone_recipe((select id from ids where name = 'copy'));
select is((select visibility from public.recipes where id = (select id from ids where name = 'copy_of_copy')),
  'public', 'a copy uses the copier''s default sharing');
select is((select from_kitchen_of from public.recipe_metadata
           where recipe_id = (select id from ids where name = 'copy_of_copy')),
  '@[00000000-0000-0000-0000-0000000000b2]', 'a copy of a copy credits the person it was copied from');
insert into ids select 'cy_soup', public.save_recipe('{"title": "Cy soup"}');
insert into ids select 'cy_secret', public.save_recipe('{"title": "Cy secret", "visibility": "private"}');
select is((select visibility from public.recipes where id = (select id from ids where name = 'cy_soup')),
  'public', 'a new recipe with no sharing given uses my default');
select is((select visibility from public.recipes where id = (select id from ids where name = 'cy_secret')),
  'private', 'a sharing choice on the recipe wins over the default');
-- Cy's copy also points at Ana's cover; remove it so the cleanup tests below see Ben's copy as the last user.
delete from public.recipes where id = (select id from ids where name = 'copy_of_copy');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');

-- Ana edits her original: the copy doesn't change.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.save_recipe(jsonb_build_object('id', (select id from ids where name = 'friends_recipe'),
  'title', 'Better Pie', 'visibility', 'friends'), '[]');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select is((select title from public.recipes where id = (select id from ids where name = 'copy')),
  'Pie', 'the copy does not follow edits to the original');

-- Nobody can edit or delete an images row directly any more.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
update public.images set storage_path = 'x' where id = (select id from ids where name = 'cover_img');
delete from public.images where id = (select id from ids where name = 'cover_img');
select pg_temp.logout();
select is((select storage_path from public.images where id = (select id from ids where name = 'cover_img')),
  '00000000-0000-0000-0000-0000000000a1/cover.jpg', 'images rows cannot be updated or deleted by their uploader');

-- ---------------------------------------------------------------------
-- Changing covers and cleanup
-- ---------------------------------------------------------------------
-- Ana swaps her cover for a new photo: Ben's copy keeps the old one.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into ids select 'new_img', gen_random_uuid();
insert into public.images (id, uploaded_by, storage_path, category) values
  ((select id from ids where name = 'new_img'), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1/new.jpg', 'cover');
select public.save_recipe(jsonb_build_object('id', (select id from ids where name = 'friends_recipe'),
  'title', 'Better Pie', 'cover_image_id', (select id from ids where name = 'new_img')), '[]');
set constraints all immediate;
set constraints all deferred;
select pg_temp.logout();
select ok(exists (select 1 from public.images where id = (select id from ids where name = 'cover_img')),
  'the old cover stays while Ben''s copy still uses it');
select ok(exists (select 1 from public.recipe_images
                  where recipe_id = (select id from ids where name = 'copy')
                    and image_id = (select id from ids where name = 'cover_img')),
  'Ben''s copy still points at the old cover');

-- Saving the same cover again (delete + re-add in one call) keeps it.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.save_recipe(jsonb_build_object('id', (select id from ids where name = 'friends_recipe'),
  'title', 'Better Pie', 'cover_image_id', (select id from ids where name = 'new_img')), '[]');
set constraints all immediate;
set constraints all deferred;
select pg_temp.logout();
select ok(exists (select 1 from public.images where id = (select id from ids where name = 'new_img')),
  're-saving a recipe with the same cover does not delete it');

-- Ben replaces his copy's cover: now nothing uses the old one.
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
select public.save_recipe(jsonb_build_object('id', (select id from ids where name = 'copy'),
  'title', 'Pie', 'cover_image_id', null), '[]');
set constraints all immediate;
set constraints all deferred;
select pg_temp.logout();
select ok(not exists (select 1 from public.images where id = (select id from ids where name = 'cover_img')),
  'an image nothing points at is deleted');
select ok(exists (select 1 from public.images_to_delete where storage_path = '00000000-0000-0000-0000-0000000000a1/cover.jpg'),
  'and its file is queued for deletion from Storage');

-- Deleting a recipe frees its gallery photo too.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into ids select 'copy_of_new', gen_random_uuid();
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
update ids set id = public.clone_recipe((select id from ids where name = 'friends_recipe')) where name = 'copy_of_new';
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
delete from public.recipes where id = (select id from ids where name = 'friends_recipe');
set constraints all immediate;
set constraints all deferred;
select pg_temp.logout();
select ok(not exists (select 1 from public.images where id = (select id from ids where name = 'gallery_img')),
  'deleting a recipe deletes a gallery photo nothing else uses');
select ok(exists (select 1 from public.recipes where id = (select id from ids where name = 'copy')),
  'deleting the original keeps the copy');
select ok(exists (select 1 from public.images where id = (select id from ids where name = 'new_img')),
  'but keeps a cover that a friend''s copy still uses');

-- Ana deletes her account: the cover Ben copied survives, with no uploader.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
set constraints all immediate;
set constraints all deferred;
select is((select uploaded_by from public.images where id = (select id from ids where name = 'new_img')),
  null, 'deleting the uploader keeps images a friend''s copy uses');

-- Uploaded but never used, and over a day old: swept by queue_unused_images.
insert into public.images (uploaded_by, storage_path, created_at) values
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2/old.jpg', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2/fresh.jpg', now());
select is(public.queue_unused_images(), 1, 'queue_unused_images sweeps only old unused uploads');

-- ---------------------------------------------------------------------
-- Unfriending
-- ---------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
insert into ids select 'ben_recipe', public.save_recipe('{"title": "Ben stew", "visibility": "private"}');
insert into public.recipe_shares (recipe_id, shared_with)
values ((select id from ids where name = 'ben_recipe'), '00000000-0000-0000-0000-0000000000c3');
select public.remove_friend('00000000-0000-0000-0000-0000000000c3');
select is(public.relationship_with('00000000-0000-0000-0000-0000000000c3'), 'none', 'remove_friend unfriends');
select is((select count(*)::int from public.recipe_shares where recipe_id = (select id from ids where name = 'ben_recipe')),
  0, 'unfriending removes direct shares');
select public.send_friend_request('00000000-0000-0000-0000-0000000000c3');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select public.respond_friend_request('00000000-0000-0000-0000-0000000000b2', true);
select throws_ok($$update public.friendships set status = 'pending'
                   where addressee_id = '00000000-0000-0000-0000-0000000000c3'$$,
  'P0001', 'To unfriend someone, remove the friendship instead',
  'an accepted friendship cannot go back to pending');

select * from finish();
rollback;
