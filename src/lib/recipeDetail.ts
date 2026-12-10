import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import type { Visibility } from './recipes';
import { signedImageUrls } from './images';
import { supabase } from './supabase';

export type Ingredient = {
  /** Subheading this ingredient sits under, e.g. "Sauce". Null = no group. */
  section?: string | null;
  quantity: number | null;
  unit: string | null;
  name: string;
  note: string | null;
};

/** Everything the single recipe page shows. */
export type RecipeDetail = {
  id: string;
  title: string;
  description: string | null;
  visibility: Visibility;
  sourceUrl: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  servings: string | null;
  materials: string | null;
  instructions: string | null;
  notes: string | null;
  nutrition: Record<string, unknown> | null;
  ownerId: string;
  ownerName: string | null;
  ingredients: Ingredient[];
  /** Signed URL for the cover photo, if it has one. */
  coverUrl: string | null;
  /** The signed-in user's own metadata. Null when the recipe isn't in their collection. */
  mine: { favorite: boolean; madeIt: boolean; fromKitchenOf: string | null; tags: string[] } | null;
};

type RecipeRow = {
  id: string;
  title: string;
  description: string | null;
  visibility: Visibility;
  source_url: string | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  total_minutes: number | null;
  servings: string | null;
  materials: string | null;
  instructions: string | null;
  notes: string | null;
  nutrition: Record<string, unknown> | null;
  owner_id: string;
  profiles: { display_name: string | null } | null;
  recipe_ingredients: (Ingredient & { position: number })[];
  recipe_images: { role: string; images: { storage_path: string } | null }[];
};

type MetaRow = {
  is_favorite: boolean;
  made_it: boolean;
  from_kitchen_of: string | null;
  recipe_tags: { tags: { name: string } | null }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One recipe with its ingredients, owner name, and the signed-in user's
 * favorite flag and tags. RLS decides whether the user may see it
 * (owner, public, friends-only for friends, or shared directly).
 */
export function useRecipe(id: string | undefined) {
  const { user } = useAuth();
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id || !UUID.test(id) || !user) {
      setRecipe(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const [recipeRes, metaRes] = await Promise.all([
      supabase
        .from('recipes')
        .select(
          'id, title, description, visibility, source_url, prep_minutes, cook_minutes, total_minutes, servings, materials, instructions, notes, nutrition, owner_id, profiles!recipes_owner_id_fkey(display_name), recipe_ingredients(position, section, quantity, unit, name, note), recipe_images(role, images(storage_path))',
        )
        .eq('id', id)
        .maybeSingle<RecipeRow>(),
      supabase
        .from('recipe_metadata')
        .select('is_favorite, made_it, from_kitchen_of, recipe_tags(tags(name))')
        .eq('recipe_id', id)
        .eq('user_id', user.id)
        .maybeSingle<MetaRow>(),
    ]);

    const err = recipeRes.error ?? metaRes.error;
    if (err) {
      setError(err.message);
      setRecipe(null);
    } else if (!recipeRes.data) {
      setError(null);
      setRecipe(null);
    } else {
      const r = recipeRes.data;
      const m = metaRes.data;
      const coverPath = r.recipe_images.find((ri) => ri.role === 'cover')?.images?.storage_path;
      const coverUrl = coverPath ? (await signedImageUrls([coverPath]))[coverPath] ?? null : null;
      setError(null);
      setRecipe({
        id: r.id,
        title: r.title,
        description: r.description,
        visibility: r.visibility,
        sourceUrl: r.source_url,
        prepMinutes: r.prep_minutes,
        cookMinutes: r.cook_minutes,
        totalMinutes: r.total_minutes,
        servings: r.servings,
        materials: r.materials,
        instructions: r.instructions,
        notes: r.notes,
        nutrition: r.nutrition,
        ownerId: r.owner_id,
        ownerName: r.profiles?.display_name ?? null,
        ingredients: [...r.recipe_ingredients]
          .sort((a, b) => a.position - b.position)
          .map(({ section, quantity, unit, name, note }) => ({ section, quantity, unit, name, note })),
        coverUrl,
        mine: m
          ? {
              favorite: m.is_favorite,
              madeIt: !!m.made_it,
              fromKitchenOf: m.from_kitchen_of,
              tags: m.recipe_tags.map((rt) => rt.tags?.name).filter((n): n is string => !!n),
            }
          : null,
      });
    }
    setLoading(false);
  }, [id, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  /** Flip the favorite flag. Optimistic: the heart changes right away and reverts on error. */
  const toggleFavorite = useCallback(async () => {
    if (!recipe?.mine || !user) return;
    const next = !recipe.mine.favorite;
    setRecipe({ ...recipe, mine: { ...recipe.mine, favorite: next } });
    const { error } = await supabase
      .from('recipe_metadata')
      .update({ is_favorite: next })
      .eq('recipe_id', recipe.id)
      .eq('user_id', user.id);
    if (error) {
      setRecipe({ ...recipe, mine: { ...recipe.mine, favorite: !next } });
      setError(error.message);
    }
  }, [recipe, user?.id]);

  /** Flip "I made it". Only a yes/no on your own recipe: no dates or counts are kept. Optimistic like the heart. */
  const toggleMadeIt = useCallback(async () => {
    if (!recipe?.mine || !user) return;
    const next = !recipe.mine.madeIt;
    setRecipe({ ...recipe, mine: { ...recipe.mine, madeIt: next } });
    const { error } = await supabase
      .from('recipe_metadata')
      .update({ made_it: next })
      .eq('recipe_id', recipe.id)
      .eq('user_id', user.id);
    if (error) {
      setRecipe({ ...recipe, mine: { ...recipe.mine, madeIt: !next } });
      setError(error.message);
    }
  }, [recipe, user?.id]);

  return { recipe, loading, error, reload: load, toggleFavorite, toggleMadeIt };
}

/** Copy someone else's recipe into your account. Returns the new recipe id. */
export async function cloneRecipe(id: string) {
  const { data, error } = await supabase.rpc('clone_recipe', { source_recipe_id: id });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Split markdown instructions into steps: one per line, list markers removed. */
export function instructionSteps(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
    .filter(Boolean);
}

const FRACTIONS: [number, string][] = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
];

/** 1.5 → "1½", 0.333 → "⅓", 2 → "2". */
export function formatQuantity(q: number | null) {
  if (q == null) return '';
  const whole = Math.floor(q);
  const frac = q - whole;
  if (frac < 0.01) return String(whole);
  const match = FRACTIONS.find(([v]) => Math.abs(v - frac) < 0.02);
  if (!match) return String(Math.round(q * 100) / 100);
  return whole ? `${whole}${match[1]}` : match[1];
}

export function formatIngredient(i: Ingredient) {
  return [formatQuantity(i.quantity), i.unit, i.name].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}
