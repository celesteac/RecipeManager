import { supabase } from './supabase';
import type { Visibility } from './recipes';

/** A min/max range in minutes. Either end can be left out. */
export type MinuteRange = { min?: number | null; max?: number | null };

/**
 * A recipe filter, used by the Filters page and saved on smart recipe books.
 * Every rule that is set must match. The database checks the same shape
 * (valid_recipe_filter) and does the matching (search_recipes); see
 * supabase/migrations/20261210050000_recipe_filters.sql.
 */
export type RecipeFilter = {
  /** Search box: recipe name, an ingredient, or a tag contains this. */
  q?: string | null;
  /** Tag names, any case. */
  tags?: string[] | null;
  /** Whether a recipe needs all of `tags` (default) or any one of them. */
  tag_match?: 'all' | 'any' | null;
  exclude_tags?: string[] | null;
  /** Every one of these appears in an ingredient name ("chick" finds "chicken thighs"). */
  ingredients?: string[] | null;
  exclude_ingredients?: string[] | null;
  favorite?: boolean | null;
  made_it?: boolean | null;
  prep_minutes?: MinuteRange | null;
  cook_minutes?: MinuteRange | null;
  total_minutes?: MinuteRange | null;
  /** "From the kitchen of" contains this. */
  from_kitchen_of?: string | null;
  visibility?: Visibility[] | null;
  /** Copied from someone else's recipe. */
  is_copy?: boolean | null;
  has_cover?: boolean | null;
  /** Has an original recipe link. */
  has_source?: boolean | null;
  /** Saved in the last N days. */
  added_within_days?: number | null;
};

const VISIBILITY_LABEL: Record<Visibility, string> = { private: 'private', friends: 'friends', public: 'public' };

function rangeText(label: string, r: MinuteRange | null | undefined): string | null {
  if (!r) return null;
  const { min, max } = r;
  if (min != null && max != null) return `${label} ${min}–${max} min`;
  if (max != null) return `${label} ≤ ${max} min`;
  if (min != null) return `${label} ≥ ${min} min`;
  return null;
}

/** The readable rules of a filter, e.g. ["tag includes dinner", "total time ≤ 30 min"]. */
export function describeFilter(f: RecipeFilter): string[] {
  const rules: string[] = [];
  if (f.q?.trim()) rules.push(`“${f.q.trim()}”`);
  if (f.tags?.length) {
    rules.push(
      f.tags.length === 1
        ? `tag includes ${f.tags[0]}`
        : `${f.tag_match === 'any' ? 'any' : 'all'} of tags ${f.tags.join(', ')}`,
    );
  }
  if (f.exclude_tags?.length) rules.push(`not tagged ${f.exclude_tags.join(', ')}`);
  if (f.ingredients?.length) rules.push(`uses ${f.ingredients.join(', ')}`);
  if (f.exclude_ingredients?.length) rules.push(`without ${f.exclude_ingredients.join(', ')}`);
  if (f.favorite != null) rules.push(f.favorite ? 'is a favorite' : 'not a favorite');
  if (f.made_it != null) rules.push(f.made_it ? 'made it' : 'not made yet');
  for (const r of [
    rangeText('prep', f.prep_minutes),
    rangeText('cook', f.cook_minutes),
    rangeText('total time', f.total_minutes),
  ]) {
    if (r) rules.push(r);
  }
  if (f.from_kitchen_of?.trim()) rules.push(`from the kitchen of ${f.from_kitchen_of.trim()}`);
  if (f.visibility?.length) rules.push(`shared: ${f.visibility.map((v) => VISIBILITY_LABEL[v]).join(' or ')}`);
  if (f.is_copy != null) rules.push(f.is_copy ? 'a copy' : 'not a copy');
  if (f.has_cover != null) rules.push(f.has_cover ? 'has a cover photo' : 'no cover photo');
  if (f.has_source != null) rules.push(f.has_source ? 'has an original link' : 'no original link');
  if (f.added_within_days != null) rules.push(`added in the last ${f.added_within_days} days`);
  return rules;
}

/**
 * Ids of the signed-in user's recipes that match a filter. Name matches
 * come first when there's search text, then newest first.
 */
export async function searchRecipes(filter: RecipeFilter): Promise<{ ids: string[]; error: string | null }> {
  const { data, error } = await supabase.rpc('search_recipes', { f: filter });
  const rows = (data ?? []) as { recipe_id: string }[];
  return { ids: rows.map((r) => r.recipe_id), error: error ? error.message : null };
}
