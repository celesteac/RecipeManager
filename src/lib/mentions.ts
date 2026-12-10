import { useEffect, useState } from 'react';

import { supabase } from './supabase';

/**
 * Mentions in text fields.
 *
 * Stored form:   "@[<profile id>] and Grandma"
 * Editing form:  "@jamie and Grandma"
 * Shown as:      [chip: Jamie] and Grandma
 *
 * Storing the id (not the name) means renaming yourself never breaks a link,
 * and every chip shows the person's current name.
 */

export type MentionProfile = { id: string; username: string; displayName: string | null };

export type Segment = { kind: 'text'; text: string } | { kind: 'mention'; id: string };

const STORED = /@\[([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;
/** A typed @username. The lookbehind keeps emails (a@b.com) from matching. */
const TYPED = /(?<![\w@])@([a-z0-9_]{3,30})\b/gi;

export const USERNAME_RULE = /^[a-z0-9_]{3,30}$/;

/** Split stored text into plain text and mention segments. */
export function parseMentions(text: string | null | undefined): Segment[] {
  if (!text) return [];
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(STORED)) {
    if (m.index! > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    out.push({ kind: 'mention', id: m[1].toLowerCase() });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

export function mentionIds(text: string | null | undefined): string[] {
  return [...new Set(parseMentions(text).flatMap((s) => (s.kind === 'mention' ? [s.id] : [])))];
}

/** Plain-text version for places that can't show chips (search, filters, exports). */
export function mentionsToPlain(text: string | null | undefined, people: Record<string, MentionProfile>): string {
  return parseMentions(text)
    .map((s) => (s.kind === 'text' ? s.text : nameOf(people[s.id])))
    .join('');
}

export function nameOf(p: MentionProfile | undefined) {
  if (!p) return 'someone';
  return p.displayName || `@${p.username}`;
}

// ---------------------------------------------------------------------
// Profile lookups, cached for the session
// ---------------------------------------------------------------------

const cache: Record<string, MentionProfile> = {};
const listeners = new Set<() => void>();

type Row = { id: string; username: string; display_name: string | null };
const toProfile = (r: Row): MentionProfile => ({ id: r.id, username: r.username, displayName: r.display_name });

export async function loadProfiles(ids: string[]): Promise<Record<string, MentionProfile>> {
  const missing = ids.filter((id) => !cache[id]);
  if (missing.length) {
    const { data } = await supabase.from('profiles').select('id, username, display_name').in('id', missing);
    for (const r of (data ?? []) as Row[]) cache[r.id] = toProfile(r);
    listeners.forEach((l) => l());
  }
  return Object.fromEntries(ids.filter((id) => cache[id]).map((id) => [id, cache[id]]));
}

/** Forget cached names (after you rename yourself). */
export function forgetProfile(id: string) {
  delete cache[id];
}

/** The people mentioned in any of these texts, keyed by id. */
export function useMentionProfiles(texts: (string | null | undefined)[]) {
  const key = [...new Set(texts.flatMap((t) => mentionIds(t)))].sort().join(',');
  const [people, setPeople] = useState<Record<string, MentionProfile>>({});
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    let live = true;
    const refresh = () => loadProfiles(ids).then((p) => live && setPeople(p));
    refresh();
    listeners.add(refresh);
    return () => {
      live = false;
      listeners.delete(refresh);
    };
  }, [key]);
  return people;
}

// ---------------------------------------------------------------------
// Converting between stored and editing forms
// ---------------------------------------------------------------------

/** "@[id] and Grandma" -> "@jamie and Grandma" */
export async function toEditable(text: string | null | undefined): Promise<string> {
  if (!text) return '';
  const people = await loadProfiles(mentionIds(text));
  return parseMentions(text)
    .map((s) => (s.kind === 'text' ? s.text : people[s.id] ? `@${people[s.id].username}` : ''))
    .join('');
}

/** Typed usernames found in editing text (lowercased, no @). */
export function typedUsernames(text: string): string[] {
  return [...new Set([...text.matchAll(TYPED)].map((m) => m[1].toLowerCase()))];
}

/** "@jamie and Grandma" -> "@[id] and Grandma". Usernames nobody has stay as plain text. */
export async function toStored(text: string): Promise<string> {
  const names = typedUsernames(text);
  if (!names.length) return text;
  const { data } = await supabase.from('profiles').select('id, username, display_name').in('username', names);
  const byName: Record<string, string> = {};
  for (const r of (data ?? []) as Row[]) {
    cache[r.id] = toProfile(r);
    byName[r.username] = r.id;
  }
  return text.replace(TYPED, (whole, name: string) => {
    const id = byName[name.toLowerCase()];
    return id ? `@[${id}]` : whole;
  });
}

/** Is this username free? (Your own counts as free.) */
export async function usernameAvailable(name: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', { name });
  if (error) throw new Error(error.message);
  return !!data;
}
