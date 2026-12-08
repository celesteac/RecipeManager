import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';

import { IMAGE_BUCKET, signedImageUrls } from './images';
import { formatQuantity } from './recipeDetail';
import type { Visibility } from './recipes';
import { supabase } from './supabase';


/**
 * One row of the ingredient list. A heading row ("Sauce") starts a group:
 * only its `name` is used, and the ingredients after it get it as their
 * recipe_ingredients.section.
 */
export type IngredientDraft = { key: string; heading?: boolean; quantity: string; unit: string; name: string; note: string };

export type CoverDraft =
  /** Already in Storage (an images row exists). */
  | { kind: 'stored'; imageId: string; previewUrl: string | null }
  /** Picked on this device, uploaded on save. */
  | { kind: 'local'; asset: ImagePicker.ImagePickerAsset; previewUrl: string }
  /** From a website import, copied into Storage on save. */
  | { kind: 'remote'; url: string; previewUrl: string };

/** Everything the add/edit form holds. Numbers stay strings while typing. */
export type RecipeDraft = {
  id: string | null;
  title: string;
  description: string;
  fromKitchenOf: string;
  sourceUrl: string;
  prepMinutes: string;
  cookMinutes: string;
  totalMinutes: string;
  servings: string;
  visibility: Visibility;
  materials: string;
  instructions: string;
  notes: string;
  nutrition: Record<string, unknown> | null;
  ingredients: IngredientDraft[];
  tagIds: string[];
  /** Your collection books (recipe_books with kind 'collection') it's in. */
  bookIds: string[];
  cover: CoverDraft | null;
  /** True when the cover changed and save_recipe must update recipe_images. */
  coverChanged: boolean;
};

let keySeq = 0;
export const newKey = () => `ing-${Date.now()}-${keySeq++}`;
export const blankIngredient = (): IngredientDraft => ({ key: newKey(), quantity: '', unit: '', name: '', note: '' });
export const blankHeading = (name = ''): IngredientDraft => ({ ...blankIngredient(), heading: true, name });

type IngredientRow = { section: string | null; quantity: number | null; unit: string | null; name: string; note: string | null };

/** Database rows (each with a section) → form rows with a heading row at each new section. */
function rowsToDraft(rows: IngredientRow[]): IngredientDraft[] {
  const out: IngredientDraft[] = [];
  let section: string | null = null;
  for (const r of rows) {
    if ((r.section ?? null) !== section) {
      section = r.section ?? null;
      if (section) out.push(blankHeading(section));
    }
    out.push({ key: newKey(), quantity: formatQuantity(r.quantity), unit: r.unit ?? '', name: r.name, note: r.note ?? '' });
  }
  return out;
}

/** Form rows → rows for save_recipe, each ingredient tagged with the heading above it. */
function draftToRows(items: IngredientDraft[]): IngredientRow[] {
  const out: IngredientRow[] = [];
  let section: string | null = null;
  for (const i of items) {
    if (i.heading) {
      section = i.name.trim() || null;
      continue;
    }
    if (!i.name.trim()) continue;
    const q = parseQuantity(i.quantity);
    out.push({ section, quantity: q === 'invalid' ? null : q, unit: i.unit, name: i.name, note: i.note });
  }
  return out;
}

export function emptyDraft(fromKitchenOf = ''): RecipeDraft {
  return {
    id: null,
    title: '',
    description: '',
    fromKitchenOf,
    sourceUrl: '',
    prepMinutes: '',
    cookMinutes: '',
    totalMinutes: '',
    servings: '',
    visibility: 'friends',
    materials: '',
    instructions: '',
    notes: '',
    nutrition: null,
    ingredients: [blankIngredient(), blankIngredient(), blankIngredient()],
    tagIds: [],
    bookIds: [],
    cover: null,
    coverChanged: false,
  };
}

// ---------------------------------------------------------------------
// Quantities: "1½", "1 1/2", "1/2", "1.5" → number
// ---------------------------------------------------------------------
const UNICODE: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };

export function parseQuantity(text: string): number | null | 'invalid' {
  const s = text.trim();
  if (!s) return null;
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
  m = s.match(/^(\d*)\s*([½⅓⅔¼¾⅛])$/);
  if (m) return (m[1] ? Number(m[1]) : 0) + UNICODE[m[2]];
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  return 'invalid';
}

function parseMinutes(text: string): number | null | 'invalid' {
  const s = text.trim();
  if (!s) return null;
  return /^\d{1,5}$/.test(s) ? Number(s) : 'invalid';
}

/** Problems that would stop a save, as messages for the user. Empty = OK. */
export function validateDraft(d: RecipeDraft): string[] {
  const errors: string[] = [];
  if (!d.title.trim()) errors.push('Give the recipe a title.');
  for (const [label, v] of [
    ['Prep', d.prepMinutes],
    ['Cook', d.cookMinutes],
    ['Total', d.totalMinutes],
  ] as const) {
    if (parseMinutes(v) === 'invalid') errors.push(`${label} time should be a whole number of minutes.`);
  }
  d.ingredients.filter((ing) => !ing.heading).forEach((ing, i) => {
    if (parseQuantity(ing.quantity) === 'invalid') errors.push(`Ingredient ${i + 1}: “${ing.quantity}” isn’t a quantity like 2, 1/2 or 1½.`);
    if (!ing.name.trim() && (ing.quantity.trim() || ing.unit.trim() || ing.note.trim()))
      errors.push(`Ingredient ${i + 1} needs a name.`);
  });
  return errors;
}

// ---------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------
export type TagOption = { id: string; name: string; custom: boolean };

/** Default tags plus the user's own (RLS hides other people's custom tags). */
export function useTags() {
  const [tags, setTags] = useState<TagOption[]>([]);
  const load = useCallback(async () => {
    const { data } = await supabase.from('tags').select('id, name, owner_id').order('name');
    const rows = (data ?? []) as { id: string; name: string; owner_id: string | null }[];
    const order = ['Breakfast', 'Lunch', 'Dinner', 'Meal Prep', 'Snack', 'Dessert'];
    setTags(
      rows
        .map((t) => ({ id: t.id, name: t.name, custom: t.owner_id != null }))
        .sort((a, b) =>
          a.custom === b.custom
            ? a.custom
              ? a.name.localeCompare(b.name)
              : order.indexOf(a.name) - order.indexOf(b.name)
            : a.custom
              ? 1
              : -1,
        ),
    );
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  /** Create a custom tag, or reuse one with the same name. Returns its id. */
  const createTag = useCallback(
    async (name: string, userId: string) => {
      const clean = name.trim();
      const existing = tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
      if (existing) return existing.id;
      const { data, error } = await supabase.from('tags').insert({ owner_id: userId, name: clean }).select('id').single();
      if (error) throw new Error(error.message);
      await load();
      return data.id as string;
    },
    [tags, load],
  );

  return { tags, createTag };
}

// ---------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------

/** Open the photo library. Returns null if cancelled. */
export async function pickCoverPhoto(): Promise<CoverDraft | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 0.8,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return { kind: 'local', asset, previewUrl: asset.uri };
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Upload a picked photo: the file to Storage, then its images row. Returns the image id. */
async function uploadLocalCover(asset: ImagePicker.ImagePickerAsset, userId: string): Promise<string> {
  const blob: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  const type = asset.mimeType ?? blob.type ?? 'image/jpeg';
  const ext = EXT[type];
  if (!ext) throw new Error('Use a JPEG, PNG, WebP or GIF photo.');
  if (blob.size > 5 * 1024 * 1024) throw new Error('That photo is over 5 MB. Pick a smaller one.');
  const path = `${userId}/${uuid()}.${ext}`;
  const body = await blob.arrayBuffer();
  const up = await supabase.storage.from(IMAGE_BUCKET).upload(path, body, { contentType: type });
  if (up.error) throw new Error(`Photo upload failed: ${up.error.message}`);
  const { data, error } = await supabase
    .from('images')
    .insert({ uploaded_by: userId, storage_path: path, category: 'cover' })
    .select('id')
    .single();
  if (error) {
    await supabase.storage.from(IMAGE_BUCKET).remove([path]);
    throw new Error(error.message);
  }
  return data.id as string;
}

/** Copy an imported recipe's photo into Storage through the import-recipe function. */
async function copyRemoteCover(url: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('import-recipe', { body: { action: 'image', url } });
  if (error) throw new Error(await functionError(error));
  return data.image_id as string;
}

function uuid() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ---------------------------------------------------------------------
// Load, save, delete
// ---------------------------------------------------------------------
type EditRow = {
  id: string;
  owner_id: string;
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
  recipe_ingredients: (IngredientRow & { position: number })[];
  recipe_images: { role: string; images: { id: string; storage_path: string } | null }[];
  recipe_book_recipes: { book_id: string }[];
};

/** A recipe you own, as a form draft. Null if it isn't found or isn't yours. */
export async function loadDraft(id: string, userId: string): Promise<RecipeDraft | null> {
  const [r, m] = await Promise.all([
    supabase
      .from('recipes')
      .select(
        'id, owner_id, title, description, visibility, source_url, prep_minutes, cook_minutes, total_minutes, servings, materials, instructions, notes, nutrition, recipe_ingredients(position, section, quantity, unit, name, note), recipe_images(role, images(id, storage_path)), recipe_book_recipes(book_id)',
      )
      .eq('id', id)
      .maybeSingle<EditRow>(),
    supabase
      .from('recipe_metadata')
      .select('from_kitchen_of, recipe_tags(tag_id)')
      .eq('recipe_id', id)
      .eq('user_id', userId)
      .maybeSingle<{ from_kitchen_of: string | null; recipe_tags: { tag_id: string }[] }>(),
  ]);
  if (r.error) throw new Error(r.error.message);
  const row = r.data;
  if (!row || row.owner_id !== userId) return null;

  const coverImage = row.recipe_images.find((ri) => ri.role === 'cover')?.images ?? null;
  const urls = coverImage ? await signedImageUrls([coverImage.storage_path]) : {};
  const ings = [...row.recipe_ingredients].sort((a, b) => a.position - b.position);
  const str = (n: number | null) => (n == null ? '' : String(n));

  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    fromKitchenOf: m.data?.from_kitchen_of ?? '',
    sourceUrl: row.source_url ?? '',
    prepMinutes: str(row.prep_minutes),
    cookMinutes: str(row.cook_minutes),
    totalMinutes: str(row.total_minutes),
    servings: row.servings ?? '',
    visibility: row.visibility,
    materials: row.materials ?? '',
    instructions: row.instructions ?? '',
    notes: row.notes ?? '',
    nutrition: row.nutrition,
    ingredients: ings.length ? rowsToDraft(ings) : [blankIngredient()],
    tagIds: (m.data?.recipe_tags ?? []).map((t) => t.tag_id),
    bookIds: row.recipe_book_recipes.map((b) => b.book_id),
    cover: coverImage
      ? { kind: 'stored', imageId: coverImage.id, previewUrl: urls[coverImage.storage_path] ?? null }
      : null,
    coverChanged: false,
  };
}

/**
 * Save through the save_recipe() database function, which writes the
 * recipe, its ingredients, your tags and the cover link in one transaction.
 * A new cover photo is uploaded first. Returns the recipe id.
 */
export async function saveDraft(d: RecipeDraft, userId: string): Promise<string> {
  const errors = validateDraft(d);
  if (errors.length) throw new Error(errors[0]);

  let coverImageId: string | null | undefined; // undefined = leave the cover alone
  if (d.coverChanged || !d.id) {
    if (!d.cover) coverImageId = null;
    else if (d.cover.kind === 'stored') coverImageId = d.cover.imageId;
    else if (d.cover.kind === 'local') coverImageId = await uploadLocalCover(d.cover.asset, userId);
    else coverImageId = await copyRemoteCover(d.cover.url);
  }

  const minutes = (v: string) => {
    const n = parseMinutes(v);
    return n === 'invalid' ? null : n;
  };
  const recipe: Record<string, unknown> = {
    id: d.id,
    title: d.title,
    description: d.description,
    visibility: d.visibility,
    source_url: d.sourceUrl,
    prep_minutes: minutes(d.prepMinutes),
    cook_minutes: minutes(d.cookMinutes),
    total_minutes: minutes(d.totalMinutes),
    servings: d.servings,
    materials: d.materials,
    instructions: d.instructions,
    notes: d.notes,
    nutrition: d.nutrition,
  };
  // Left blank on a new recipe, the database trigger fills in your name.
  if (d.id || d.fromKitchenOf.trim()) recipe.from_kitchen_of = d.fromKitchenOf;
  if (coverImageId !== undefined) recipe.cover_image_id = coverImageId;

  const ingredients = draftToRows(d.ingredients);

  const { data, error } = await supabase.rpc('save_recipe', {
    recipe,
    ingredients,
    tag_ids: d.tagIds,
    book_ids: d.bookIds,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/**
 * Delete a recipe you own. ON DELETE CASCADE removes its ingredients,
 * image links, everyone's metadata and tags, shares and book entries.
 * Photo files stay, since copies of the recipe may still use them.
 */
export async function deleteRecipe(id: string) {
  const { error, count } = await supabase.from('recipes').delete({ count: 'exact' }).eq('id', id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error('Recipe not found, or it isn’t yours to delete.');
}

// ---------------------------------------------------------------------
// Import from a website
// ---------------------------------------------------------------------
type ImportResult = {
  recipe: {
    title: string;
    description: string | null;
    prep_minutes: number | null;
    cook_minutes: number | null;
    total_minutes: number | null;
    servings: string | null;
    instructions: string | null;
    nutrition: Record<string, unknown> | null;
    source_url: string;
    image_url: string | null;
  };
  ingredients: IngredientRow[];
};

async function functionError(error: unknown): Promise<string> {
  // FunctionsHttpError keeps the response; our function returns { error }.
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return String(body.error);
    } catch {
      /* fall through */
    }
  }
  return (error as Error).message ?? 'Import failed';
}

/** Read a recipe page through the import-recipe Edge Function and merge it into the draft. */
export async function importFromUrl(url: string, d: RecipeDraft): Promise<{ draft: RecipeDraft; summary: string }> {
  const { data, error } = await supabase.functions.invoke<ImportResult>('import-recipe', { body: { url } });
  if (error) throw new Error(await functionError(error));
  if (!data) throw new Error('Import failed');
  const r = data.recipe;
  const str = (n: number | null) => (n == null ? '' : String(n));
  const ingredients = rowsToDraft(data.ingredients);
  const count = data.ingredients.length;
  const steps = (r.instructions ?? '').split('\n').filter((l) => /^\d+\./.test(l)).length;
  const parts = [
    'the title',
    r.image_url && 'photo',
    (r.prep_minutes || r.cook_minutes || r.total_minutes) && 'times',
    `${count} ingredient${count === 1 ? '' : 's'}`,
    `${steps} step${steps === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return {
    draft: {
      ...d,
      title: r.title,
      description: r.description ?? '',
      sourceUrl: r.source_url,
      prepMinutes: str(r.prep_minutes),
      cookMinutes: str(r.cook_minutes),
      totalMinutes: str(r.total_minutes),
      servings: r.servings ?? '',
      instructions: r.instructions ?? '',
      nutrition: r.nutrition,
      ingredients: ingredients.length ? ingredients : d.ingredients,
      cover: r.image_url ? { kind: 'remote', url: r.image_url, previewUrl: r.image_url } : d.cover,
      coverChanged: r.image_url ? true : d.coverChanged,
    },
    summary: `Imported ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}. Check them below, then save.`,
  };
}

/** Make an empty collection book. Returns its id. */
export async function createCollection(name: string, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from('recipe_books')
    .insert({ owner_id: userId, name: name.trim(), kind: 'collection' })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}
