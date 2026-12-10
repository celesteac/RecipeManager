import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import type { Visibility } from './recipes';
import { forgetProfile } from './mentions';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  createdAt: string;
  /** Who sees new recipes and copies unless the person picks otherwise. */
  defaultVisibility: Visibility;
  /** Who sees new recipe books on your profile. Starts at private. */
  defaultBookVisibility: Visibility;
};

/** The signed-in user's profile row and their friend count. */
export function useMyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [profileRes, friendsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, username, display_name, bio, created_at, default_visibility, default_book_visibility')
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('friendships')
        .select('requester_id', { count: 'exact', head: true })
        .eq('status', 'accepted')
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
    ]);

    const err = profileRes.error ?? friendsRes.error;
    setError(err ? err.message : null);
    if (profileRes.data) {
      const p = profileRes.data;
      setProfile({
        id: p.id,
        username: p.username,
        displayName: p.display_name,
        bio: p.bio,
        createdAt: p.created_at,
        defaultVisibility: p.default_visibility ?? 'friends',
        defaultBookVisibility: p.default_book_visibility ?? 'private',
      });
    }
    setFriendCount(friendsRes.count ?? 0);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  /** Save a new display name and bio. Returns an error message, or null on success. */
  const save = useCallback(
    async (displayName: string, bio: string) => {
      if (!user) return 'Not signed in';
      const { error } = await supabase
        .from('profiles')
        // A blank display name falls back to your username.
        .update({ display_name: displayName.trim() || profile?.username || null, bio: bio.trim() || null })
        .eq('id', user.id);
      if (error) return error.message;
      forgetProfile(user.id);
      await load();
      return null;
    },
    [user?.id, load, profile?.username],
  );

  /** Change your @username. Returns an error message, or null on success. */
  const saveUsername = useCallback(
    async (username: string) => {
      if (!user) return 'Not signed in';
      const { error } = await supabase.from('profiles').update({ username }).eq('id', user.id);
      if (error) {
        if (error.code === '23505') return `@${username} is taken.`;
        if (error.code === '23514') return 'Use 3 to 30 lowercase letters, numbers or _.';
        return error.message;
      }
      forgetProfile(user.id);
      await load();
      return null;
    },
    [user?.id, load],
  );

  /** Change who sees new recipes by default. Returns an error message, or null. */
  const saveDefaultVisibility = useCallback(
    async (v: Visibility) => {
      if (!user) return 'Not signed in';
      const { error } = await supabase.from('profiles').update({ default_visibility: v }).eq('id', user.id);
      if (error) return error.message;
      await load();
      return null;
    },
    [user?.id, load],
  );

  /** Change who sees new recipe books by default. Returns an error message, or null. */
  const saveDefaultBookVisibility = useCallback(
    async (v: Visibility) => {
      if (!user) return 'Not signed in';
      const { error } = await supabase.from('profiles').update({ default_book_visibility: v }).eq('id', user.id);
      if (error) return error.message;
      await load();
      return null;
    },
    [user?.id, load],
  );

  return { profile, friendCount, loading, error, save, saveUsername, saveDefaultVisibility, saveDefaultBookVisibility };
}

