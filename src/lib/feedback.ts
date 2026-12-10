import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/** Private bucket for pictures attached to feedback. Files live under "<user id>/". */
export const FEEDBACK_BUCKET = 'feedback-images';

export type FeedbackKind = 'bug' | 'feature' | 'idea';

export type FeedbackPicture = { asset: ImagePicker.ImagePickerAsset; previewUrl: string; name: string; size?: number };

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const MAX_BYTES = 5 * 1024 * 1024;

/** Open the photo library (a file chooser on web) and return one picture, or null if cancelled. */
export async function pickFeedbackPicture(): Promise<FeedbackPicture | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  return {
    asset,
    previewUrl: asset.uri,
    name: asset.fileName ?? asset.file?.name ?? 'picture',
    size: asset.fileSize ?? asset.file?.size,
  };
}

/** A readable name for the page a tester came from, like "Recipe book" for /book/<id>. */
export function pageLabel(path: string | undefined): string | null {
  if (!path) return null;
  if (path === '/') return 'Recipes';
  const first = path.split('/')[1] ?? '';
  const labels: Record<string, string> = {
    recipes: 'All recipes',
    recipe: 'A recipe',
    book: 'A recipe book',
    'new-book': 'New recipe book',
    'add-recipe': 'Add recipe',
    filters: 'Filters',
    friends: 'Friends',
    user: 'Someone’s profile',
    profile: 'Your profile',
    settings: 'Settings',
    chat: 'AI chat',
    support: 'Support the app',
  };
  return labels[first] ?? path;
}

/** Save one feedback report, uploading the picture first if there is one. */
export async function submitFeedback(opts: {
  userId: string;
  kind: FeedbackKind;
  message: string;
  page?: string;
  picture?: FeedbackPicture | null;
}): Promise<void> {
  let picturePath: string | null = null;
  if (opts.picture) {
    const { asset } = opts.picture;
    const blob: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    const type = asset.mimeType ?? blob.type ?? 'image/jpeg';
    const ext = EXT[type];
    if (!ext) throw new Error('Use a JPEG, PNG, WebP or GIF picture.');
    if (blob.size > MAX_BYTES) throw new Error('That picture is over 5 MB. Pick a smaller one.');
    picturePath = `${opts.userId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const up = await supabase.storage.from(FEEDBACK_BUCKET).upload(picturePath, await blob.arrayBuffer(), { contentType: type });
    if (up.error) throw new Error(`Picture upload failed: ${up.error.message}`);
  }
  const userAgent = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : `${Platform.OS} app`;
  const { error } = await supabase.from('feedback').insert({
    user_id: opts.userId,
    kind: opts.kind,
    message: opts.message.trim(),
    page: opts.page?.slice(0, 300) ?? null,
    picture_path: picturePath,
    user_agent: userAgent.slice(0, 500),
  });
  if (error) throw new Error(error.message);
}
