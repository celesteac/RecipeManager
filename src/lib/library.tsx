import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import { describeFilter, type RecipeFilter } from './recipeFilter';
import { useMyRecipes, type RecipeSummary, type Visibility } from './recipes';
import { supabase } from './supabase';

/** One of the signed-in user's recipe books (a row in recipe_books). */
export type LibraryBook = {
  id: string;
  name: string;
  /** Short description of what's in it, shown on cards after the count. */
  summary: string;
  kind: 'collection' | 'smart';
  /** Who can see the book on your profile. */
  visibility: Visibility;
  /** Smart books: the filter rules. Empty for collections. */
  filter: RecipeFilter;
  /** The recipes in it, worked out by the database (my_book_recipes). */
  memberIds: string[];
  /** How many of your recipes are in it. */
  count: number;
};

type SavedBookRow = {
  id: string;
  name: string;
  description: string | null;
  kind: 'collection' | 'smart';
  visibility: Visibility;
  filter: RecipeFilter | null;
};

type MemberRow = { book_key: string; recipe_id: string; pos: number };

/** The recipes from your library that are in a book, newest first. */
export function recipesInBook(book: Pick<LibraryBook, 'memberIds'>, recipes: RecipeSummary[]) {
  const members = new Set(book.memberIds);
  return recipes.filter((r) => members.has(r.id));
}

type Library = {
  recipes: RecipeSummary[];
  /** Your recipe books, in your order. */
  books: LibraryBook[];
  findBook: (id: string) => LibraryBook | undefined;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

const LibraryContext = createContext<Library | null>(null);

/**
 * Loads the signed-in user's recipes and recipe books once for the whole app,
 * so the sidebar, home page, book pages and profile all agree on the counts.
 */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { recipes, loading: recipesLoading, error: recipesError, reload: reloadRecipes } = useMyRecipes();
  const [saved, setSaved] = useState<SavedBookRow[]>([]);
  const [members, setMembers] = useState<Record<string, string[]>>({});
  const [booksLoading, setBooksLoading] = useState(true);
  const [booksError, setBooksError] = useState<string | null>(null);

  const loadBooks = useCallback(async () => {
    if (!user) {
      setSaved([]);
      setMembers({});
      setBooksLoading(false);
      return;
    }
    // The books, and which recipes are in each one. The database works out
    // smart books from their filters, so both come back in two requests.
    const [booksRes, membersRes] = await Promise.all([
      supabase
        .from('recipe_books')
        .select('id, name, description, kind, visibility, filter')
        .eq('owner_id', user.id)
        .order('position')
        .order('created_at')
        .returns<SavedBookRow[]>(),
      supabase.rpc('my_book_recipes'),
    ]);
    const err = booksRes.error ?? membersRes.error;
    setBooksError(err ? err.message : null);
    setSaved(booksRes.data ?? []);
    const byBook: Record<string, string[]> = {};
    for (const m of [...((membersRes.data ?? []) as MemberRow[])].sort((a, b) => a.pos - b.pos)) {
      (byBook[m.book_key] ??= []).push(m.recipe_id);
    }
    setMembers(byBook);
    setBooksLoading(false);
  }, [user?.id]);

  // Reload when your recipes change too: a new tag, favorite or "I made
  // it" can move a recipe in or out of a smart book.
  useEffect(() => {
    if (!recipesLoading) loadBooks();
  }, [loadBooks, recipes, recipesLoading]);

  const books = useMemo(
    () =>
      saved.map((b): LibraryBook => {
        const filter = (b.kind === 'smart' ? b.filter : null) ?? {};
        const memberIds = members[b.id] ?? [];
        return {
          id: b.id,
          name: b.name,
          summary:
            b.description || (b.kind === 'collection' ? 'collection' : describeFilter(filter).join(' · ') || 'every recipe'),
          kind: b.kind,
          visibility: b.visibility,
          filter,
          memberIds,
          count: recipesInBook({ memberIds }, recipes).length,
        };
      }),
    [saved, members, recipes],
  );

  const value = useMemo<Library>(
    () => ({
      recipes,
      books,
      findBook: (id) => books.find((b) => b.id === id),
      loading: recipesLoading || booksLoading,
      error: recipesError ?? booksError,
      reload: async () => {
        await Promise.all([reloadRecipes(), loadBooks()]);
      },
    }),
    [books, recipes, recipesLoading, booksLoading, recipesError, booksError, reloadRecipes, loadBooks],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}
