import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { FilterRules } from '@/components/FilterRules';
import { HoverButton } from '@/components/HoverButton';
import { Icon } from '@/components/Icon';
import { Grid, RecipeCard } from '@/components/RecipeCards';
import { RecipeTable } from '@/components/RecipeTable';
import { SaveBookDialog } from '@/components/SaveBookDialog';
import { Breadcrumb, Button, Page, useIsWide } from '@/components/ui';
import { updateBook } from '@/lib/books';
import { useLibrary } from '@/lib/library';
import { cleanFilter, useRecipeSearch, type RecipeFilter } from '@/lib/recipeFilter';
import type { RecipeSummary } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

type Sort = 'recent' | 'name' | 'time';
const SORT_LABELS: Record<Sort, string> = { recent: 'Recently added', name: 'Name', time: 'Total time' };
const NEXT_SORT: Record<Sort, Sort> = { recent: 'name', name: 'time', time: 'recent' };

/**
 * Filters: build rules on anything saved about a recipe and see matches as
 * you go, then save them as a smart book. `?book=<id>` edits that smart
 * book's filter instead.
 */
export default function FiltersScreen() {
  const { book: bookId } = useLocalSearchParams<{ book?: string }>();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const phone = width < 600;
  const library = useLibrary();
  const editing = bookId ? library.findBook(bookId) : undefined;

  const [filter, setFilter] = useState<RecipeFilter>({ match: 'all', rules: [] });
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    if (editing && loadedFor !== editing.id) {
      setFilter({ match: 'all', rules: [], ...structuredClone(editing.filter) });
      setLoadedFor(editing.id);
    }
  }, [editing, loadedFor]);

  const [view, setView] = useState<'table' | 'cards'>(phone ? 'cards' : 'table');
  const [sort, setSort] = useState<Sort>('recent');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const search = useRecipeSearch(filter, library.recipes);
  const recipes = useMemo(() => {
    let list: RecipeSummary[] = library.recipes;
    if (search.hits) {
      const byId = new Map(list.map((r) => [r.id, r]));
      list = search.hits.map((h) => byId.get(h.id)).filter((r): r is RecipeSummary => !!r);
    }
    list = [...list];
    if (sort === 'recent') list.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'time') list.sort((a, b) => (a.totalMinutes ?? Infinity) - (b.totalMinutes ?? Infinity));
    return list;
  }, [library.recipes, search.hits, sort]);

  const saveChanges = async () => {
    if (!editing) return;
    setBusy(true);
    setMessage(null);
    try {
      await updateBook(editing.id, { filter: cleanFilter(filter) });
      await library.reload();
      router.push(`/book/${editing.id}` as Href);
    } catch (e) {
      setMessage((e as Error).message);
      setBusy(false);
    }
  };

  const count = search.loading ? null : recipes.length;

  return (
    <Page gap={18}>
      <Breadcrumb
        crumbs={
          editing
            ? [{ label: 'Recipes', href: '/' }, { label: editing.name, href: `/book/${editing.id}` as Href }, { label: 'Edit filter' }]
            : [{ label: 'Recipes', href: '/' }, { label: 'Filters' }]
        }
      />
      <View style={styles.titleRow}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 28 }]}>
            {editing ? `Edit filter: ${editing.name}` : 'Filters'}
          </Text>
          <Text style={styles.muted}>
            {editing
              ? 'Change the rules for this smart book. It updates itself from them.'
              : 'Filter your recipes by anything you’ve saved about them. Results update as you go.'}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button label="Clear all" onPress={() => setFilter({ match: 'all', rules: [] })} />
          {editing ? (
            <>
              <Button label="Cancel" href={`/book/${editing.id}` as Href} />
              <Button label={busy ? 'Saving…' : 'Save changes'} primary disabled={busy} onPress={saveChanges} />
            </>
          ) : (
            <Button label="Save as book" icon="book" primary onPress={() => setSaving(true)} />
          )}
        </View>
      </View>
      {message ? <Text style={styles.error}>{message}</Text> : null}

      <View style={styles.panel}>
        <View style={styles.searchBox}>
          <Icon name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={filter.q ?? ''}
            onChangeText={(q) => setFilter({ ...filter, q })}
            placeholder="Search names, ingredients and tags"
            placeholderTextColor={colors.textMuted}
            aria-label="Search recipes"
            style={styles.searchInput}
          />
          {filter.q ? (
            <HoverButton onPress={() => setFilter({ ...filter, q: '' })} label="Clear search" style={() => styles.clear}>
              <Icon name="close" size={16} color={colors.textMuted} />
            </HoverButton>
          ) : null}
        </View>
        <FilterRules filter={filter} onChange={setFilter} />
      </View>

      <View style={styles.toolbar}>
        <Text role="heading" aria-level={2} style={styles.h2} aria-live="polite">
          {count == null ? 'Finding recipes…' : `${count} ${count === 1 ? 'recipe matches' : 'recipes match'}`}
        </Text>
        <View style={styles.actions}>
          <View role="group" aria-label="View" style={styles.segmented}>
            {(['table', 'cards'] as const).map((v) => (
              <HoverButton
                key={v}
                onPress={() => setView(v)}
                style={({ hovered }) => [styles.segment, view === v ? styles.segmentOn : hovered && { backgroundColor: colors.hover }]}
              >
                <Text style={[styles.segmentText, view === v && { color: colors.bg }]}>{v === 'table' ? 'Table' : 'Cards'}</Text>
              </HoverButton>
            ))}
          </View>
          <Button small label={`Sort: ${SORT_LABELS[sort]}`} onPress={() => setSort(NEXT_SORT[sort])} />
        </View>
      </View>

      {search.error ? (
        <Text style={styles.error}>Couldn’t filter: {search.error}</Text>
      ) : recipes.length === 0 && !search.loading ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No recipes match</Text>
          <Text style={styles.muted}>Try removing a rule, or switch to “Any” so one rule is enough.</Text>
        </View>
      ) : view === 'table' ? (
        <RecipeTable recipes={recipes} wide={wide} />
      ) : (
        <Grid minItemWidth={phone ? 150 : 180} gap={16}>
          {recipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} />
          ))}
        </Grid>
      )}

      {saving && <SaveBookDialog filter={filter} count={recipes.length} onClose={() => setSaving(false)} />}
    </Page>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 32, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 17, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 20,
    gap: 16,
    zIndex: 10,
  },
  searchBox: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, minWidth: 0, height: '100%', fontFamily: fonts.regular, fontSize: 15, color: colors.text, outlineStyle: 'none' } as object,
  clear: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 10, overflow: 'hidden' },
  segment: { height: 36, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.surface },
  segmentOn: { backgroundColor: colors.primary },
  segmentText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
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
