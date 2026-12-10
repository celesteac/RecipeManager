-- =====================================================================
-- "I made it" on the recipe page.
-- A yes/no per user and recipe, kept on recipe_metadata next to
-- is_favorite. No dates or counts are stored, so there are no stats.
-- The existing "recipe_metadata: update own" policy already lets a user
-- flip it on their own rows only.
-- =====================================================================

alter table public.recipe_metadata
  add column if not exists made_it boolean not null default false;
