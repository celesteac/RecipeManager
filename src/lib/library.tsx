import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { describeFilter, matchesBookFilter, recipeBooks, type BookFilter } from '@/data/sampleData';
import { useAuth } from './auth';
import { useMyRecipes, type RecipeSummary } from './recipes';
import { supabase } from './supabase';

/**
 * A recipe book as the app shows it. Either one saved in the recipe_books
 * table, or one of the built-in sample books (a saved filter over your recipes).
 */
export type LibraryBook = {
  id: string;
  name: string;
  /** Short description of what's in it, shown on cards after the count. */
  summary: string;
  source: 'saved' | 'sample';
  kind: 'collection' | 'smart';
  /** Smart and sample books: the filter rules. */
  filter: BookFilter;
  /** Collection books: the recipes added to it. */
  memberIds: string[] | null;
  /** How many of your recipes are in it. */
  count: number;
};

type SavedBookRow = {
  id: string;
  name: string;
  description: string | null;
  kind: 'collection' | 'smart';
  filter: BookFilter | null;
  recipe_book_recipes: { recipe_id: string }[];
};

/** The recipes from your collection that belong in a book. */
export function recipesInBook(book: Pick<LibraryBook, 'filter' | 'memberIds'>, recipes: RecipeSummary[]) {
  const members = book.memberIds ? new Set(book.memberIds) : null;
  return recipes.filter((r) => (!members || members.has(r.id)) && matchesBookFilter(r, book.filter));
}

type Library = {
  recipes: RecipeSummary[];
  /** Books to show: your saved books, then sample books that have at least one recipe. */
  books: LibraryBook[];
  /** Any book by id, including sample books with no recipes (so their links still open). */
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
  const [booksLoading, setBooksLoading] = useState(true);
  const [booksError, setBooksError] = useState<string | null>(null);

  const loadBooks = useCallback(async () => {
    if (!user) {
      setSaved([]);
      setBooksLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from('recipe_books')
      .select('id, name, description, kind, filter, recipe_book_recipes(recipe_id)')
      .eq('owner_id', user.id)
      .order('position')
      .order('created_at')
      .returns<SavedBookRow[]>();
    setBooksError(error ? error.message : null);
    setSaved(data ?? []);
    setBooksLoading(false);
  }, [user?.id]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  const allBooks = useMemo(() => {
    const savedBooks: LibraryBook[] = saved.map((b) => {
      const filter = (b.kind === 'smart' ? b.filter : null) ?? {};
      const memberIds = b.kind === 'collection' ? b.recipe_book_recipes.map((r) => r.recipe_id) : null;
      return {
        id: b.id,
        name: b.name,
        summary: b.description || (b.kind === 'collection' ? 'collection' : describeFilter(filter).join(' · ')),
        source: 'saved',
        kind: b.kind,
        filter,
        memberIds,
        count: recipesInBook({ filter, memberIds }, recipes).length,
      };
    });
    const sampleBooks: LibraryBook[] = recipeBooks.map((b) => ({
      id: b.id,
      name: b.name,
      summary: b.filterSummary,
      source: 'sample',
      kind: 'smart',
      filter: b.filter,
      memberIds: null,
      count: recipesInBook({ filter: b.filter, memberIds: null }, recipes).length,
    }));
    return [...savedBooks, ...sampleBooks];
  }, [saved, recipes]);

  const value = useMemo<Library>(
    () => ({
      recipes,
      books: allBooks.filter((b) => b.source === 'saved' || b.count > 0),
      findBook: (id) => allBooks.find((b) => b.id === id),
      loading: recipesLoading || booksLoading,
      error: recipesError ?? booksError,
      reload: async () => {
        await Promise.all([reloadRecipes(), loadBooks()]);
      },
    }),
    [allBooks, recipes, recipesLoading, booksLoading, recipesError, booksError, reloadRecipes, loadBooks],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}
