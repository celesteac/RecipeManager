import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Logo } from '@/components/Logo';
import { UsernameField, useUsernameStatus } from '@/components/UsernameField';
import { HoverButton } from '@/components/HoverButton';
import { useAuth } from '@/lib/auth';
import { colors, fonts } from '@/theme';

type Mode = 'signIn' | 'signUp';

/** Sign in / create account. Shown instead of the app whenever no one is signed in. */
export default function SignInScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const usernameStatus = useUsernameStatus(username);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const signingUp = mode === 'signUp';

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function submit() {
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return setError('Enter your email and password.');
    if (signingUp && password.length < 6) return setError('Use a password of at least 6 characters.');
    if (signingUp && usernameStatus !== 'available')
      return setError(
        usernameStatus === 'taken'
          ? `@${username} is taken. Try another username.`
          : usernameStatus === 'checking'
            ? 'Still checking your username. Try again in a moment.'
            : 'Pick a username: 3 to 30 lowercase letters, numbers or _.',
      );

    setBusy(true);
    if (signingUp) {
      const res = await signUp(trimmedEmail, password, name.trim() || username, username);
      if (res.error) setError(res.error);
      else if (res.needsConfirmation) {
        setNotice(`We sent a confirmation link to ${trimmedEmail}. Open it, then sign in here.`);
        setMode('signIn');
        setPassword('');
      }
    } else {
      const res = await signIn(trimmedEmail, password);
      if (res.error) setError(res.error);
    }
    // On success the auth listener swaps this screen for the app.
    setBusy(false);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.logo}>
              <Logo width={220} />
            </View>

            <Text role="heading" aria-level={1} style={styles.h1}>
              {signingUp ? 'Create your account' : 'Welcome back'}
            </Text>
            <Text style={styles.sub}>
              {signingUp
                ? 'Save recipes, build recipe books, and share them with friends.'
                : 'Sign in to see your recipes and recipe books.'}
            </Text>

            {notice && (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            )}

            {signingUp && (
              <Field label="Display name">
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="What friends will see"
                  placeholderTextColor={colors.textMuted}
                  autoComplete="name"
                  style={styles.input}
                />
                <Text style={styles.hint}>What people see. Doesn’t need to be unique.</Text>
              </Field>
            )}

            {signingUp && (
              <Field label="Username">
                <UsernameField value={username} onChange={setUsername} status={usernameStatus} />
                <Text style={styles.hint}>How friends find and @mention you. You can change it later in Settings.</Text>
              </Field>
            )}

            <Field label="Email">
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                inputMode="email"
                style={styles.input}
              />
            </Field>

            <Field label="Password">
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={signingUp ? 'At least 6 characters' : 'Your password'}
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                autoComplete={signingUp ? 'new-password' : 'current-password'}
                onSubmitEditing={submit}
                style={styles.input}
              />
            </Field>

            {error && (
              <Text style={styles.error} role="alert">
                {error}
              </Text>
            )}

            <HoverButton
              onPress={submit}
              disabled={busy}
              style={({ hovered, pressed }) => [
                styles.button,
                (hovered || pressed) && { backgroundColor: colors.primaryDark },
                busy && { opacity: 0.7 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <Text style={styles.buttonText}>{signingUp ? 'Create account' : 'Sign in'}</Text>
              )}
            </HoverButton>

            <View style={styles.switchRow}>
              <Text style={styles.switchText}>
                {signingUp ? 'Already have an account?' : 'New to Happy Recipes?'}
              </Text>
              <Pressable onPress={() => switchMode(signingUp ? 'signIn' : 'signUp')}>
                <Text style={styles.switchLink}>{signingUp ? 'Sign in' : 'Create an account'}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 28,
    gap: 14,
  },
  logo: { alignItems: 'center', marginBottom: 6 },
  h1: { fontFamily: fonts.headingBold, fontSize: 26, color: colors.text, textAlign: 'center' },
  sub: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, textAlign: 'center', marginBottom: 4 },
  field: { gap: 6 },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.bg,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  error: { fontFamily: fonts.medium, fontSize: 13, color: '#A33A2B' },
  notice: { backgroundColor: colors.primaryTint, borderRadius: 10, padding: 12 },
  noticeText: { fontFamily: fonts.medium, fontSize: 13, color: colors.primaryDark },
  button: {
    height: 46,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonText: { color: colors.surface, fontFamily: fonts.semibold, fontSize: 15 },
  switchRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  switchText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  switchLink: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
});
