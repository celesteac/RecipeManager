import type { Session, User } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { supabase } from './supabase';

type AuthState = {
  session: Session | null;
  user: User | null;
  /** True until the saved session (if any) has been read from storage. */
  loading: boolean;
  /** `unconfirmed` is true when the account exists but its email hasn't been confirmed yet. */
  signIn: (email: string, password: string) => Promise<{ error: string | null; unconfirmed: boolean }>;
  /** `needsConfirmation` is true when Supabase sent a confirmation email instead of signing in. */
  signUp: (
    email: string,
    password: string,
    displayName: string,
    username: string,
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  /** Sends the sign-up confirmation email again. */
  resendConfirmation: (email: string) => Promise<{ error: string | null }>;
  /** Why a confirmation link didn't sign the user in (expired or already used), if it didn't. */
  linkError: string | null;
  clearLinkError: () => void;
  signOut: () => Promise<void>;
};

// Read once, before the router redirects to /sign-in and drops the URL hash.
// A good confirmation link carries tokens that supabase-js picks up itself
// (detectSessionInUrl). A bad one comes back as #error=...&error_code=otp_expired.
const initialLinkError = readLinkError();

function readLinkError(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const params = new URLSearchParams(
    window.location.hash.replace(/^#/, '') || window.location.search.replace(/^\?/, ''),
  );
  if (!params.get('error') && !params.get('error_code')) return null;
  if (params.get('error_code') === 'otp_expired')
    return 'That confirmation link has expired or was already used. Sign in, or send a new link below.';
  return params.get('error_description')?.replace(/\+/g, ' ') ?? 'That confirmation link didn’t work.';
}

function emailRedirect() {
  return Platform.OS === 'web' ? window.location.origin : undefined;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkError, setLinkError] = useState(initialLinkError);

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
      if (!error) return { error: null, unconfirmed: false };
      const unconfirmed = error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message);
      return { error: friendlyError(error.message, error.code), unconfirmed };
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
          emailRedirectTo: emailRedirect(),
        },
      });
      if (error) return { error: friendlyError(error.message, error.code), needsConfirmation: false };
      // With Confirm email on, signing up with an email that's already registered
      // returns a placeholder user with no identities instead of an error.
      if (data.user && data.user.identities?.length === 0)
        return { error: friendlyError('already registered'), needsConfirmation: false };
      return { error: null, needsConfirmation: !data.session };
    },
    async resendConfirmation(email) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: emailRedirect() },
      });
      return { error: error ? friendlyError(error.message, error.code) : null };
    },
    linkError,
    clearLinkError: () => setLinkError(null),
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

function friendlyError(message: string, code?: string) {
  if (code === 'over_email_send_rate_limit' || /email rate limit/i.test(message))
    return 'Too many emails sent recently. Wait a bit and try again.';
  if (code === 'email_address_not_authorized')
    return 'We can’t send email to that address yet. Ask the app owner to finish email setup.';
  const wait = /after (\d+) seconds/i.exec(message);
  if (wait) return `Please wait ${wait[1]} seconds before asking for another email.`;
  if (/invalid login credentials/i.test(message)) return 'That email and password don’t match an account.';
  if (/email not confirmed/i.test(message)) return 'Check your inbox and confirm your email before signing in.';
  if (/already registered/i.test(message)) return 'An account with that email already exists. Try signing in.';
  if (/failed to fetch|network request failed/i.test(message)) return 'Couldn’t reach the server. Check your connection and try again.';
  return message;
}
