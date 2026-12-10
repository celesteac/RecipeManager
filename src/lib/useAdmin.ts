import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { checkIsAdmin } from './feedback';
import { supabase } from './supabase';

let listeners: (() => void)[] = [];

/**
 * For the sidebar: whether you're the admin, and how many feedback reports
 * are not marked done. `refresh()` updates every place that shows the count.
 */
export function useFeedbackInboxCount() {
  const { user } = useAuth();
  const [admin, setAdmin] = useState(false);
  const [open, setOpen] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    const ok = await checkIsAdmin();
    setAdmin(ok);
    if (!ok) return;
    const { count } = await supabase.from('feedback').select('id', { count: 'exact', head: true }).is('done_at', null);
    setOpen(count ?? 0);
  }, [user]);

  useEffect(() => {
    load();
    listeners.push(load);
    return () => {
      listeners = listeners.filter((l) => l !== load);
    };
  }, [load]);

  const refresh = useCallback(() => listeners.forEach((l) => l()), []);
  return { admin, open, refresh };
}
