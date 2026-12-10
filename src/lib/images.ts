import { supabase } from './supabase';

/** Private bucket for recipe photos. Files live under "<user id>/". */
export const IMAGE_BUCKET = 'recipe-images';

/** Short-lived URLs for files in the private bucket. */
export async function signedImageUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(IMAGE_BUCKET).createSignedUrls(paths, 60 * 60);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}
