import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { supabase, supabaseUrl } from './supabase';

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
    'feedback-inbox': 'Feedback inbox',
    'my-feedback': 'Feedback you’ve sent',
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

// ---------------------------------------------------------------------
// Feedback inbox (admin only; the database enforces it with is_admin()).
// ---------------------------------------------------------------------

export const KIND_LABEL: Record<FeedbackKind, string> = {
  bug: 'Bug or problem',
  feature: 'Existing feature',
  idea: 'Feature idea',
};

export type FeedbackReport = {
  id: string;
  kind: FeedbackKind;
  message: string;
  page: string | null;
  device: string;
  picturePath: string | null;
  createdAt: string;
  doneAt: string | null;
  name: string;
  username: string | null;
};

/** "Chrome on Mac" from a browser's user agent string. */
export function deviceLabel(ua: string | null): string {
  if (!ua) return 'Unknown device';
  if (/^(ios|android) app$/.test(ua)) return ua.startsWith('ios') ? 'iPhone app' : 'Android app';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua) || /CriOS\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /iPhone|iPad/.test(ua)
    ? /iPad/.test(ua) ? 'iPad' : 'iPhone'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'unknown system';
  return `${browser} on ${os}`;
}

/** True only for the confirmed happyrecipes.support@gmail.com account. */
export async function checkIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  return !error && data === true;
}

type ReportRow = {
  id: string;
  kind: FeedbackKind;
  message: string;
  page: string | null;
  user_agent: string | null;
  picture_path: string | null;
  created_at: string;
  done_at: string | null;
  profiles: { display_name: string | null; username: string | null } | null;
};

export async function loadAllFeedback(): Promise<FeedbackReport[]> {
  const { data, error } = await supabase
    .from('feedback')
    .select('id, kind, message, page, user_agent, picture_path, created_at, done_at, profiles(display_name, username)')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ReportRow[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    message: r.message,
    page: r.page,
    device: deviceLabel(r.user_agent),
    picturePath: r.picture_path,
    createdAt: r.created_at,
    doneAt: r.done_at,
    name: r.profiles?.display_name || r.profiles?.username || 'Someone',
    username: r.profiles?.username ?? null,
  }));
}

export async function setFeedbackDone(id: string, done: boolean): Promise<void> {
  const { error } = await supabase
    .from('feedback')
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

/** Short-lived links to feedback pictures. */
export async function feedbackPictureUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from(FEEDBACK_BUCKET).createSignedUrls(paths, 60 * 60);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}

/** The Google Sheets formula for the live sheet. `renew` replaces the key, so old links stop working. */
export async function sheetFormula(renew = false): Promise<string> {
  const { data, error } = await supabase.rpc('feedback_sheet_key', { renew });
  if (error) throw new Error(error.message);
  return `=IMPORTDATA("${supabaseUrl}/functions/v1/feedback-csv?key=${data as string}")`;
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

/** Web only: download reports as an .xlsx spreadsheet. Text only, no pictures. */
export async function downloadFeedbackSpreadsheet(reports: FeedbackReport[]): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/universal-single-thread');
  const header = ['Date', 'Type', 'Message', 'Name', 'Username', 'Page', 'Device', 'Has picture', 'Done'].map((value) => ({
    value,
    fontWeight: 'bold' as const,
  }));
  const rows = reports.map((r) => [
    { value: new Date(r.createdAt), type: Date, format: 'yyyy-mm-dd hh:mm' },
    { value: KIND_LABEL[r.kind] },
    { value: r.message, wrap: true },
    { value: r.name },
    { value: r.username ? `@${r.username}` : '' },
    { value: pageLabel(r.page ?? undefined) ?? '' },
    { value: r.device },
    { value: r.picturePath ? 'Yes' : 'No' },
    { value: r.doneAt ? 'Yes' : 'No' },
  ]);
  const blob = await writeExcelFile([header, ...rows], {
    sheet: 'Feedback',
    columns: [{ width: 17 }, { width: 17 }, { width: 70 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 20 }, { width: 11 }, { width: 8 }],
    stickyRowsCount: 1,
  }).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `happy-recipes-feedback-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Reports you sent yourself (even for the admin, who can read everyone's). */
export async function loadMyFeedback(userId: string): Promise<FeedbackReport[]> {
  const { data, error } = await supabase
    .from('feedback')
    .select('id, kind, message, page, user_agent, picture_path, created_at, done_at, profiles(display_name, username)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ReportRow[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    message: r.message,
    page: r.page,
    device: deviceLabel(r.user_agent),
    picturePath: r.picture_path,
    createdAt: r.created_at,
    doneAt: r.done_at,
    name: r.profiles?.display_name || r.profiles?.username || 'You',
    username: r.profiles?.username ?? null,
  }));
}

/** How many reports you've sent, for the "Feedback you've sent" button. */
export async function countMyFeedback(userId: string): Promise<number> {
  const { count } = await supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  return count ?? 0;
}
