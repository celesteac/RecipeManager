import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { Chip, Grid, LibraryBookCard, RecipeCard } from '@/components/RecipeCards';
import { Button, Page, useIsWide } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useMyProfile } from '@/lib/profile';
import { useFeedbackInboxCount } from '@/lib/useAdmin';
import { useLibrary } from '@/lib/library';
import { colors, fonts } from '@/theme';

/** Your own profile: who you are, your recipe books, and your recipes. */
export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const { width } = useWindowDimensions();
  const phone = width < 600;
  const wide = useIsWide();
  const inbox = useFeedbackInboxCount();
  const { profile, friendCount, loading, error, save } = useMyProfile();
  // Same books and counts as the home page and sidebar.
  const { recipes, books } = useLibrary();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tagFilter, setTagFilter] = useState('All');

  // Recipes you own (not ones you saved from someone else).
  const myRecipes = useMemo(() => recipes.filter((r) => r.ownerId === user?.id), [recipes, user?.id]);
  const publicCount = myRecipes.filter((r) => r.visibility === 'public').length;
  // "Public" first, then your tags, so you can preview what visitors will see.
  const tagOptions = useMemo(
    () => ['All', ...(publicCount ? ['Public'] : []), ...Array.from(new Set(myRecipes.flatMap((r) => r.tags))).sort()],
    [myRecipes, publicCount],
  );
  const shownRecipes =
    tagFilter === 'All'
      ? myRecipes
      : tagFilter === 'Public'
      ? myRecipes.filter((r) => r.visibility === 'public')
      : myRecipes.filter((r) => r.tags.includes(tagFilter));

  const displayName = profile?.displayName || user?.email?.split('@')[0] || 'You';
  const joined = profile
    ? new Date(profile.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : '';

  const startEditing = () => {
    setName(profile?.displayName ?? '');
    setBio(profile?.bio ?? '');
    setSaveError(null);
    setEditing(true);
  };
  const submit = async () => {
    setSaving(true);
    const err = await save(name, bio);
    setSaving(false);
    if (err) setSaveError(err);
    else setEditing(false);
  };

  if (loading && !profile) {
    return (
      <Page>
        <Text style={styles.muted}>Loading your profile…</Text>
      </Page>
    );
  }

  return (
    <Page gap={24}>
      <View style={[styles.hero, phone && { padding: 20 }]}>
        <View style={[styles.avatar, phone && { width: 72, height: 72, borderRadius: 36 }]}>
          <Text style={[styles.avatarText, phone && { fontSize: 30 }]}>{displayName[0]?.toUpperCase()}</Text>
        </View>

        <View style={styles.heroMain}>
          {editing ? (
            <View style={{ gap: 10 }}>
              <Field label="Display name" value={name} onChange={setName} />
              <Field label="Bio" value={bio} onChange={setBio} multiline />
              {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
            </View>
          ) : (
            <>
              <Text role="heading" aria-level={1} style={styles.h1}>
                {displayName}
              </Text>
              <Text style={styles.muted}>
                {profile?.username ? `@${profile.username} · ` : ''}joined {joined}
              </Text>
              {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
            </>
          )}
          <View style={styles.stats}>
            <Stat value={myRecipes.length} label="Recipes" />
            <Stat value={publicCount} label="Public" />
            <Stat value={books.length} label="Recipe books" />
            <Stat value={friendCount} label="Friends" />
          </View>
        </View>

        <View style={styles.heroActions}>
          {editing ? (
            <>
              <Button label={saving ? 'Saving…' : 'Save'} primary onPress={submit} disabled={saving} />
              <Button label="Cancel" onPress={() => setEditing(false)} />
            </>
          ) : (
            <>
              <Button label="Edit profile" onPress={startEditing} />
              <Button label="Sign out" onPress={signOut} />
            </>
          )}
        </View>
      </View>
      {error ? <Text style={styles.error}>Couldn’t load everything: {error}</Text> : null}

      {/* Phones have no sidebar, so its Settings, feedback and support links live here. */}
      {!wide && (
        <View style={styles.moreRow}>
          <Button label="Settings" icon="settings" small href="/settings" />
          <Button label="Send feedback" icon="megaphone" small href={{ pathname: '/feedback', params: { from: '/profile' } }} />
          <Button label="Support the app" icon="heart" small href="/support" />
          {inbox.admin && <Button label={`Feedback inbox${inbox.open ? ` (${inbox.open})` : ''}`} icon="inbox" small href="/feedback-inbox" />}
        </View>
      )}

      <Text role="heading" aria-level={2} style={styles.h2}>
        Recipe books
      </Text>
      {books.length === 0 ? (
        <Text style={styles.muted}>No recipe books with recipes in them yet.</Text>
      ) : (
        <Grid minItemWidth={220} gap={phone ? 12 : 16} columns={phone ? 2 : undefined}>
          {books.map((b) => (
            <LibraryBookCard key={b.id} book={b} compact={phone} />
          ))}
        </Grid>
      )}

      <View style={styles.sectionRow}>
        <Text role="heading" aria-level={2} style={styles.h2}>
          My recipes
        </Text>
        {tagOptions.length > 1 && (
          <View style={styles.chips}>
            {tagOptions.slice(0, 8).map((t) => (
              <Chip key={t} label={t} selected={tagFilter === t} onPress={() => setTagFilter(t)} />
            ))}
          </View>
        )}
      </View>
      {myRecipes.length === 0 ? (
        <Text style={styles.muted}>You haven’t added any recipes yet.</Text>
      ) : (
        <Grid minItemWidth={phone ? 150 : 200} gap={16}>
          {shownRecipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} />
          ))}
        </Grid>
      )}
    </Page>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        aria-label={label}
        multiline={multiline}
        style={[styles.input, multiline && { height: 72, paddingTop: 10, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  moreRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 20, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.heart },
  bio: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: colors.text, marginTop: 2 },

  hero: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 24,
    padding: 28,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
  },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 42, color: colors.primary },
  heroMain: { flexGrow: 1, flexShrink: 1, flexBasis: 320, gap: 6 },
  heroActions: { gap: 8 },
  stats: { flexDirection: 'row', gap: 32, marginTop: 8 },
  statValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },

  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  input: {
    height: 42,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },

  sectionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flexShrink: 1, maxWidth: '100%' },
});
