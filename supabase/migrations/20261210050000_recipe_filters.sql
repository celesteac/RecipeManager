-- =====================================================================
-- Feature 3, part 1: filters and smart recipe books run in SQL.
--
-- Until now the app loaded every recipe and filtered them in TypeScript.
-- This migration moves that into Postgres:
--   1. pg_trgm and trigram GIN indexes, so "contains" searches on recipe
--      titles, ingredient names and tag names can use an index.
--   2. One filter shape (jsonb), shared by the live Filters page and by
--      smart books, checked by valid_recipe_filter().
--   3. search_recipes(filter): the signed-in user's recipes that match.
--   4. my_book_recipes(extra): which recipes are in each of my books, in
--      one call, for the sidebar, the book cards and the book page.
--   5. Converts smart books saved in the old filter shape, then adds a
--      check constraint so a bad filter can't be saved.
--
-- The filter (every key is optional; every key that is set must match):
--   q                    text      search box: recipe name, an ingredient or a tag contains it
--   tags                 text[]    tag names, case-insensitive
--   tag_match            'all' | 'any'   for tags (default 'all')
--   exclude_tags         text[]    none of these tags
--   ingredients          text[]    every one appears in an ingredient name ("chick" finds "chicken")
--   exclude_ingredients  text[]    none of these appears
--   favorite             bool      is / isn't a favorite
--   made_it              bool      marked / not marked "I made it"
--   prep_minutes         {min, max}
--   cook_minutes         {min, max}
--   total_minutes        {min, max}  a recipe with no time never matches a time range
--   from_kitchen_of      text      "From the kitchen of" contains it
--   visibility           text[]    any of private / friends / public
--   is_copy              bool      copied from someone else's recipe
--   has_cover            bool      has a cover photo
--   has_source           bool      has an original recipe link
--   added_within_days    int       saved in the last N days
-- Example: {"tags": ["dinner"], "total_minutes": {"max": 30}, "made_it": false}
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
create function public.valid_recipe_filter(f jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
begin
  if f is null or jsonb_typeof(f) <> 'object' then
    return false;
  end if;

  for k, v in select * from jsonb_each(f) loop
    if jsonb_typeof(v) = 'null' then
      continue;  -- a null rule means "any", same as leaving it out
    end if;
    case
      when k in ('q', 'from_kitchen_of') then
        if jsonb_typeof(v) <> 'string' then return false; end if;
      when k in ('tags', 'exclude_tags', 'ingredients', 'exclude_ingredients') then
        if jsonb_typeof(v) <> 'array'
           or exists (select 1 from jsonb_array_elements(v) e
                      where jsonb_typeof(e) <> 'string' or length(trim(e #>> '{}')) = 0) then
          return false;
        end if;
      when k = 'tag_match' then
        if v not in ('"all"'::jsonb, '"any"'::jsonb) then return false; end if;
      when k in ('favorite', 'made_it', 'is_copy', 'has_cover', 'has_source') then
        if jsonb_typeof(v) <> 'boolean' then return false; end if;
      when k in ('prep_minutes', 'cook_minutes', 'total_minutes') then
        if jsonb_typeof(v) <> 'object'
           or exists (select 1 from jsonb_object_keys(v) rk where rk not in ('min', 'max'))
           or exists (select 1 from jsonb_each(v) r
                      where jsonb_typeof(r.value) <> 'null'
                        and (jsonb_typeof(r.value) <> 'number' or (r.value #>> '{}')::numeric < 0)) then
          return false;
        end if;
      when k = 'visibility' then
        if jsonb_typeof(v) <> 'array'
           or exists (select 1 from jsonb_array_elements(v) e
                      where e not in ('"private"'::jsonb, '"friends"'::jsonb, '"public"'::jsonb)) then
          return false;
        end if;
      when k = 'added_within_days' then
        if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <= 0 then return false; end if;
      else
        return false;  -- unknown rule
    end case;
  end loop;
  return true;
end;
$$;

-- 3. search_recipes ------------------------------------------------------
-- Security invoker: RLS on recipe_metadata and recipes still applies, and
-- the user_id check keeps it to the signed-in user's own library.
-- With q set, recipes whose name contains q come first, then by newest.
create function public.search_recipes(f jsonb default '{}')
returns table (recipe_id uuid, title_match boolean, saved_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  q        text := nullif(trim(f ->> 'q'), '');
  pat      text := public.contains_pattern(nullif(trim(f ->> 'q'), ''));
  tags     text[];
  no_tags  text[];
  ingr     text[];
  no_ingr  text[];
  vis      text[];
begin
  if not public.valid_recipe_filter(f) then
    raise exception 'invalid recipe filter: %', f using errcode = '22023';
  end if;

  -- Arrays from the filter, lowercased and trimmed (empty when not set).
  select coalesce(array_agg(lower(trim(e))), '{}') into tags
    from jsonb_array_elements_text(coalesce(nullif(f -> 'tags', 'null'), '[]')) e;
  select coalesce(array_agg(lower(trim(e))), '{}') into no_tags
    from jsonb_array_elements_text(coalesce(nullif(f -> 'exclude_tags', 'null'), '[]')) e;
  select coalesce(array_agg(public.contains_pattern(trim(e))), '{}') into ingr
    from jsonb_array_elements_text(coalesce(nullif(f -> 'ingredients', 'null'), '[]')) e;
  select coalesce(array_agg(public.contains_pattern(trim(e))), '{}') into no_ingr
    from jsonb_array_elements_text(coalesce(nullif(f -> 'exclude_ingredients', 'null'), '[]')) e;
  select array_agg(e) into vis
    from jsonb_array_elements_text(coalesce(nullif(f -> 'visibility', 'null'), '[]')) e;

  return query
  select m.recipe_id, (q is not null and r.title ilike pat), m.saved_at
  from public.recipe_metadata m
  join public.recipes r on r.id = m.recipe_id
  where m.user_id = auth.uid()

    -- search box: name, an ingredient, or one of my tags contains q
    and (q is null
         or r.title ilike pat
         or exists (select 1 from public.recipe_ingredients ri
                    where ri.recipe_id = r.id and ri.name ilike pat)
         or exists (select 1 from public.recipe_tags rt
                    join public.tags t on t.id = rt.tag_id
                    where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
                      and t.name ilike pat))

    -- tags, "all": no wanted tag is missing (relational division)
    and (cardinality(tags) = 0 or coalesce(f ->> 'tag_match', 'all') <> 'all'
         or not exists (
           select 1 from unnest(tags) want(name)
           where not exists (select 1 from public.recipe_tags rt
                             join public.tags t on t.id = rt.tag_id
                             where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
                               and lower(t.name) = want.name)))
    -- tags, "any": at least one wanted tag
    and (cardinality(tags) = 0 or coalesce(f ->> 'tag_match', 'all') <> 'any'
         or exists (select 1 from public.recipe_tags rt
                    join public.tags t on t.id = rt.tag_id
                    where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
                      and lower(t.name) = any (tags)))
    and (cardinality(no_tags) = 0
         or not exists (select 1 from public.recipe_tags rt
                        join public.tags t on t.id = rt.tag_id
                        where rt.user_id = m.user_id and rt.recipe_id = m.recipe_id
                          and lower(t.name) = any (no_tags)))

    -- ingredients: every wanted one appears, no unwanted one appears
    and not exists (
      select 1 from unnest(ingr) want(p)
      where not exists (select 1 from public.recipe_ingredients ri
                        where ri.recipe_id = r.id and ri.name ilike want.p))
    and (cardinality(no_ingr) = 0
         or not exists (select 1 from public.recipe_ingredients ri
                        where ri.recipe_id = r.id and ri.name ilike any (no_ingr)))

    -- my own marks on the recipe
    and (f ->> 'favorite' is null or m.is_favorite = (f ->> 'favorite')::boolean)
    and (f ->> 'made_it'  is null or m.made_it     = (f ->> 'made_it')::boolean)
    and (nullif(trim(f ->> 'from_kitchen_of'), '') is null
         or m.from_kitchen_of ilike public.contains_pattern(trim(f ->> 'from_kitchen_of')))
    and (f ->> 'added_within_days' is null
         or m.saved_at >= now() - make_interval(days => (f ->> 'added_within_days')::numeric::int))

    -- times (a recipe with no time set never matches a range)
    and (f #>> '{prep_minutes,min}'  is null or r.prep_minutes  >= (f #>> '{prep_minutes,min}')::numeric)
    and (f #>> '{prep_minutes,max}'  is null or r.prep_minutes  <= (f #>> '{prep_minutes,max}')::numeric)
    and (f #>> '{cook_minutes,min}'  is null or r.cook_minutes  >= (f #>> '{cook_minutes,min}')::numeric)
    and (f #>> '{cook_minutes,max}'  is null or r.cook_minutes  <= (f #>> '{cook_minutes,max}')::numeric)
    and (f #>> '{total_minutes,min}' is null or r.total_minutes >= (f #>> '{total_minutes,min}')::numeric)
    and (f #>> '{total_minutes,max}' is null or r.total_minutes <= (f #>> '{total_minutes,max}')::numeric)

    -- the recipe itself
    and (vis is null or r.visibility = any (vis))
    and (f ->> 'is_copy' is null or (r.cloned_from_id is not null) = (f ->> 'is_copy')::boolean)
    and (f ->> 'has_source' is null
         or (nullif(trim(r.source_url), '') is not null) = (f ->> 'has_source')::boolean)
    and (f ->> 'has_cover' is null
         or exists (select 1 from public.recipe_images ri
                    where ri.recipe_id = r.id and ri.role = 'cover') = (f ->> 'has_cover')::boolean)
  order by 2 desc, m.saved_at desc;
end;
$$;

-- 4. my_book_recipes -----------------------------------------------------
-- Every (book, recipe) pair for the signed-in user's books, in one call:
--   collection books: the recipes added to them, in their saved order
--   smart books:      search_recipes(book.filter)
-- extra is an optional {"key": filter, ...} object for filters that
-- aren't saved books (the app's built-in sample books); their rows come
-- back with book_key = the key.
create function public.my_book_recipes(extra jsonb default '{}')
returns table (book_key text, recipe_id uuid, pos int)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if extra is null or jsonb_typeof(extra) <> 'object' then
    raise exception 'extra must be a json object of filters' using errcode = '22023';
  end if;

  return query
  select b.id::text, br.recipe_id, br.position
  from public.recipe_books b
  join public.recipe_book_recipes br on br.book_id = b.id
  where b.owner_id = auth.uid() and b.kind = 'collection'

  union all
  select b.id::text, s.recipe_id, (row_number() over (partition by b.id order by s.title_match desc, s.saved_at desc))::int
  from public.recipe_books b
  cross join lateral public.search_recipes(b.filter) s
  where b.owner_id = auth.uid() and b.kind = 'smart'

  union all
  select e.key, s.recipe_id, (row_number() over (partition by e.key order by s.title_match desc, s.saved_at desc))::int
  from jsonb_each(extra) e
  cross join lateral public.search_recipes(e.value) s;
end;
$$;

revoke execute on function public.search_recipes(jsonb), public.my_book_recipes(jsonb) from public, anon;
grant execute on function public.search_recipes(jsonb), public.my_book_recipes(jsonb) to authenticated;

-- 5. Old smart-book filters, then the check constraint -------------------
-- The old shape was {tag, maxMinutes, fromKitchenOf, favorite}. favorite
-- false used to mean "don't care", so only true is kept.
update public.recipe_books
set filter = jsonb_strip_nulls(jsonb_build_object(
      'tags',            case when nullif(trim(filter ->> 'tag'), '') is not null
                              then jsonb_build_array(trim(filter ->> 'tag')) end,
      'total_minutes',   case when jsonb_typeof(filter -> 'maxMinutes') = 'number'
                              then jsonb_build_object('max', filter -> 'maxMinutes') end,
      'from_kitchen_of', case when nullif(trim(filter ->> 'fromKitchenOf'), '') is not null
                              then to_jsonb(trim(filter ->> 'fromKitchenOf')) end,
      'favorite',        case when filter -> 'favorite' = 'true'::jsonb then 'true'::jsonb end))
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
  select b.id, b.name, b.description, i.storage_path, c.n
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

