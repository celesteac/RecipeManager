import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { HoverLink } from '@/components/HoverLink';
import { Icon } from '@/components/Icon';
import { Avatar, Menu, RelationshipActions } from '@/components/People';
import { BookCard, Chip, Grid, Tag } from '@/components/RecipeCards';
import { Breadcrumb, Button, Page } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { type ProfileRecipe, personName, removeFriend, useUserProfile } from '@/lib/friends';
import { useLibrary } from '@/lib/library';
import { cloneRecipe } from '@/lib/recipeDetail';
import { colors, fonts } from '@/theme';

/** Someone else's profile: their books and the recipes you may see. */
export default function UserProfileScreen() {
  const { id, book: bookParam } = useLocalSearchParams<{ id: string; book?: string }>();
  const { user } = useAuth();
  const library = useLibrary();
  const { width } = useWindowDimensions();
  const phone = width < 600;
  const { profile, recipes, books, loading, error, reload } = useUserProfile(id);
  const [menuOpen, setMenuOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState<Record<string, string>>({});
  const [copying, setCopying] = useState<string | null>(null);

  const book = books.find((b) => b.id === bookParam);
  const shown = useMemo(() => (book ? recipes.filter((r) => r.bookIds.includes(book.id)) : recipes), [recipes, book]);

  if (id && id === user?.id) return <Redirect href="/profile" />;

  if (loading && !profile) {
    return (
      <Page>
        <Text style={styles.muted}>Loading…</Text>
      </Page>
    );
  }
  if (!profile) {
    return (
      <Page>
        <Breadcrumb crumbs={[{ label: 'Friends', href: '/friends' }, { label: 'Not found' }]} />
        <Text style={styles.muted}>{error ?? 'We couldn’t find that person.'}</Text>
      </Page>
    );
  }

  const name = personName(profile);
  const firstName = name.split(' ')[0];
  const friend = profile.relationship === 'friend';
  const subParts = [
    profile.username ? `@${profile.username}` : '',
    friend && profile.friendsSince
      ? `friends since ${new Date(profile.friendsSince).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
      : profile.mutualFriends
        ? `${profile.mutualFriends} mutual ${profile.mutualFriends === 1 ? 'friend' : 'friends'}`
        : '',
  ].filter(Boolean);

  const unfriend = async () => {
    setMenuOpen(false);
    try {
      await removeFriend(profile.id);
      await reload();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };

  const copy = async (r: ProfileRecipe) => {
    setCopying(r.id);
    setMessage(null);
    try {
      const newId = await cloneRecipe(r.id);
      setCopied((c) => ({ ...c, [r.id]: newId }));
      library.reload();
    } catch (e) {
      setMessage(`Couldn’t copy it: ${(e as Error).message}`);
    } finally {
      setCopying(null);
    }
  };

  return (
    <Page gap={20}>
      <Breadcrumb crumbs={[{ label: 'Friends', href: '/friends' }, { label: name }]} />

      <View style={[styles.hero, phone && { padding: 20 }, { zIndex: 2 }]}>
        <Avatar name={name} size={phone ? 72 : 104} />
        <View style={styles.heroMain}>
          <Text role="heading" aria-level={1} style={styles.h1}>
            {name}
          </Text>
          {subParts.length > 0 && <Text style={styles.muted}>{subParts.join(' · ')}</Text>}
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          <View style={styles.stats}>
            <Stat value={friend ? profile.recipeCount : profile.publicCount} label={friend ? 'Recipes' : 'Public recipes'} />
            <Stat value={profile.bookCount} label="Recipe books" />
            <Stat value={profile.friendCount} label="Friends" />
          </View>
        </View>
        <View style={styles.heroActions}>
          {friend ? (
            <View>
              <Button label="✓ Friends ▾" onPress={() => setMenuOpen(!menuOpen)} />
              <Menu open={menuOpen} items={[{ label: 'Remove friend', danger: true, onPress: unfriend }]} />
            </View>
          ) : (
            <RelationshipActions
              userId={profile.id}
              relationship={profile.relationship}
              onProfile
              onChange={() => reload()}
              onError={setMessage}
            />
          )}
        </View>
      </View>

      {!friend && (
        <View style={styles.note}>
          <Icon name="friends" size={18} color={colors.primary} />
          <Text style={styles.noteText}>
            You’re seeing {firstName}’s public recipes. Recipes {firstName} shares with Friends show up once you’re friends.
          </Text>
        </View>
      )}
      {message || error ? <Text style={styles.error}>{message ?? error}</Text> : null}

      {books.length > 0 && (
        <>
          <Text role="heading" aria-level={2} style={styles.h2}>
            Recipe books
          </Text>
          <Grid minItemWidth={220} gap={phone ? 12 : 16} columns={phone ? 2 : undefined}>
            {books.map((b) => (
              <BookCard
                key={b.id}
                name={b.name}
                meta={`${b.recipeCount} ${b.recipeCount === 1 ? 'recipe' : 'recipes'}`}
                href={`/user/${profile.id}?book=${b.id}` as Href}
                compact={phone}
              />
            ))}
          </Grid>
        </>
      )}

      <View style={styles.sectionRow}>
        <View style={styles.headingRow}>
          <Text role="heading" aria-level={2} style={styles.h2}>
            {book ? book.name : friend ? 'Recipes' : 'Public recipes'}
          </Text>
          {!book && friend && <Text style={styles.muted}>Public and Friends recipes</Text>}
        </View>
        {book && <Chip label="Show all recipes ✕" selected onPress={() => router.setParams({ book: '' })} />}
      </View>
      {shown.length === 0 ? (
        <Text style={styles.muted}>
          {friend ? `${firstName} hasn’t shared any recipes yet.` : `${firstName} has no public recipes yet.`}
        </Text>
      ) : (
        <Grid minItemWidth={phone ? 150 : 210} gap={16}>
          {shown.map((r) => (
            <ProfileRecipeCard
              key={r.id}
              recipe={r}
              showVisibility={friend}
              copiedId={copied[r.id]}
              copying={copying === r.id}
              onCopy={() => copy(r)}
            />
          ))}
        </Grid>
      )}
    </Page>
  );
}

/** Recipe card with a "Copy to my recipes" button under it. */
function ProfileRecipeCard({
  recipe,
  showVisibility,
  copiedId,
  copying,
  onCopy,
}: {
  recipe: ProfileRecipe;
  showVisibility: boolean;
  copiedId?: string;
  copying: boolean;
  onCopy: () => void;
}) {
  return (
    <View style={styles.card} testID="recipe-card">
      <HoverLink href={`/recipe/${recipe.id}` as Href} style={({ hovered }) => [hovered && { opacity: 0.9 }]}>
        <View style={styles.photo}>
          {recipe.coverUrl ? (
            <Image
              source={{ uri: recipe.coverUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              accessibilityLabel={`Photo of ${recipe.title}`}
            />
          ) : (
            <Text style={styles.photoText}>Photo</Text>
          )}
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {recipe.title}
          </Text>
          <View style={styles.cardMeta}>
            {recipe.totalMinutes != null && <Text style={styles.time}>{recipe.totalMinutes} min</Text>}
            {recipe.tags.slice(0, 2).map((t) => (
              <Tag key={t} label={t} />
            ))}
            {showVisibility && <Tag label={recipe.visibility === 'public' ? 'Public' : 'Friends'} />}
          </View>
        </View>
      </HoverLink>
      <View style={styles.cardActions}>
        {copiedId ? (
          <Button label="Copied · Open" icon="check" small href={`/recipe/${copiedId}` as Href} />
        ) : (
          <Button label={copying ? 'Copying…' : 'Copy to my recipes'} icon="copy" small disabled={copying} onPress={onCopy} />
        )}
      </View>
    </View>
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

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 20, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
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
  heroMain: { flexGrow: 1, flexShrink: 1, flexBasis: 320, gap: 6 },
  heroActions: { gap: 8 },
  stats: { flexDirection: 'row', gap: 32, marginTop: 8 },
  statValue: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },

  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.primaryTint,
  },
  noteText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.primaryDark },

  sectionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 8,
  },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 10 },

  card: {
    backgroundColor: colors.sage,
    borderWidth: 2,
    borderColor: colors.sage,
    borderRadius: 14,
    overflow: 'hidden',
  },
  photo: { height: 130, overflow: 'hidden', backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center' },
  photoText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSoft },
  cardBody: { paddingTop: 10, paddingHorizontal: 12, gap: 6 },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  time: { fontFamily: fonts.regular, fontSize: 12, color: colors.text },
  cardActions: { padding: 12, paddingTop: 10, alignItems: 'flex-start' },
});
