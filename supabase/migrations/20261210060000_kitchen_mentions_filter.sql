-- "From the kitchen of" rules understand tagged friends.
--
-- from_kitchen_of is stored with mentions as "@[<profile id>]", so a rule
-- like "contains @jamie" or "contains Jamie" never matched a tagged friend.
-- kitchen_matches() matches the plain text as before, and also matches when
-- a tagged person's username or display name contains the value (with or
-- without its leading @).

create function public.kitchen_matches(stored text, val text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select stored is not null and (
    stored ilike public.contains_pattern(val)
    or exists (
      select 1
      from regexp_matches(stored, '@\[([0-9a-fA-F-]{36})\]', 'g') as m(ids)
      join public.profiles p on p.id = m.ids[1]::uuid
      where p.username ilike public.contains_pattern(ltrim(val, '@'))
         or p.display_name ilike public.contains_pattern(ltrim(val, '@'))));
$$;

create or replace function public.recipe_rule_matches(rule jsonb, r public.recipes, m public.recipe_metadata)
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
      public.kitchen_matches(m.from_kitchen_of, trim(rule ->> 'value')) = (rule ->> 'op' = 'contains')
    when 'tags' then
      case rule ->> 'op'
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
