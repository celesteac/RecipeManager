import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  createdAt: string;
};

export type RecipeBookSummary = { id: string; name: string; recipeCount: number };

type BookRow = { id: string; name: string; recipe_book_recipes: { count: number }[] };

/** The signed-in user's profile row, their recipe books, and their friend count. */
export function useMyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [books, setBooks] = useState<RecipeBookSummary[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [profileRes, booksRes, friendsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, display_name, bio, created_at')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('recipe_books')
        .select('id, name, recipe_book_recipes(count)')
        .eq('owner_id', user.id)
        .order('position')
        .returns<BookRow[]>(),
      supabase
        .from('friendships')
        .select('requester_id', { count: 'exact', head: true })
        .eq('status', 'accepted')
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
    ]);

    const err = profileRes.error ?? booksRes.error ?? friendsRes.error;
    setError(err ? err.message : null);
    if (profileRes.data) {
      const p = profileRes.data;
      setProfile({
        id: p.id,
        username: p.username,
        displayName: p.display_name,
        bio: p.bio,
        createdAt: p.created_at,
      });
    }
    setBooks(
      (booksRes.data ?? []).map((b) => ({
        id: b.id,
        name: b.name,
        recipeCount: b.recipe_book_recipes[0]?.count ?? 0,
      })),
    );
    setFriendCount(friendsRes.count ?? 0);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  /** Save a new display name and bio. Returns an error message, or null on success. */
  const save = useCallback(
    async (displayName: string, bio: string) => {
      if (!user) return 'Not signed in';
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName.trim() || null, bio: bio.trim() || null })
        .eq('id', user.id);
      if (error) return error.message;
      await load();
      return null;
    },
    [user?.id, load],
  );

  return { profile, books, friendCount, loading, error, save };
}

/** A recipe book saved in the database. */
export type SavedBook = {
  id: string;
  name: string;
  description: string | null;
  kind: 'collection' | 'smart';
  /** Smart books: the saved filter rules. */
  filter: Record<string, unknown> | null;
  /** Collection books: the recipes added to it. */
  recipeIds: string[];
};

type SavedBookRow = {
  id: string;
  name: string;
  description: string | null;
  kind: 'collection' | 'smart';
  filter: Record<string, unknown> | null;
  recipe_book_recipes: { recipe_id: string }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Load one of the user's recipe books by id. Skips the request for ids that aren't UUIDs (the sample books). */
export function useSavedBook(id: string | undefined) {
  const [book, setBook] = useState<SavedBook | null>(null);
  const [loading, setLoading] = useState(!!id && UUID.test(id));

  useEffect(() => {
    if (!id || !UUID.test(id)) {
      setBook(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    supabase
      .from('recipe_books')
      .select('id, name, description, kind, filter, recipe_book_recipes(recipe_id)')
      .eq('id', id)
      .maybeSingle<SavedBookRow>()
      .then(({ data }) => {
        setBook(
          data
            ? {
                id: data.id,
                name: data.name,
                description: data.description,
                kind: data.kind,
                filter: data.filter,
                recipeIds: data.recipe_book_recipes.map((r) => r.recipe_id),
              }
            : null,
        );
        setLoading(false);
      });
  }, [id]);

  return { book, loading };
}
