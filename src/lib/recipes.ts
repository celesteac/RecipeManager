import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

/** What a recipe card on the home page needs. */
export type RecipeSummary = {
  id: string;
  title: string;
  totalMinutes: number | null;
  tags: string[];
  favorite: boolean;
};

// Row shape returned by the select below. recipe_metadata is the signed-in
// user's link to a recipe (favorite flag, saved time), and recipe_tags hangs
// off it, so one request gets the recipe, its favorite flag and its tags.
type Row = {
  is_favorite: boolean;
  recipes: { id: string; title: string; total_minutes: number | null } | null;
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
      .select('is_favorite, recipes(id, title, total_minutes), recipe_tags(tags(name))')
      .eq('user_id', user.id)
      .order('saved_at', { ascending: false })
      .returns<Row[]>();

    if (error) {
      setError(error.message);
    } else {
      setError(null);
      setRecipes(
        (data ?? [])
          .filter((row) => row.recipes)
          .map((row) => ({
            id: row.recipes!.id,
            title: row.recipes!.title,
            totalMinutes: row.recipes!.total_minutes,
            favorite: row.is_favorite,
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
