import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useState } from 'react';

import { HoverButton } from '@/components/HoverButton';
import { Segmented, VISIBILITY_HINT } from '@/components/RecipeForm';
import { UsernameField, useUsernameStatus } from '@/components/UsernameField';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import type { Visibility } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

const BOOK_VISIBILITY_HINT: Record<Visibility, string> = {
  private: 'Only you can see new books.',
  friends: 'Your friends can see new books on your profile.',
  public: 'Anyone can see new books on your profile.',
};

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const { profile, saveUsername, saveDefaultVisibility, saveDefaultBookVisibility } = useMyProfile();
  const displayName = profile?.displayName ?? (user?.user_metadata?.display_name as string | undefined);
  const [username, setUsername] = useState<string | null>(null); // null = not editing
  const usernameStatus = useUsernameStatus(username ?? '', profile?.username);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);

  const submitUsername = async () => {
    if (username == null || usernameStatus !== 'available') return;
    setSavingUsername(true);
    const err = await saveUsername(username);
    setSavingUsername(false);
    if (err) setUsernameMessage(err);
    else {
      setUsername(null);
      setUsernameMessage('Saved. Old mentions of you still link to your profile.');
    }
  };
  const [pending, setPending] = useState<Visibility | null>(null);
  const [sharingMessage, setSharingMessage] = useState<string | null>(null);
  const sharing = pending ?? profile?.defaultVisibility ?? 'friends';

  const changeSharing = async (v: Visibility) => {
    setPending(v);
    setSharingMessage(null);
    const err = await saveDefaultVisibility(v);
    setPending(null);
    setSharingMessage(err ? `Couldn’t save: ${err}` : 'Saved');
  };

  const [pendingBooks, setPendingBooks] = useState<Visibility | null>(null);
  const [bookSharingMessage, setBookSharingMessage] = useState<string | null>(null);
  const bookSharing = pendingBooks ?? profile?.defaultBookVisibility ?? 'private';

  const changeBookSharing = async (v: Visibility) => {
    setPendingBooks(v);
    setBookSharingMessage(null);
    const err = await saveDefaultBookVisibility(v);
    setPendingBooks(null);
    setBookSharingMessage(err ? `Couldn’t save: ${err}` : 'Saved');
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.body}>
        <Text style={styles.title} role="heading" aria-level={1}>
          Settings
        </Text>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Sharing</Text>
          <Text style={styles.name}>Default sharing for new recipes</Text>
          <Text style={styles.email}>
            Used for recipes you add and recipes you copy from friends. You can still change it on any recipe.
          </Text>
          <View style={{ marginTop: 10, gap: 8, alignItems: 'flex-start' }}>
            <Segmented<Visibility>
              options={[
                ['private', 'Private'],
                ['friends', 'Friends'],
                ['public', 'Public'],
              ]}
              value={sharing}
              onChange={changeSharing}
              label="Default sharing for new recipes"
            />
            <Text style={styles.email}>
              {VISIBILITY_HINT[sharing]}
              {sharingMessage ? `  ${sharingMessage}` : ''}
            </Text>
          </View>

          <Text style={[styles.name, { marginTop: 18 }]}>Default sharing for new recipe books</Text>
          <Text style={styles.email}>
            Who can see a new book on your profile. They only see the recipes in it that they could already open.
          </Text>
          <View style={{ marginTop: 10, gap: 8, alignItems: 'flex-start' }}>
            <Segmented<Visibility>
              options={[
                ['private', 'Private'],
                ['friends', 'Friends'],
                ['public', 'Public'],
              ]}
              value={bookSharing}
              onChange={changeBookSharing}
              label="Default sharing for new recipe books"
            />
            <Text style={styles.email}>
              {BOOK_VISIBILITY_HINT[bookSharing]}
              {bookSharingMessage ? `  ${bookSharingMessage}` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Account</Text>
          {displayName ? <Text style={styles.name}>{displayName}</Text> : null}
          <Text style={styles.email}>{user?.email}</Text>

          <Text style={[styles.name, { marginTop: 12, fontSize: 14 }]}>Username</Text>
          {username == null ? (
            <View style={styles.usernameRow}>
              <Text style={styles.handle}>@{profile?.username ?? '…'}</Text>
              <HoverButton
                onPress={() => {
                  setUsername(profile?.username ?? '');
                  setUsernameMessage(null);
                }}
                style={({ hovered, pressed }) => [styles.smallButton, (hovered || pressed) && { backgroundColor: colors.hover }]}
              >
                <Text style={styles.buttonText}>Change</Text>
              </HoverButton>
            </View>
          ) : (
            <View style={{ gap: 8, width: '100%', maxWidth: 360 }}>
              <UsernameField value={username} onChange={setUsername} status={usernameStatus} onSubmitEditing={submitUsername} />
              <View style={styles.usernameRow}>
                <HoverButton
                  onPress={submitUsername}
                  disabled={usernameStatus !== 'available' || savingUsername}
                  style={({ hovered, pressed }) => [
                    styles.smallButton,
                    styles.primaryButton,
                    (hovered || pressed) && { backgroundColor: colors.primaryDark },
                    (usernameStatus !== 'available' || savingUsername) && { opacity: 0.5 },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: colors.bg }]}>{savingUsername ? 'Saving…' : 'Save'}</Text>
                </HoverButton>
                <HoverButton
                  onPress={() => setUsername(null)}
                  style={({ hovered, pressed }) => [styles.smallButton, (hovered || pressed) && { backgroundColor: colors.hover }]}
                >
                  <Text style={styles.buttonText}>Cancel</Text>
                </HoverButton>
              </View>
            </View>
          )}
          {usernameMessage ? <Text style={styles.email}>{usernameMessage}</Text> : null}
          <HoverButton
            onPress={signOut}
            style={({ hovered, pressed }) => [styles.button, (hovered || pressed) && { backgroundColor: colors.hover }]}
          >
            <Text style={styles.buttonText}>Sign out</Text>
          </HoverButton>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { padding: 28, gap: 18, maxWidth: 640 },
  title: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 20,
    gap: 6,
    alignItems: 'flex-start',
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.66,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginBottom: 4,
  },
  name: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  email: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  button: {
    marginTop: 12,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  usernameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  handle: { fontFamily: fonts.medium, fontSize: 15, color: colors.textSoft },
  smallButton: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryDark },
});
