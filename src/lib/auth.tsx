import type { Session, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

type AuthState = {
  session: Session | null;
  user: User | null;
  /** True until the saved session (if any) has been read from storage. */
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  /** `needsConfirmation` is true when Supabase sent a confirmation email instead of signing in. */
  signUp: (
    email: string,
    password: string,
    displayName: string,
    username: string,
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    // Fires on sign in, sign out, token refresh, and when a confirmation link
    // from the sign-up email lands back on the web app.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    session,
    user: session?.user ?? null,
    loading,
    async signIn(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error ? friendlyError(error.message) : null };
    },
    async signUp(email, password, displayName, username) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Read by the handle_new_user trigger to fill in the new profile.
          data: { display_name: displayName, username },
          // Send the confirmation link back to whichever site the user signed up on
          // (localhost or the Vercel URL). It must be in Supabase's Redirect URLs list.
          emailRedirectTo: Platform.OS === 'web' ? window.location.origin : undefined,
        },
      });
      if (error) return { error: friendlyError(error.message), needsConfirmation: false };
      return { error: null, needsConfirmation: !data.session };
    },
    async signOut() {
      await supabase.auth.signOut();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

function friendlyError(message: string) {
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match an account.';
  if (/email not confirmed/i.test(message)) return 'Check your inbox and confirm your email before signing in.';
  if (/already registered/i.test(message)) return 'An account with that email already exists. Try signing in.';
  if (/failed to fetch|network request failed/i.test(message)) return 'Couldn’t reach the server. Check your connection and try again.';
  return message;
}
