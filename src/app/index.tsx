import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HoverLink } from '@/components/HoverLink';
import { Icon } from '@/components/Icon';
import { Chip, Grid, LibraryBookCard, RecipeCard } from '@/components/RecipeCards';
import { matchesQuickFilter, quickFilters, type QuickFilter } from '@/data/sampleData';
import { useLibrary } from '@/lib/library';
import { colors, fonts, WIDE_BREAKPOINT } from '@/theme';

/** Recipes landing page: the app's home screen. */
export default function RecipesScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  const phone = width < 600;

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QuickFilter>('All');
  const { recipes: myRecipes, books: allBooks, loading, error } = useLibrary();

  const q = query.trim().toLowerCase();
  const books = useMemo(
    () =>
      allBooks.filter((b) => !q || b.name.toLowerCase().includes(q) || b.summary.toLowerCase().includes(q)),
    [allBooks, q],
  );
  const recipes = useMemo(
    () =>
      myRecipes.filter(
        (r) =>
          matchesQuickFilter(r, filter) &&
          (!q || r.title.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q))),
      ),
    [myRecipes, q, filter],
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.scroll, wide ? styles.scrollWide : styles.scrollNarrow]}>
        <View style={styles.page}>
          {/* Title row: on wide screens the search sits beside the title. */}
          <View style={styles.headerRow}>
            <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 30 }]}>
              Recipes
            </Text>
            {wide ? (
              <SearchRow query={query} onChange={setQuery} wide />
            ) : (
              <HoverLink href="/profile" aria-label="Your profile" style={() => styles.avatar}>
                  <Text style={styles.avatarText}>C</Text>
                </HoverLink>
            )}
          </View>
          {!wide && <SearchRow query={query} onChange={setQuery} />}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            style={wide ? undefined : styles.chipsBleed}
          >
            {quickFilters.map((f) => (
              <Chip key={f} label={f} selected={f === filter} onPress={() => setFilter(f)} />
            ))}
          </ScrollView>

          <SectionHeader title="Recipe books" linkLabel="+ New book" href="/new-book" />
          {books.length > 0 ? (
            <Grid minItemWidth={220} gap={phone ? 12 : 16} columns={phone ? 2 : undefined}>
              {books.map((b) => (
                <LibraryBookCard key={b.id} book={b} compact={phone} />
              ))}
            </Grid>
          ) : (
            <Text style={styles.empty}>
              {loading
                ? 'Loading your recipe books…'
                : q
                ? `No recipe books match “${query}”.`
                : 'No recipe books yet. Books appear here once they have recipes in them.'}
            </Text>
          )}

          <SectionHeader title="Recently added" linkLabel="See all" href="/book/all" />
          {loading ? (
            <Text style={styles.empty}>Loading your recipes…</Text>
          ) : error ? (
            <Text style={styles.empty}>Couldn’t load your recipes: {error}</Text>
          ) : myRecipes.length === 0 ? (
            <Text style={styles.empty}>You haven’t added any recipes yet.</Text>
          ) : recipes.length > 0 ? (
            <Grid minItemWidth={phone ? 150 : 180} gap={16}>
              {recipes.map((r) => (
                <RecipeCard key={r.id} recipe={r} />
              ))}
            </Grid>
          ) : (
            <Text style={styles.empty}>No recent recipes match these filters.</Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SearchRow({ query, onChange, wide }: { query: string; onChange: (q: string) => void; wide?: boolean }) {
  return (
    <View style={[styles.searchRow, wide && styles.searchRowWide]}>
      <View style={styles.searchBox}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onChange}
          placeholder="Search recipes, ingredients, tags"
          placeholderTextColor={colors.textMuted}
          aria-label="Search recipes"
          style={styles.searchInput}
          returnKeyType="search"
        />
      </View>
      <HoverLink href="/filters" aria-label="Filters" style={() => [styles.filterButton, wide && styles.filterButtonWide]}>
          {wide ? (
            <Text style={styles.filterButtonText}>Filters</Text>
          ) : (
            <Icon name="filters" color={colors.text} />
          )}
        </HoverLink>
    </View>
  );
}

function SectionHeader({ title, linkLabel, href }: { title: string; linkLabel: string; href: '/new-book' | '/book/all' }) {
  return (
    <View style={styles.sectionHeader}>
      <Text role="heading" aria-level={2} style={styles.h2}>
        {title}
      </Text>
      <Link href={href} style={styles.sectionLink}>
        {linkLabel}
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  scrollWide: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 40 },
  scrollNarrow: { paddingTop: 20, paddingHorizontal: 20, paddingBottom: 24 },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 20 },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  h1: { fontFamily: fonts.headingBold, fontSize: 32, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 20, color: colors.text },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.bold, color: colors.primary, fontSize: 16 },

  searchRow: { flexDirection: 'row', gap: 8 },
  searchRowWide: { flexBasis: 520, flexShrink: 1, minWidth: 260 },
  searchBox: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
    // Hide the browser focus ring inside the box (web only; ignored on native).
    outlineStyle: 'none',
  } as object,
  filterButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonWide: { width: 'auto', paddingHorizontal: 16 },
  filterButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },

  chips: { gap: 8, flexDirection: 'row' },
  chipsBleed: { marginHorizontal: -20, paddingHorizontal: 20, flexGrow: 0 },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionLink: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  empty: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted, paddingVertical: 8 },
});
