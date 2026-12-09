import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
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
};

function toPerson(r: PersonRow): Person {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_path,
    relationship: r.relationship,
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
