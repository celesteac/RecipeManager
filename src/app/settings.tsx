import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useState } from 'react';

import { HoverButton } from '@/components/HoverButton';
import { Segmented, VISIBILITY_HINT } from '@/components/RecipeForm';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import type { Visibility } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const displayName = user?.user_metadata?.display_name as string | undefined;
  const { profile, saveDefaultVisibility } = useMyProfile();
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
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Account</Text>
          {displayName ? <Text style={styles.name}>{displayName}</Text> : null}
          <Text style={styles.email}>{user?.email}</Text>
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
  buttonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryDark },
});
