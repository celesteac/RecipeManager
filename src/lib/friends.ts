import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { signedImageUrls } from './images';
import { supabase } from './supabase';

/**
 * How someone relates to the signed-in user.
 * friend:   accepted, either direction
 * outgoing: I asked them, still waiting
 * incoming: they asked me, waiting on my accept or decline
 * none:     nothing yet
 */
export type Relationship = 'friend' | 'outgoing' | 'incoming' | 'none';

export type Person = {
  id: string;
  username: string | null;
  displayName: string | null;
  /** Object name in the recipe-images bucket; sign it with signedImageUrls(). */
  avatarPath: string | null;
  relationship: Relationship;
  /** Friends we have in common (search results only). */
  mutualFriends?: number;
};

export type FriendRow = Person & {
  /** When they became friends, or when the request was sent. */
  since: string;
  /** How many of their recipes I can open. */
  recipeCount: number;
};

type PersonRow = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
  relationship: Relationship;
  mutual_friends?: number;
};

function toPerson(r: PersonRow): Person {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_path,
    relationship: r.relationship,
    mutualFriends: r.mutual_friends,
  };
}

/** Find people by username or display name (partial, case-insensitive). */
export async function searchUsers(query: string): Promise<Person[]> {
  if (!query.trim()) return [];
  const { data, error } = await supabase.rpc('search_users', { query });
  if (error) throw new Error(error.message);
  return (data as PersonRow[]).map(toPerson);
}

/** Send a friend request. If they already asked me, this accepts theirs. */
export async function sendFriendRequest(userId: string): Promise<Relationship> {
  const { data, error } = await supabase.rpc('send_friend_request', { other: userId });
  if (error) throw new Error(error.message);
  return data as Relationship;
}

/** Accept or decline a request someone sent me. */
export async function respondToFriendRequest(userId: string, accept: boolean): Promise<Relationship> {
  const { data, error } = await supabase.rpc('respond_friend_request', { requester: userId, accept });
  if (error) throw new Error(error.message);
  return data as Relationship;
}

/** Unfriend someone, or cancel a request I sent them. */
export async function removeFriend(userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_friend', { other: userId });
  if (error) throw new Error(error.message);
}

/** My friends plus pending requests in both directions. Requests come first. */
export function useFriendList() {
  const { user } = useAuth();
  const [rows, setRows] = useState<FriendRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase.rpc('friend_list');
    setError(error ? error.message : null);
    setRows(
      ((data ?? []) as (PersonRow & { since: string; recipe_count: number })[]).map((r) => ({
        ...toPerson(r),
        since: r.since,
        recipeCount: r.recipe_count,
      })),
    );
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    friends: rows.filter((r) => r.relationship === 'friend'),
    incoming: rows.filter((r) => r.relationship === 'incoming'),
    outgoing: rows.filter((r) => r.relationship === 'outgoing'),
    loading,
    error,
    reload: load,
  };
}

// ---------------------------------------------------------------------
// Someone else's profile page
// ---------------------------------------------------------------------

export type UserProfile = Person & {
  bio: string | null;
  joinedAt: string;
  friendsSince: string | null;
  friendCount: number;
  mutualFriends: number;
  /** Their recipes I can open. */
  recipeCount: number;
  publicCount: number;
  bookCount: number;
};

export type ProfileRecipe = {
  id: string;
  title: string;
  totalMinutes: number | null;
  visibility: 'public' | 'friends' | 'private';
  coverPath: string | null;
  /** Signed URL for the cover photo, if it has one. */
  coverUrl: string | null;
  /** The owner's tags (read only). */
  tags: string[];
  bookIds: string[];
};

export type ProfileBook = {
  id: string;
  name: string;
  description: string | null;
  coverPath: string | null;
  /** How many of its recipes I can open. */
  recipeCount: number;
};

/** Another person's profile header, books and the recipes I may see. */
export function useUserProfile(userId: string | undefined) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [recipes, setRecipes] = useState<ProfileRecipe[]>([]);
  const [books, setBooks] = useState<ProfileBook[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const [p, r, b] = await Promise.all([
      supabase.rpc('user_profile', { uid: userId }),
      supabase.rpc('profile_recipes', { uid: userId }),
      supabase.rpc('profile_books', { uid: userId }),
    ]);
    const err = p.error ?? r.error ?? b.error;
    setError(err ? err.message : null);
    const row = (p.data as any[] | null)?.[0];
    setProfile(
      row
        ? {
            id: row.id,
            username: row.username,
            displayName: row.display_name,
            avatarPath: row.avatar_path,
            relationship: row.relationship,
            bio: row.bio,
            joinedAt: row.joined_at,
            friendsSince: row.friends_since,
            friendCount: row.friend_count,
            mutualFriends: row.mutual_friends,
            recipeCount: row.recipe_count,
            publicCount: row.public_count,
            bookCount: row.book_count,
          }
        : null,
    );
    const recipeRows = (r.data ?? []) as any[];
    const coverUrls = await signedImageUrls(recipeRows.map((x) => x.cover_path).filter(Boolean));
    setRecipes(
      recipeRows.map((x) => ({
        id: x.id,
        title: x.title,
        totalMinutes: x.total_minutes,
        visibility: x.visibility,
        coverPath: x.cover_path,
        coverUrl: (x.cover_path && coverUrls[x.cover_path]) ?? null,
        tags: x.tags ?? [],
        bookIds: x.book_ids ?? [],
      })),
    );
    setBooks(
      ((b.data ?? []) as any[]).map((x) => ({
        id: x.id,
        name: x.name,
        description: x.description,
        coverPath: x.cover_path,
        recipeCount: x.recipe_count,
      })),
    );
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  return { profile, recipes, books, loading, error, reload: load };
}

/** "Mom", else "@mom", else "Someone". */
export function personName(p: Pick<Person, 'displayName' | 'username'>) {
  return p.displayName || (p.username ? `@${p.username}` : 'Someone');
}
