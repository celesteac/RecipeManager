import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from './auth';
import { signedImageUrls } from './images';
import { describeFilter, type RecipeFilter } from './recipeFilter';
import { useMyRecipes, type RecipeSummary, type Visibility } from './recipes';
import { supabase } from './supabase';

/** One of the signed-in user's recipe books (a row in recipe_books). */
export type LibraryBook = {
  id: string;
  name: string;
  description: string | null;
  /** Short description of what's in it, shown on cards after the count. */
  summary: string;
  kind: 'collection' | 'smart';
  /** Who can see the book on your profile. */
  visibility: Visibility;
  /** Smart books: the filter. Empty for collections. */
  filter: RecipeFilter;
  /** The recipes in it, in the book's order (worked out by my_book_recipes). */
  memberIds: string[];
  /** How many of your recipes are in it. */
  count: number;
  /** Signed URL of the cover: an uploaded one, or the first recipe's photo if the book uses that. */
  coverUrl: string | null;
  coverFromFirstRecipe: boolean;
  hasUploadedCover: boolean;
};

type SavedBookRow = {
  id: string;
  name: string;
  description: string | null;
  kind: 'collection' | 'smart';
  visibility: Visibility;
  filter: RecipeFilter | null;
  cover_from_first_recipe: boolean;
  images: { storage_path: string } | null;
};

type MemberRow = { book_id: string; recipe_id: string; pos: number };

/** The recipes from your library that are in a book, in the book's order. */
export function recipesInBook(book: Pick<LibraryBook, 'memberIds'>, recipes: RecipeSummary[]) {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  return book.memberIds.map((id) => byId.get(id)).filter((r): r is RecipeSummary => !!r);
}

type Library = {
  recipes: RecipeSummary[];
  /** Your recipe books, in your order. */
  books: LibraryBook[];
  findBook: (id: string) => LibraryBook | undefined;
  /** Your collection books that hold a recipe. */
  collectionsWith: (recipeId: string) => LibraryBook[];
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
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});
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
    // smart books from their filters.
    const [booksRes, membersRes] = await Promise.all([
      supabase
        .from('recipe_books')
        .select('id, name, description, kind, visibility, filter, cover_from_first_recipe, images(storage_path)')
        .eq('owner_id', user.id)
        .order('position')
        .order('created_at')
        .returns<SavedBookRow[]>(),
      supabase.rpc('my_book_recipes'),
    ]);
    const err = booksRes.error ?? membersRes.error;
    setBooksError(err ? err.message : null);
    const rows = booksRes.data ?? [];
    setSaved(rows);
    const byBook: Record<string, string[]> = {};
    for (const m of [...((membersRes.data ?? []) as MemberRow[])].sort((a, b) => a.pos - b.pos)) {
      (byBook[m.book_id] ??= []).push(m.recipe_id);
    }
    setMembers(byBook);
    setCoverUrls(await signedImageUrls(rows.map((b) => b.images?.storage_path).filter((p): p is string => !!p)));
    setBooksLoading(false);
  }, [user?.id]);

  // Reload when your recipes change too: a new tag, favorite or "I made
  // it" can move a recipe in or out of a smart book.
  useEffect(() => {
    if (!recipesLoading) loadBooks();
  }, [loadBooks, recipes, recipesLoading]);

  const books = useMemo(() => {
    const byId = new Map(recipes.map((r) => [r.id, r]));
    return saved.map((b): LibraryBook => {
      const filter = (b.kind === 'smart' ? b.filter : null) ?? {};
      const memberIds = (members[b.id] ?? []).filter((id) => byId.has(id));
      const firstCover = b.cover_from_first_recipe
        ? memberIds.map((id) => byId.get(id)?.coverUrl).find((u) => !!u) ?? null
        : null;
      const kindSummary = b.kind === 'collection' ? '' : describeFilter(filter).join(' · ') || 'every recipe';
      return {
        id: b.id,
        name: b.name,
        description: b.description,
        summary: kindSummary,
        kind: b.kind,
        visibility: b.visibility,
        filter,
        memberIds,
        count: memberIds.length,
        coverUrl: (b.images ? coverUrls[b.images.storage_path] : null) ?? firstCover,
        coverFromFirstRecipe: b.cover_from_first_recipe,
        hasUploadedCover: !!b.images,
      };
    });
  }, [saved, members, recipes, coverUrls]);

  const reload = useCallback(async () => {
    await Promise.all([reloadRecipes(), loadBooks()]);
  }, [reloadRecipes, loadBooks]);

  const value = useMemo<Library>(
    () => ({
      recipes,
      books,
      findBook: (id) => books.find((b) => b.id === id),
      collectionsWith: (recipeId) => books.filter((b) => b.kind === 'collection' && b.memberIds.includes(recipeId)),
      loading: recipesLoading || booksLoading,
      error: recipesError ?? booksError,
      reload,
    }),
    [books, recipes, recipesLoading, booksLoading, recipesError, booksError, reload],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return ctx;
}
