import { Link, router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HoverLink } from '@/components/HoverLink';
import { Icon, type IconName } from '@/components/Icon';
import { Grid, LibraryBookCard, RecipeCard } from '@/components/RecipeCards';
import { ChipRow, SearchRow } from '@/components/RecipeSearch';
import { useIsWide } from '@/components/ui';
import { matchesQuickFilter, type QuickFilter } from '@/data/quickFilters';
import { useLibrary, type LibraryBook } from '@/lib/library';
import { colors, fonts } from '@/theme';

/** Notes are coming later: this section is a preview only, with no links or data. */
const NOTE_PREVIEWS = [
  { title: 'Want to make', body: 'Birria tacos (from Priya)\nHomemade bagels\nThat lemon pasta from the cafe', pinned: true },
  { title: 'Want to learn', body: 'Knife skills: julienne, brunoise\nHow to temper chocolate\nSourdough starter basics' },
  { title: 'Pantry staples', body: 'Always keep: rice, lentils, canned tomatoes, stock, soy sauce, chili crisp' },
  { title: 'Holiday menu', body: 'Christmas Eve: lasagna, Caesar salad\nChristmas: ham, green beans, rolls' },
  { title: 'Kitchen wishlist', body: 'Dutch oven, bench scraper, better sheet pans' },
];

/** Home: recipe books (collections, then smart books), then your newest recipes, then a Notes preview. */
export default function HomeScreen() {
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const phone = width < 600;

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<QuickFilter>('All');
  const { recipes: myRecipes, books, loading, error } = useLibrary();

  const collections = books.filter((b) => b.kind === 'collection');
  const smart = books.filter((b) => b.kind === 'smart');
  const recipes = useMemo(() => myRecipes.filter((r) => matchesQuickFilter(r, chip)), [myRecipes, chip]);

  // Enter in the search box opens All recipes with the search filled in.
  const search = () => {
    const q = query.trim();
    router.push((q ? `/recipes?q=${encodeURIComponent(q)}` : '/recipes') as Href);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.scroll, wide ? styles.scrollWide : styles.scrollNarrow]}>
        <View style={styles.page}>
          <View style={styles.headerRow}>
            <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 30 }]}>
              Recipe books
            </Text>
            {!wide && (
              <View style={[styles.inline, { gap: 5 }]}>
                <HoverLink
                  href={{ pathname: '/feedback', params: { from: '/' } }}
                  style={({ hovered }) => [styles.feedbackPill, hovered && { backgroundColor: colors.hover }]}
                >
                  <Icon name="megaphone" size={16} color={colors.primaryDark} />
                  <Text style={styles.feedbackPillText}>Feedback</Text>
                </HoverLink>
                <HoverLink href="/profile" aria-label="Your profile" style={() => styles.avatar}>
                  <Icon name="profile" size={20} color={colors.primary} />
                </HoverLink>
              </View>
            )}
          </View>

          <BookGroup
            icon="book"
            title="Collections"
            hint="Recipes you picked by hand"
            addLabel="+ New collection"
            addHref="/new-book?kind=collection"
            books={collections}
            empty={loading ? 'Loading…' : 'No collections yet. Make one to group recipes by hand.'}
            phone={phone}
          />
          <BookGroup
            icon="filters"
            title="Smart books"
            hint="Fill themselves from your filters"
            addLabel="+ New smart book"
            addHref="/new-book?kind=smart"
            books={smart}
            empty={loading ? 'Loading…' : 'No smart books yet. Save a filter as a book and it keeps itself up to date.'}
            phone={phone}
          />

          <View style={styles.divider} />

          <View style={styles.headerRow}>
            <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 30 }]}>
              Recipes
            </Text>
            {wide && <SearchRow query={query} onChange={setQuery} onSubmit={search} wide />}
          </View>
          {!wide && <SearchRow query={query} onChange={setQuery} onSubmit={search} />}
          <ChipRow
            value={chip}
            onChange={setChip}
            wide={wide}
            right={
              <Text style={styles.muted}>
                Newest first ·{' '}
                <Link href="/recipes" style={styles.link}>
                  See all {myRecipes.length}
                </Link>
              </Text>
            }
          />

          {loading ? (
            <Text style={styles.muted}>Loading your recipes…</Text>
          ) : error ? (
            <Text style={styles.muted}>Couldn’t load your recipes: {error}</Text>
          ) : myRecipes.length === 0 ? (
            <Text style={styles.muted}>You haven’t added any recipes yet.</Text>
          ) : recipes.length > 0 ? (
            <Grid minItemWidth={phone ? 150 : 180} gap={16} maxRows={2}>
              {recipes.map((r) => (
                <RecipeCard key={r.id} recipe={r} />
              ))}
            </Grid>
          ) : (
            <Text style={styles.muted}>No recipes match this chip.</Text>
          )}

          <View style={styles.divider} />

          {/* Preview only: Notes aren't built yet, so nothing here is clickable, and it's grayed out. */}
          <View style={styles.notesSoon} aria-disabled aria-label="Notes, coming soon">
            <View style={styles.headerRow}>
              <View style={styles.inline}>
                <Text role="heading" aria-level={1} style={[styles.h1, styles.notesH1, phone && { fontSize: 30 }]}>
                  Notes
                </Text>
                <View style={styles.soonBadge}>
                  <Text style={styles.soonText}>Coming soon</Text>
                </View>
              </View>
              <Text style={styles.notesLinks}>+ New note    See all</Text>
            </View>
            <Grid minItemWidth={phone ? 150 : 180} gap={16} maxRows={1}>
              {NOTE_PREVIEWS.map((n) => (
                <View key={n.title} style={styles.note}>
                  <View style={styles.noteHead}>
                    <Text style={styles.noteTitle} numberOfLines={1}>
                      {n.title}
                    </Text>
                    {n.pinned && (
                      <View style={styles.pinned}>
                        <Text style={styles.pinnedText}>Pinned</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.noteBody} numberOfLines={5}>
                    {n.body}
                  </Text>
                </View>
              ))}
            </Grid>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function BookGroup({
  icon,
  title,
  hint,
  addLabel,
  addHref,
  books,
  empty,
  phone,
}: {
  icon: IconName;
  title: string;
  hint: string;
  addLabel: string;
  addHref: string;
  books: LibraryBook[];
  empty: string;
  phone: boolean;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.groupHeader}>
        <View style={[styles.inline, { flexShrink: 1, flexWrap: 'wrap' }]}>
          <Icon name={icon} size={18} color={colors.text} />
          <Text role="heading" aria-level={2} style={styles.h2}>
            {title}
          </Text>
          {!phone && <Text style={styles.muted}>{hint}</Text>}
        </View>
        <Link href={addHref as Href} style={styles.link}>
          {addLabel}
        </Link>
      </View>
      {books.length > 0 ? (
        <Grid minItemWidth={220} gap={phone ? 12 : 16} columns={phone ? 2 : undefined}>
          {books.map((b) => (
            <LibraryBookCard key={b.id} book={b} compact={phone} />
          ))}
        </Grid>
      ) : (
        <Text style={styles.muted}>{empty}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  scrollWide: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 40 },
  scrollNarrow: { paddingTop: 20, paddingHorizontal: 20, paddingBottom: 24 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 20 },

  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  h1: { fontFamily: fonts.headingBold, fontSize: 34, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 17, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  feedbackPill: {
    height: 40,
    paddingHorizontal: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  feedbackPillText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primaryDark },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 12 },

  notesSoon: { opacity: 0.55, gap: 16 },
  notesH1: { color: colors.textSoft },
  soonBadge: { height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: colors.placeholder, justifyContent: 'center' },
  soonText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSoft },
  notesLinks: { fontFamily: fonts.medium, fontSize: 13, color: colors.textMuted },
  note: {
    minHeight: 140,
    padding: 16,
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  noteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  noteTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textSoft, flexShrink: 1 },
  pinned: { height: 20, paddingHorizontal: 8, borderRadius: 10, backgroundColor: colors.primaryTint, justifyContent: 'center' },
  pinnedText: { fontFamily: fonts.medium, fontSize: 11, color: colors.textMuted },
  noteBody: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textMuted },
});
