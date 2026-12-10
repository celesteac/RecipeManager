import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { signedImageUrls } from './images';
import { supabase } from './supabase';

/** What a recipe card on the home page needs. */
export type RecipeSummary = {
  id: string;
  title: string;
  totalMinutes: number | null;
  tags: string[];
  favorite: boolean;
  /** Marked "I made it". */
  madeIt: boolean;
  servings: string | null;
  fromKitchenOf: string | null;
  visibility: Visibility;
  ownerId: string;
  /** When the signed-in user saved it (ISO string). */
  savedAt: string;
  /** Signed URL for the cover photo, if it has one. */
  coverUrl: string | null;
};

export type Visibility = 'private' | 'friends' | 'public';

// Row shape returned by the select below. recipe_metadata is the signed-in
// user's link to a recipe (favorite flag, saved time), and recipe_tags hangs
// off it, so one request gets the recipe, its favorite flag and its tags.
type Row = {
  is_favorite: boolean;
  made_it: boolean;
  from_kitchen_of: string | null;
  saved_at: string;
  recipes: {
    id: string;
    title: string;
    total_minutes: number | null;
    servings: string | null;
    visibility: Visibility;
    owner_id: string;
    recipe_images: { role: string; images: { storage_path: string } | null }[];
  } | null;
  recipe_tags: { tags: { name: string } | null }[];
};

/**
 * The signed-in user's saved recipes, newest first.
 * RLS already limits recipe_metadata to the user's own rows; the user_id
 * filter just makes that explicit.
 */
export function useMyRecipes() {
  const { user } = useAuth();
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setRecipes([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('recipe_metadata')
      .select(
        'is_favorite, made_it, from_kitchen_of, saved_at, recipes(id, title, total_minutes, servings, visibility, owner_id, recipe_images(role, images(storage_path))), recipe_tags(tags(name))',
      )
      .eq('user_id', user.id)
      .order('saved_at', { ascending: false })
      .returns<Row[]>();

    if (error) {
      setError(error.message);
    } else {
      setError(null);
      const rows = (data ?? []).filter((row) => row.recipes);
      // One request signs every cover on the page.
      const coverPath = (row: Row) =>
        row.recipes!.recipe_images.find((ri) => ri.role === 'cover')?.images?.storage_path ?? null;
      const urls = await signedImageUrls(
        rows.map(coverPath).filter((p): p is string => !!p),
      );
      setRecipes(
        rows.map((row) => ({
          id: row.recipes!.id,
          title: row.recipes!.title,
          totalMinutes: row.recipes!.total_minutes,
          favorite: row.is_favorite,
          madeIt: row.made_it,
          servings: row.recipes!.servings,
          fromKitchenOf: row.from_kitchen_of,
          visibility: row.recipes!.visibility,
          ownerId: row.recipes!.owner_id,
          savedAt: row.saved_at,
          coverUrl: urls[coverPath(row) ?? ''] ?? null,
          tags: row.recipe_tags.map((rt) => rt.tags?.name).filter((n): n is string => !!n),
        })),
      );
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  return { recipes, loading, error, reload: load };
}
