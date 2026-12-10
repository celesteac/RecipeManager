import { useEffect, useRef, useState } from 'react';

import type { Visibility } from './recipes';
import { supabase } from './supabase';

/**
 * A recipe filter, used by the search box, the Filters page and smart
 * recipe books. The database checks the same shape (valid_recipe_filter)
 * and does the matching (search_recipes); see
 * supabase/migrations/20261210050000_recipe_filters.sql.
 */
export type RecipeFilter = {
  /** Search box: recipe name, an ingredient or a tag contains this. Always has to match. */
  q?: string | null;
  /** Whether every rule must match (default) or one is enough. */
  match?: 'all' | 'any' | null;
  rules?: Rule[] | null;
};

export type RuleField =
  | 'tags'
  | 'ingredient'
  | 'title'
  | 'total_minutes'
  | 'prep_minutes'
  | 'cook_minutes'
  | 'servings'
  | 'favorite'
  | 'made_it'
  | 'from_kitchen_of'
  | 'owner'
  | 'sharing'
  | 'date_added';

export type Rule =
  | { field: 'tags'; op: 'all' | 'any' | 'none'; value: string[] }
  | { field: 'ingredient' | 'title' | 'from_kitchen_of'; op: 'contains' | 'not_contains'; value: string }
  | { field: 'total_minutes' | 'prep_minutes' | 'cook_minutes' | 'servings'; op: 'at_most' | 'at_least'; value: number }
  | { field: 'favorite' | 'made_it'; op: 'is'; value: boolean }
  | { field: 'owner'; op: 'is'; value: 'original' | 'copy' }
  | { field: 'sharing'; op: 'is'; value: Visibility[] }
  | { field: 'date_added'; op: 'within_days' | 'older_than_days'; value: number };

/** What kind of value a field takes, for the rule editor. */
export type ValueKind = 'tags' | 'text' | 'minutes' | 'number' | 'yesno' | 'owner' | 'sharing' | 'days';

type FieldInfo = {
  label: string;
  kind: ValueKind;
  ops: { op: string; label: string }[];
  /** A new rule's starting value. */
  start: Rule;
};

const atMostLeast = [
  { op: 'at_most', label: 'is at most' },
  { op: 'at_least', label: 'is at least' },
];

/** Every field a rule can use, in the order of the "Add a rule for" chips. */
export const FIELDS: Record<RuleField, FieldInfo> = {
  tags: {
    label: 'Tags',
    kind: 'tags',
    ops: [
      { op: 'all', label: 'include all of' },
      { op: 'any', label: 'include any of' },
      { op: 'none', label: 'include none of' },
    ],
    start: { field: 'tags', op: 'all', value: [] },
  },
  ingredient: {
    label: 'Ingredient',
    kind: 'text',
    ops: [
      { op: 'contains', label: 'includes' },
      { op: 'not_contains', label: 'doesn’t include' },
    ],
    start: { field: 'ingredient', op: 'contains', value: '' },
  },
  title: {
    label: 'Title',
    kind: 'text',
    ops: [
      { op: 'contains', label: 'contains' },
      { op: 'not_contains', label: 'doesn’t contain' },
    ],
    start: { field: 'title', op: 'contains', value: '' },
  },
  total_minutes: { label: 'Total time', kind: 'minutes', ops: atMostLeast, start: { field: 'total_minutes', op: 'at_most', value: 30 } },
  prep_minutes: { label: 'Prep time', kind: 'minutes', ops: atMostLeast, start: { field: 'prep_minutes', op: 'at_most', value: 15 } },
  cook_minutes: { label: 'Cook time', kind: 'minutes', ops: atMostLeast, start: { field: 'cook_minutes', op: 'at_most', value: 30 } },
  servings: { label: 'Servings', kind: 'number', ops: atMostLeast, start: { field: 'servings', op: 'at_least', value: 4 } },
  favorite: { label: 'Favorite', kind: 'yesno', ops: [{ op: 'is', label: 'is' }], start: { field: 'favorite', op: 'is', value: true } },
  made_it: { label: 'Made it', kind: 'yesno', ops: [{ op: 'is', label: 'is' }], start: { field: 'made_it', op: 'is', value: false } },
  from_kitchen_of: {
    label: 'From the kitchen of',
    kind: 'text',
    ops: [
      { op: 'contains', label: 'contains' },
      { op: 'not_contains', label: 'doesn’t contain' },
    ],
    start: { field: 'from_kitchen_of', op: 'contains', value: '' },
  },
  owner: { label: 'Owner', kind: 'owner', ops: [{ op: 'is', label: 'is' }], start: { field: 'owner', op: 'is', value: 'copy' } },
  sharing: {
    label: 'Sharing',
    kind: 'sharing',
    ops: [{ op: 'is', label: 'is any of' }],
    start: { field: 'sharing', op: 'is', value: ['private'] },
  },
  date_added: {
    label: 'Date added',
    kind: 'days',
    ops: [
      { op: 'within_days', label: 'is in the last' },
      { op: 'older_than_days', label: 'is more than' },
    ],
    start: { field: 'date_added', op: 'within_days', value: 30 },
  },
};

export const FIELD_ORDER = Object.keys(FIELDS) as RuleField[];

/** Minutes as "45 min" or "1 hr 30 min". */
export function formatMinutes(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} hr ${rest} min` : `${h} hr`;
}

const VIS: Record<Visibility, string> = { private: 'Private', friends: 'Friends', public: 'Public' };

/** Is a rule filled in enough to send? (An empty tag list or blank text isn't.) */
export function ruleIsComplete(r: Rule) {
  if (Array.isArray(r.value)) return r.value.length > 0;
  if (typeof r.value === 'string') return r.value.trim() !== '';
  if (typeof r.value === 'number') return Number.isFinite(r.value) && r.value >= 0;
  return true;
}

/** The filter with half-filled rules left out, ready for the database. */
export function cleanFilter(f: RecipeFilter): RecipeFilter {
  const out: RecipeFilter = {};
  if (f.q?.trim()) out.q = f.q.trim();
  const rules = (f.rules ?? []).filter(ruleIsComplete);
  if (rules.length) {
    out.match = f.match ?? 'all';
    out.rules = rules;
  }
  return out;
}

/** One rule in words, e.g. "total time ≤ 30 min" or "tags include all of dinner, chicken". */
export function describeRule(r: Rule): string {
  switch (r.field) {
    case 'tags':
      if (r.value.length === 1 && r.op === 'all') return `tag includes ${r.value[0]}`;
      return `tags include ${r.op === 'all' ? 'all' : r.op === 'any' ? 'any' : 'none'} of ${r.value.join(', ')}`;
    case 'ingredient':
      return r.op === 'contains' ? `uses ${r.value}` : `without ${r.value}`;
    case 'title':
      return `title ${r.op === 'contains' ? 'contains' : 'doesn’t contain'} “${r.value}”`;
    case 'from_kitchen_of':
      return `from the kitchen of ${r.op === 'contains' ? '' : 'not '}${r.value}`;
    case 'total_minutes':
    case 'prep_minutes':
    case 'cook_minutes': {
      const name = r.field === 'total_minutes' ? 'total time' : r.field === 'prep_minutes' ? 'prep' : 'cook';
      return `${name} ${r.op === 'at_most' ? '≤' : '≥'} ${formatMinutes(r.value)}`;
    }
    case 'servings':
      return `serves ${r.op === 'at_most' ? 'at most' : 'at least'} ${r.value}`;
    case 'favorite':
      return r.value ? 'favorite' : 'not a favorite';
    case 'made_it':
      return r.value ? 'made it' : 'not made yet';
    case 'owner':
      return r.value === 'copy' ? 'a copy' : 'my own recipe';
    case 'sharing':
      return `sharing: ${r.value.map((v) => VIS[v]).join(' or ')}`;
    case 'date_added':
      return r.op === 'within_days' ? `added in the last ${r.value} days` : `added more than ${r.value} days ago`;
  }
}

/** The readable rules of a filter, for book cards and the book page's filter bar. */
export function describeFilter(f: RecipeFilter): string[] {
  const out: string[] = [];
  if (f.q?.trim()) out.push(`“${f.q.trim()}”`);
  for (const r of f.rules ?? []) if (ruleIsComplete(r)) out.push(describeRule(r));
  return out;
}

export type SearchHit = {
  id: string;
  /** What the search text matched, when there is search text. */
  matchKind: 'title' | 'ingredient' | 'tag' | null;
  matchText: string | null;
};

/** The signed-in user's recipes that match a filter: best match first, then newest. */
export async function searchRecipes(filter: RecipeFilter): Promise<{ hits: SearchHit[]; error: string | null }> {
  const { data, error } = await supabase.rpc('search_recipes', { f: cleanFilter(filter) });
  const rows = (data ?? []) as { recipe_id: string; match_kind: SearchHit['matchKind']; match_text: string | null }[];
  return {
    hits: rows.map((r) => ({ id: r.recipe_id, matchKind: r.match_kind, matchText: r.match_text })),
    error: error ? error.message : null,
  };
}

/**
 * Live search results for a filter, refreshed a moment after it stops
 * changing. `hits` is null while there's nothing to search for (an empty
 * filter), so callers can show every recipe instead. Pass `version` to
 * search again when recipes change.
 */
export function useRecipeSearch(filter: RecipeFilter, version: unknown = 0, delay = 250) {
  const key = JSON.stringify(cleanFilter(filter));
  const empty = key === '{}';
  const [state, setState] = useState<{ key: string; hits: SearchHit[]; error: string | null } | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (empty) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const { hits, error } = await searchRecipes(JSON.parse(key));
      if (mine === seq.current) setState({ key, hits, error });
    }, delay);
    return () => clearTimeout(t);
  }, [key, empty, version, delay]);

  if (empty) return { hits: null, loading: false, error: null };
  const current = state?.key === key ? state : null;
  return { hits: current?.hits ?? state?.hits ?? [], loading: !current, error: current?.error ?? null };
}

/** "Matches: Ingredient: chicken broth" for a search result card. */
export function matchLabel(h: SearchHit | undefined) {
  if (!h?.matchKind) return null;
  if (h.matchKind === 'title') return 'Matches: Title';
  return `Matches: ${h.matchKind === 'ingredient' ? 'Ingredient' : 'Tag'}: ${h.matchText}`;
}
