import { Link, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { HoverButton } from '@/components/HoverButton';
import { HoverLink } from '@/components/HoverLink';
import { Icon } from '@/components/Icon';
import { Grid, RecipeCard, Tag } from '@/components/RecipeCards';
import { Breadcrumb, Button, Page, canPrint, printPage, shareLink, useIsWide } from '@/components/ui';
import { describeFilter, matchesBookFilter, recipeBooks, type BookFilter } from '@/data/sampleData';
import { useSavedBook } from '@/lib/profile';
import { useMyRecipes, type RecipeSummary } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

type View_ = 'table' | 'cards';
type Sort = 'recent' | 'name' | 'time';
const SORT_LABELS: Record<Sort, string> = { recent: 'Recently added', name: 'Name', time: 'Total time' };
const NEXT_SORT: Record<Sort, Sort> = { recent: 'name', name: 'time', time: 'recent' };
const PAGE_SIZE = 25;

/** A recipe book: the signed-in user's recipes that match the book's saved filter. */
export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const phone = width < 600;

  // Three kinds of id: "all" (the See all link: every recipe), one of the sample
  // books, or a recipe book saved in the database (a UUID).
  const sample = recipeBooks.find((b) => b.id === id);
  const { book: saved, loading: savedLoading } = useSavedBook(id);
  const book = sample ?? saved;
  const name = book?.name ?? 'All recipes';
  // Smart books store their rules as JSON; the sample books use the same shape.
  const filter: BookFilter = sample?.filter ?? (saved?.kind === 'smart' ? ((saved.filter ?? {}) as BookFilter) : {});
  const memberIds = saved?.kind === 'collection' ? new Set(saved.recipeIds) : null;
  const rules = describeFilter(filter);

  const { recipes: myRecipes, loading, error } = useMyRecipes();
  const [view, setView] = useState<View_>(phone ? 'cards' : 'table');
  const [sort, setSort] = useState<Sort>('recent');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [toast, setToast] = useState('');

  const recipes = useMemo(() => {
    const list = myRecipes.filter((r) => matchesBookFilter(r, filter) && (!memberIds || memberIds.has(r.id)));
    if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'time') list.sort((a, b) => (a.totalMinutes ?? Infinity) - (b.totalMinutes ?? Infinity));
    return list; // already newest first for 'recent'
  }, [myRecipes, id, sort, saved]);

  if (id !== 'all' && !book && !savedLoading) {
    return (
      <Page>
        <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: 'Not found' }]} />
        <Text style={styles.h1}>Recipe book not found</Text>
        <Link href="/" style={styles.link}>
          Back to recipes
        </Link>
      </Page>
    );
  }

  const share = async () => setToast(await shareLink(`/book/${id}`, name));

  return (
    <Page gap={18}>
      <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: name }]} />

      <View style={styles.titleRow}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 26 }]}>
            {name}
          </Text>
          <Text style={styles.muted}>
            {loading || savedLoading ? 'Loading…' : `${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}`}
            {book ? ` · ${saved?.kind === 'collection' ? 'collection' : 'saved recipe book'} · private` : ' · everything you’ve saved'}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button label="Share book" icon="share" onPress={share} />
          {canPrint && <Button label="Export PDF" icon="printer" onPress={printPage} />}
          <Button label="Add recipe" icon="plus" primary href="/add-recipe" />
        </View>
      </View>
      {toast ? <Text style={styles.toast}>{toast}</Text> : null}

      {/* The book's saved filter. Editing rules is a later page (the filter builder). */}
      {book && rules.length > 0 && (
        <View style={styles.filterBar}>
          <Text style={styles.filterLabel}>Filter: match all</Text>
          {rules.map((r) => (
            <View key={r} style={styles.rule}>
              <Text style={styles.ruleText}>{r}</Text>
            </View>
          ))}
          <Link href="/filters" style={styles.link}>
            Edit filter
          </Link>
        </View>
      )}

      <View style={styles.toolbar}>
        <View role="group" aria-label="View" style={styles.segmented}>
          {(['table', 'cards'] as const).map((v) => (
            <HoverButton
              key={v}
              onPress={() => setView(v)}
              style={({ hovered }) => [
                styles.segment,
                view === v ? styles.segmentOn : hovered && { backgroundColor: colors.hover },
              ]}
            >
              <Icon name={v === 'table' ? 'table' : 'grid'} size={16} color={view === v ? colors.bg : colors.text} />
              <Text style={[styles.segmentText, view === v && { color: colors.bg }]}>
                {v === 'table' ? 'Table' : 'Cards'}
              </Text>
            </HoverButton>
          ))}
        </View>
        <Button small label={`Sort: ${SORT_LABELS[sort]}`} onPress={() => setSort(NEXT_SORT[sort])} />
      </View>

      {loading || savedLoading ? (
        <Text style={styles.muted}>Loading your recipes…</Text>
      ) : error ? (
        <Text style={styles.muted}>Couldn’t load your recipes: {error}</Text>
      ) : recipes.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No recipes in this book yet</Text>
          <Text style={styles.muted}>
            {memberIds
              ? 'Recipes you add to this book show up here.'
              : book
              ? 'Recipes you save that match this book’s filter show up here automatically.'
              : 'Recipes you add show up here.'}
          </Text>
        </View>
      ) : view === 'table' ? (
        <RecipeTable recipes={recipes.slice(0, shown)} bookId={id} wide={wide} />
      ) : (
        <Grid minItemWidth={phone ? 150 : 200} gap={16}>
          {recipes.slice(0, shown).map((r) => (
            <RecipeCard key={r.id} recipe={r} />
          ))}
        </Grid>
      )}

      {recipes.length > 0 && (
        <Text style={styles.muted}>
          Showing {Math.min(shown, recipes.length)} of {recipes.length}
          {shown < recipes.length && (
            <>
              {' · '}
              <Text style={styles.link} onPress={() => setShown(shown + PAGE_SIZE)} role="button">
                Load more
              </Text>
            </>
          )}
        </Text>
      )}
    </Page>
  );
}

const COLUMNS = [
  { key: 'name', label: 'Name', width: 260 },
  { key: 'tags', label: 'Tags', width: 200 },
  { key: 'time', label: 'Total time', width: 100 },
  { key: 'servings', label: 'Servings', width: 90 },
  { key: 'kitchen', label: 'From the kitchen of', width: 170 },
  { key: 'fav', label: 'Favorite', width: 80 },
] as const;

/** The table view. Scrolls sideways inside its box on narrow screens. */
function RecipeTable({ recipes, bookId, wide }: { recipes: RecipeSummary[]; bookId: string; wide: boolean }) {
  return (
    <View style={styles.tableBox}>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
        <View role="table" style={{ flexGrow: 1, minWidth: wide ? '100%' : undefined }}>
          <View role="row" style={[styles.tr, styles.thead]}>
            {COLUMNS.map((c) => (
              <Text key={c.key} role="columnheader" style={[styles.th, cell(c.width)]}>
                {c.label}
              </Text>
            ))}
          </View>
          {recipes.map((r, i) => (
            <View key={r.id} role="row" style={[styles.tr, i < recipes.length - 1 && styles.trBorder]}>
              <View role="cell" style={cell(COLUMNS[0].width)}>
                <HoverLink
                  href={`/recipe/${r.id}?book=${bookId}` as Href}
                  style={({ hovered }) => [styles.nameCell, hovered && { opacity: 0.75 }]}
                >
                  <View style={styles.thumb} aria-hidden />
                  <Text style={styles.nameText} numberOfLines={1}>
                    {r.title}
                  </Text>
                </HoverLink>
              </View>
              <View role="cell" style={[cell(COLUMNS[1].width), styles.tagCell]}>
                {r.tags.slice(0, 3).map((t) => (
                  <Tag key={t} label={t} />
                ))}
              </View>
              <Text role="cell" style={[styles.td, cell(COLUMNS[2].width)]}>
                {r.totalMinutes != null ? `${r.totalMinutes} min` : '—'}
              </Text>
              <Text role="cell" style={[styles.td, cell(COLUMNS[3].width)]}>
                {r.servings ?? '—'}
              </Text>
              <Text role="cell" style={[styles.td, cell(COLUMNS[4].width)]} numberOfLines={1}>
                {r.fromKitchenOf ?? '—'}
              </Text>
              <View role="cell" style={cell(COLUMNS[5].width)}>
                {r.favorite && (
                  <View aria-label="Favorite">
                    <Icon name="heart" size={16} color={colors.heart} filled />
                  </View>
                )}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

// Columns share extra width on wide screens and keep their minimum on narrow ones.
const cell = (width: number) => ({ flexGrow: width, flexBasis: width, minWidth: width, paddingHorizontal: 14 });

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  toast: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, flexShrink: 1, maxWidth: '100%' },

  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },
  filterLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  rule: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  ruleText: { fontFamily: fonts.medium, fontSize: 12, color: colors.text },

  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    overflow: 'hidden',
  },
  segment: {
    height: 36,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
  },
  segmentOn: { backgroundColor: colors.text },
  segmentText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },

  tableBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10 },
  thead: { minHeight: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
  trBorder: { borderBottomWidth: 1, borderBottomColor: colors.hover },
  th: { fontFamily: fonts.bold, fontSize: 12, color: colors.textMuted },
  td: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 36, height: 36, borderRadius: 6, backgroundColor: colors.sage },
  nameText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, flexShrink: 1 },
  tagCell: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },

  empty: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontFamily: fonts.headingSemibold, fontSize: 17, color: colors.text },
});
