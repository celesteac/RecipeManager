import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  createdAt: string;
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
        .select('id, username, display_name, bio, created_at')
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
        .update({ display_name: displayName.trim() || null, bio: bio.trim() || null })
        .eq('id', user.id);
      if (error) return error.message;
      await load();
      return null;
    },
    [user?.id, load],
  );

  return { profile, friendCount, loading, error, save };
}

