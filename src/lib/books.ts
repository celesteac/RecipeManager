// Making and changing recipe books. Each function throws an Error with a
// readable message; callers reload the library afterwards.
import type { ImagePickerAsset } from 'expo-image-picker';

import { uploadPhoto } from './recipeForm';
import type { RecipeFilter } from './recipeFilter';
import type { Visibility } from './recipes';
import { cleanFilter } from './recipeFilter';
import { supabase } from './supabase';

export type CoverChoice = { kind: 'first' } | { kind: 'upload'; asset: ImagePickerAsset } | { kind: 'blank' };

/** Make a book. A collection can start with some recipes. Returns the new book's id. */
export async function createBook(
  opts: {
    name: string;
    description?: string;
    kind: 'collection' | 'smart';
    filter?: RecipeFilter;
    cover?: CoverChoice;
    recipeIds?: string[];
  },
  userId: string,
): Promise<string> {
  const name = opts.name.trim();
  if (!name) throw new Error('Give the book a name.');
  let coverImageId: string | null = null;
  if (opts.cover?.kind === 'upload') coverImageId = await uploadPhoto(opts.cover.asset, userId);
  const book = {
    name,
    description: opts.description?.trim() || null,
    kind: opts.kind,
    filter: opts.kind === 'smart' ? cleanFilter(opts.filter ?? {}) : null,
    cover_image_id: coverImageId,
    cover_from_first_recipe: opts.cover?.kind === 'first',
  };
  const { data, error } = await supabase.rpc('create_book', {
    book,
    recipe_ids: opts.kind === 'collection' ? opts.recipeIds ?? [] : [],
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Rename a book, or change its description or a smart book's filter. */
export async function updateBook(id: string, changes: { name?: string; description?: string | null; filter?: RecipeFilter; visibility?: Visibility }) {
  const row: Record<string, unknown> = {};
  if (changes.name !== undefined) {
    if (!changes.name.trim()) throw new Error('Give the book a name.');
    row.name = changes.name.trim();
  }
  if (changes.description !== undefined) row.description = changes.description?.trim() || null;
  if (changes.filter !== undefined) row.filter = cleanFilter(changes.filter);
  if (changes.visibility !== undefined) row.visibility = changes.visibility;
  const { error } = await supabase.from('recipe_books').update(row).eq('id', id);
  if (error) throw new Error(error.message);
}

/** Delete a book. Its recipes stay in your library. */
export async function deleteBook(id: string) {
  const { error } = await supabase.from('recipe_books').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Add a recipe to the end of a collection. */
export async function addToCollection(bookId: string, recipeId: string, position: number) {
  const { error } = await supabase.from('recipe_book_recipes').insert({ book_id: bookId, recipe_id: recipeId, position });
  if (error) throw new Error(error.message);
}

/** Take a recipe out of a collection (the recipe itself stays). */
export async function removeFromCollection(bookId: string, recipeId: string) {
  const { error } = await supabase.from('recipe_book_recipes').delete().eq('book_id', bookId).eq('recipe_id', recipeId);
  if (error) throw new Error(error.message);
}

/** Save a collection's new order. */
export async function reorderCollection(bookId: string, recipeIds: string[]) {
  const { error } = await supabase.rpc('reorder_book', { book: bookId, recipe_ids: recipeIds });
  if (error) throw new Error(error.message);
}
