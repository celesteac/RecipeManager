-- =====================================================================
-- Feature 3: filters, search and recipe books run in SQL.
--
-- Until now the app loaded every recipe and filtered them in TypeScript.
-- This migration moves that into Postgres:
--   1. pg_trgm and trigram GIN indexes, so "contains" searches on recipe
--      titles and ingredient names can use an index. (No full-text
--      search: the search box only matches names, ingredients and tags.)
--   2. One filter shape (jsonb), shared by the search box, the Filters
--      page and smart books, checked by valid_recipe_filter().
--   3. search_recipes(filter): the signed-in user's recipes that match,
--      best match first, with what matched the search text.
--   4. my_book_recipes(): which recipes are in each of my books, in one
--      call, for the sidebar, the book cards and the book page.
--   5. create_book() and reorder_book() for the New book and book pages.
--   6. Book sharing: recipe_books.visibility and a Settings default that
--      starts at private; profile pages only show books you may see.
--   7. Converts smart books saved in the old filter shape, then adds a
--      check constraint so a bad filter can't be saved.
--
-- The filter:
--   { "q": "chicken",            search box: name, an ingredient or a tag contains it
--     "match": "all" | "any",    whether every rule must match, or one is enough
--     "rules": [ {"field": ..., "op": ..., "value": ...}, ... ] }
-- Every key is optional; {} matches every recipe. The search text always
-- has to match; "match" only decides how the rules combine.
--
--   field            op                          value
--   title            contains | not_contains     text
--   ingredient       contains | not_contains     text   ("chick" finds "chicken thighs")
--   tags             all | any | none            [text, ...]  tag names, any case
--   total_minutes    at_most | at_least          number   (no time set never matches)
--   prep_minutes     at_most | at_least          number
--   cook_minutes     at_most | at_least          number
--   servings         at_most | at_least          number   (the leading number of servings)
--   favorite         is                          true | false
--   made_it          is                          true | false
--   from_kitchen_of  contains | not_contains     text
--   owner            is                          "original" | "copy"
--   sharing          is                          ["private" | "friends" | "public", ...]  any of
--   date_added       within_days | older_than_days   number of days
--
-- Example: {"match": "all", "rules": [
--   {"field": "tags", "op": "all", "value": ["dinner"]},
--   {"field": "total_minutes", "op": "at_most", "value": 30},
--   {"field": "made_it", "op": "is", "value": false}]}
-- =====================================================================

-- 1. Trigram indexes -----------------------------------------------------
create extension if not exists pg_trgm with schema extensions;

create index if not exists recipes_title_trgm_idx
  on public.recipes using gin (title extensions.gin_trgm_ops);
create index if not exists recipe_ingredients_name_trgm_idx
  on public.recipe_ingredients using gin (name extensions.gin_trgm_ops);
create index if not exists tags_lower_name_idx
  on public.tags (lower(name));

-- Turns user text into a safe ILIKE "contains" pattern: % and _ in the
-- text are matched literally instead of acting as wildcards.
create function public.contains_pattern(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '%' || replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

-- 2. Filter validation --------------------------------------------------
-- Is one rule well formed? (field, op and a value of the right type.)
create function public.valid_recipe_rule(rule jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(rule) = 'object'
     and (select count(*) from jsonb_object_keys(rule) k where k not in ('field', 'op', 'value')) = 0
     and coalesce(case rule ->> 'field'
       when 'title' then
         rule ->> 'op' in ('contains', 'not_contains')
         and jsonb_typeof(rule -> 'value') = 'string' and trim(rule ->> 'value') <> ''
       when 'ingredient' then
         rule ->> 'op' in ('contains', 'not_contains')
         and jsonb_typeof(rule -> 'value') = 'string' and trim(rule ->> 'value') <> ''
       when 'from_kitchen_of' then
         rule ->> 'op' in ('contains', 'not_contains')
         and jsonb_typeof(rule -> 'value') = 'string' and trim(rule ->> 'value') <> ''
       when 'tags' then
         rule ->> 'op' in ('all', 'any', 'none')
         and jsonb_typeof(rule -> 'value') = 'array' and jsonb_array_length(rule -> 'value') > 0
         and not exists (select 1 from jsonb_array_elements(rule -> 'value') e
                         where jsonb_typeof(e) <> 'string' or trim(e #>> '{}') = '')
       when 'sharing' then
         rule ->> 'op' = 'is'
         and jsonb_typeof(rule -> 'value') = 'array' and jsonb_array_length(rule -> 'value') > 0
         and not exists (select 1 from jsonb_array_elements(rule -> 'value') e
                         where e not in ('"private"'::jsonb, '"friends"'::jsonb, '"public"'::jsonb))
       when 'owner' then
         rule ->> 'op' = 'is' and rule -> 'value' in ('"original"'::jsonb, '"copy"'::jsonb)
       else
         case
           when rule ->> 'field' in ('total_minutes', 'prep_minutes', 'cook_minutes', 'servings') then
             rule ->> 'op' in ('at_most', 'at_least')
             and jsonb_typeof(rule -> 'value') = 'number' and (rule ->> 'value')::numeric >= 0
           when rule ->> 'field' in ('favorite', 'made_it') then
             rule ->> 'op' = 'is' and jsonb_typeof(rule -> 'value') = 'boolean'
           when rule ->> 'field' = 'date_added' then
             rule ->> 'op' in ('within_days', 'older_than_days')
             and jsonb_typeof(rule -> 'value') = 'number' and (rule ->> 'value')::numeric > 0
           else false
         end
       end, false);
$$;

create function public.valid_recipe_filter(f jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select f is not null and jsonb_typeof(f) = 'object'
     and (select count(*) from jsonb_object_keys(f) k where k not in ('q', 'match', 'rules')) = 0
     and (f -> 'q' is null or jsonb_typeof(f -> 'q') in ('string', 'null'))
     and (f -> 'match' is null or f -> 'match' in ('"all"'::jsonb, '"any"'::jsonb, 'null'::jsonb))
     and (f -> 'rules' is null or jsonb_typeof(f -> 'rules') = 'null'
          or (jsonb_typeof(f -> 'rules') = 'array'
              and not exists (select 1 from jsonb_array_elements(f -> 'rules') r
                              where not public.valid_recipe_rule(r))));
$$;

-- 3. Matching ------------------------------------------------------------
-- Does one of my recipes pass one rule? (Assumes the rule is valid.)
create function public.recipe_rule_matches(rule jsonb, r public.recipes, m public.recipe_metadata)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case rule ->> 'field'
    when 'title' then
      (r.title ilike public.contains_pattern(trim(rule ->> 'value'))) = (rule ->> 'op' = 'contains')
    when 'ingredient' then
      exists (select 1 from public.recipe_ingredients ri
              where ri.recipe_id = r.id and ri.name ilike public.contains_pattern(trim(rule ->> 'value')))
      = (rule ->> 'op' = 'contains')
    when 'from_kitchen_of' then
      coalesce(m.from_kitchen_of ilike public.contains_pattern(trim(rule ->> 'value')), false)
      = (rule ->> 'op' = 'contains')
    when 'tags' then
      case rule ->> 'op'
        -- all: no wanted tag is missing (relational division)
        when 'all' then not exists (
          select 1 from jsonb_array_elements_text(rule -> 'value') want(name)
          where not exists (select 1 from public.recipe_tags rt
                            join public.tags t on t.id = rt.tag_id
                            where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
                              and lower(t.name) = lower(trim(want.name))))
        else exists (
          select 1 from public.recipe_tags rt
          join public.tags t on t.id = rt.tag_id
          where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
            and lower(t.name) in (select lower(trim(e)) from jsonb_array_elements_text(rule -> 'value') e))
          = (rule ->> 'op' = 'any')
      end
    when 'favorite' then m.is_favorite = (rule ->> 'value')::boolean
    when 'made_it' then m.made_it = (rule ->> 'value')::boolean
    when 'owner' then (r.cloned_from_id is not null) = (rule ->> 'value' = 'copy')
    when 'sharing' then r.visibility in (select jsonb_array_elements_text(rule -> 'value'))
    when 'date_added' then
      case rule ->> 'op'
        when 'within_days' then m.saved_at >= now() - make_interval(days => (rule ->> 'value')::numeric::int)
        else m.saved_at < now() - make_interval(days => (rule ->> 'value')::numeric::int)
      end
    else
      -- times and servings: a recipe without the number never matches
      coalesce(
        case rule ->> 'op'
          when 'at_most' then n.v <= (rule ->> 'value')::numeric
          else n.v >= (rule ->> 'value')::numeric
        end, false)
  end
  from (select case rule ->> 'field'
                 when 'total_minutes' then r.total_minutes::numeric
                 when 'prep_minutes' then r.prep_minutes::numeric
                 when 'cook_minutes' then r.cook_minutes::numeric
                 when 'servings' then substring(r.servings from '^\s*(\d+(?:\.\d+)?)')::numeric
               end as v) n;
$$;

-- The signed-in user's recipes that match a filter. Security invoker:
-- RLS on recipe_metadata and recipes still applies, and the user_id
-- check keeps it to your own library.
-- With search text, each row says what matched (title, then an
-- ingredient, then a tag) and the best matches come first; otherwise
-- newest first.
create function public.search_recipes(f jsonb default '{}')
returns table (recipe_id uuid, match_kind text, match_text text, saved_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  q     text := nullif(trim(f ->> 'q'), '');
  pat   text := public.contains_pattern(nullif(trim(f ->> 'q'), ''));
  any_  boolean := coalesce(f ->> 'match', 'all') = 'any';
  rules jsonb := coalesce(nullif(f -> 'rules', 'null'), '[]');
begin
  if not public.valid_recipe_filter(f) then
    raise exception 'invalid recipe filter: %', f using errcode = '22023';
  end if;

  return query
  select m.recipe_id, hit.kind, hit.txt, m.saved_at
  from public.recipe_metadata m
  join public.recipes r on r.id = m.recipe_id
  left join lateral (
    select h.kind, h.txt, h.rank from (
      select 'title'::text as kind, r.title as txt, 1 as rank
      where r.title ilike pat
      union all
      (select 'ingredient', ri.name, 2 from public.recipe_ingredients ri
       where ri.recipe_id = r.id and ri.name ilike pat order by ri.position limit 1)
      union all
      (select 'tag', t.name, 3 from public.recipe_tags rt
       join public.tags t on t.id = rt.tag_id
       where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id and t.name ilike pat
       order by t.name limit 1)
    ) h
    where q is not null
    order by h.rank
    limit 1
  ) hit on true
  where m.user_id = auth.uid()
    and (q is null or hit.kind is not null)
    and (jsonb_array_length(rules) = 0
         or (any_ and exists (select 1 from jsonb_array_elements(rules) rule
                              where public.recipe_rule_matches(rule, r, m)))
         or (not any_ and not exists (select 1 from jsonb_array_elements(rules) rule
                                      where not public.recipe_rule_matches(rule, r, m))))
  order by case hit.kind when 'title' then 1 when 'ingredient' then 2 when 'tag' then 3 end nulls last,
           m.saved_at desc;
end;
$$;

-- 4. my_book_recipes -----------------------------------------------------
-- Every (book, recipe) pair for the signed-in user's books, in one call:
--   collection books: the recipes added to them, in their saved order
--   smart books:      search_recipes(book.filter), best match / newest first
create function public.my_book_recipes()
returns table (book_id uuid, recipe_id uuid, pos int)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.id, br.recipe_id, br.position
  from public.recipe_books b
  join public.recipe_book_recipes br on br.book_id = b.id
  where b.owner_id = auth.uid() and b.kind = 'collection'
  union all
  select b.id, s.recipe_id, (row_number() over (partition by b.id))::int
  from public.recipe_books b
  cross join lateral public.search_recipes(b.filter) s
  where b.owner_id = auth.uid() and b.kind = 'smart';
$$;

-- 5. Making and ordering books --------------------------------------------
-- "Use the first recipe's photo" on a book with no uploaded cover.
alter table public.recipe_books
  add column cover_from_first_recipe boolean not null default false;

-- Make a book, and for a collection add its first recipes, in one
-- transaction. book: {name, description?, kind, filter?, cover_image_id?,
-- cover_from_first_recipe?, visibility?}. Visibility left out uses the
-- owner's default book sharing. Returns the new book's id.
create function public.create_book(book jsonb, recipe_ids uuid[] default '{}')
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me  uuid := auth.uid();
  bid uuid := gen_random_uuid();
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  insert into public.recipe_books (id, owner_id, name, description, kind, filter, cover_image_id,
                                   cover_from_first_recipe, visibility, position)
  values (
    bid, me,
    trim(book ->> 'name'),
    nullif(trim(book ->> 'description'), ''),
    coalesce(book ->> 'kind', 'collection'),
    case when book ->> 'kind' = 'smart' then coalesce(nullif(book -> 'filter', 'null'), '{}') end,
    nullif(book ->> 'cover_image_id', '')::uuid,
    coalesce((book ->> 'cover_from_first_recipe')::boolean, false),
    nullif(book ->> 'visibility', ''),
    coalesce((select max(b.position) + 1 from public.recipe_books b where b.owner_id = me), 0)
  );
  if cardinality(recipe_ids) > 0 then
    insert into public.recipe_book_recipes (book_id, recipe_id, position)
    select bid, x.id, (x.n - 1)::int
    from unnest(recipe_ids) with ordinality as x(id, n);
  end if;
  return bid;
end;
$$;

-- Put a collection's recipes in this order (the ids not listed keep
-- their place after them).
create function public.reorder_book(book uuid, recipe_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.recipe_book_recipes br
  set position = coalesce(x.n - 1, cardinality(recipe_ids) + br.position)
  from public.recipe_book_recipes br2
  left join unnest(recipe_ids) with ordinality as x(id, n) on x.id = br2.recipe_id
  where br.book_id = book and br2.book_id = br.book_id and br2.recipe_id = br.recipe_id;
$$;

revoke execute on function public.search_recipes(jsonb), public.my_book_recipes(),
  public.create_book(jsonb, uuid[]), public.reorder_book(uuid, uuid[]) from public, anon;
grant execute on function public.search_recipes(jsonb), public.my_book_recipes(),
  public.create_book(jsonb, uuid[]), public.reorder_book(uuid, uuid[]) to authenticated;

-- 6. Book sharing ---------------------------------------------------------
-- Books get their own visibility, separate from the recipes in them.
-- profiles.default_book_visibility (Settings) picks it for new books and
-- starts at 'private'. Every existing book becomes private.
-- Other people only ever see collection books, and only the recipes in
-- them that they could open anyway.
alter table public.profiles
  add column default_book_visibility text not null default 'private'
  check (default_book_visibility in ('private', 'friends', 'public'));

alter table public.recipe_books
  add column visibility text not null default 'private'
  check (visibility in ('private', 'friends', 'public'));

-- New books with no visibility given use the owner's default (a column
-- default can't read another table, so a trigger does it, as for recipes).
create function public.recipe_books_default_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility is null then
    new.visibility := coalesce(
      (select p.default_book_visibility from public.profiles p where p.id = new.owner_id),
      'private');
  end if;
  return new;
end;
$$;
revoke execute on function public.recipe_books_default_visibility() from public, anon, authenticated;

alter table public.recipe_books alter column visibility drop default;
create trigger recipe_books_default_visibility before insert on public.recipe_books
  for each row execute function public.recipe_books_default_visibility();

-- May the signed-in user see a book with this owner and visibility?
create function public.can_view_book(owner uuid, visibility text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    owner = auth.uid()
    or visibility = 'public'
    or (visibility = 'friends' and public.are_friends(owner, auth.uid())));
$$;
revoke execute on function public.can_view_book(uuid, text) from public, anon;
grant execute on function public.can_view_book(uuid, text) to authenticated;

-- The profile functions from 20261209220000, now only showing books
-- the viewer may see (unchanged otherwise).
create or replace function public.user_profile(uid uuid)
returns table (
  id             uuid,
  username       text,
  display_name   text,
  bio            text,
  avatar_path    text,
  joined_at      timestamptz,
  relationship   text,
  friends_since  timestamptz,
  friend_count   int,
  mutual_friends int,
  recipe_count   int,
  public_count   int,
  book_count     int
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username, p.display_name, p.bio, i.storage_path, p.created_at,
         public.relationship_with(p.id),
         (select f.responded_at from public.friendships f
          where f.status = 'accepted'
            and ((f.requester_id = auth.uid() and f.addressee_id = p.id)
              or (f.requester_id = p.id and f.addressee_id = auth.uid()))),
         (select count(*)::int from public.friendships f
          where f.status = 'accepted' and p.id in (f.requester_id, f.addressee_id)),
         public.mutual_friend_count(p.id),
         (select count(*)::int from public.recipes r
          where r.owner_id = p.id and public.can_view_recipe(r.id)),
         (select count(*)::int from public.recipes r
          where r.owner_id = p.id and r.visibility = 'public'),
         (select count(*)::int from public.recipe_books b
          where b.owner_id = p.id and b.kind = 'collection'
            and public.can_view_book(b.owner_id, b.visibility)
            and exists (select 1 from public.recipe_book_recipes br
                        where br.book_id = b.id and public.can_view_recipe(br.recipe_id)))
  from public.profiles p
  left join public.images i on i.id = p.avatar_image_id
  where p.id = uid and auth.uid() is not null;
$$;

-- Their recipes that I can open, newest first, with THEIR tags (read
-- only; they stay on their recipe) and which of their books hold it.
create or replace function public.profile_recipes(uid uuid)
returns table (
  id            uuid,
  title         text,
  total_minutes int,
  visibility    text,
  cover_path    text,
  tags          text[],
  book_ids      uuid[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.title, r.total_minutes, r.visibility,
         (select i.storage_path from public.recipe_images ri
          join public.images i on i.id = ri.image_id
          where ri.recipe_id = r.id and ri.role = 'cover'),
         coalesce((select array_agg(t.name order by t.name) from public.recipe_tags rt
                   join public.tags t on t.id = rt.tag_id
                   where rt.recipe_id = r.id and rt.user_id = r.owner_id), '{}'),
         coalesce((select array_agg(br.book_id) from public.recipe_book_recipes br
                   join public.recipe_books b on b.id = br.book_id and b.owner_id = r.owner_id
                    and public.can_view_book(b.owner_id, b.visibility)
                   where br.recipe_id = r.id), '{}')
  from public.recipes r
  where r.owner_id = uid and public.can_view_recipe(r.id)
  order by r.created_at desc;
$$;

-- Their hand-picked books that hold at least one recipe I can open,
-- counting only those recipes. (Smart books are saved searches over
-- their own tags and favorites, so they aren't shown.)
create or replace function public.profile_books(uid uuid)
returns table (
  id           uuid,
  name         text,
  description  text,
  cover_path   text,
  recipe_count int
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.name, b.description,
         -- an uploaded cover, or "use the first recipe's photo" (first one I can open)
         coalesce(i.storage_path,
                  case when b.cover_from_first_recipe then
                    (select ci.storage_path from public.recipe_book_recipes br
                     join public.recipe_images ri on ri.recipe_id = br.recipe_id and ri.role = 'cover'
                     join public.images ci on ci.id = ri.image_id
                     where br.book_id = b.id and public.can_view_recipe(br.recipe_id)
                     order by br.position limit 1)
                  end),
         c.n
  from public.recipe_books b
  left join public.images i on i.id = b.cover_image_id
  cross join lateral (
    select count(*)::int as n from public.recipe_book_recipes br
    where br.book_id = b.id and public.can_view_recipe(br.recipe_id)
  ) c
  where b.owner_id = uid and b.kind = 'collection' and c.n > 0
    and public.can_view_book(b.owner_id, b.visibility)
  order by b.position, b.created_at;
$$;

-- An uploaded book cover can be seen by whoever can see the book.
create or replace function public.can_view_image(iid uuid)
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
        or exists (select 1 from public.recipe_books b
                   where b.cover_image_id = i.id and public.can_view_book(b.owner_id, b.visibility))
      )
  );
$$;

-- 7. Old smart-book filters, then the check constraint -------------------
-- The old shape was {tag, maxMinutes, fromKitchenOf, favorite}, all of
-- which had to match. favorite false used to mean "don't care".
update public.recipe_books
set filter = jsonb_build_object('match', 'all', 'rules', coalesce((
      select jsonb_agg(rule) from (
        select jsonb_build_object('field', 'tags', 'op', 'all', 'value', jsonb_build_array(trim(filter ->> 'tag'))) as rule
        where nullif(trim(filter ->> 'tag'), '') is not null
        union all
        select jsonb_build_object('field', 'total_minutes', 'op', 'at_most', 'value', filter -> 'maxMinutes')
        where jsonb_typeof(filter -> 'maxMinutes') = 'number'
        union all
        select jsonb_build_object('field', 'from_kitchen_of', 'op', 'contains', 'value', trim(filter ->> 'fromKitchenOf'))
        where nullif(trim(filter ->> 'fromKitchenOf'), '') is not null
        union all
        select jsonb_build_object('field', 'favorite', 'op', 'is', 'value', true)
        where filter -> 'favorite' = 'true'::jsonb
      ) rules), '[]'::jsonb))
where kind = 'smart'
  and filter ?| array['tag', 'maxMinutes', 'fromKitchenOf', 'favorite'];

-- Anything still invalid becomes an empty filter (every recipe) rather
-- than failing the migration.
update public.recipe_books
set filter = '{}'
where kind = 'smart' and not public.valid_recipe_filter(filter);

alter table public.recipe_books
  add constraint recipe_books_filter_valid
  check (kind <> 'smart' or public.valid_recipe_filter(filter));
