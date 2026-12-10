import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Grid, RecipeCard } from '@/components/RecipeCards';
import { ChipRow, SearchRow } from '@/components/RecipeSearch';
import { SaveBookDialog } from '@/components/SaveBookDialog';
import { Breadcrumb, Button, Page, useIsWide } from '@/components/ui';
import { matchesQuickFilter, type QuickFilter } from '@/data/quickFilters';
import { useLibrary } from '@/lib/library';
import { matchLabel, useRecipeSearch } from '@/lib/recipeFilter';
import type { RecipeSummary } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

const PAGE_SIZE = 20;

/** All recipes, newest first. With ?q= it's search results: name, ingredient or tag, best match first. */
export default function AllRecipesScreen() {
  const params = useLocalSearchParams<{ q?: string }>();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const phone = width < 600;
  const { recipes: myRecipes, loading, error } = useLibrary();

  const [query, setQuery] = useState(params.q ?? '');
  const [chip, setChip] = useState<QuickFilter>('All');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [saving, setSaving] = useState(false);
  useEffect(() => setQuery(params.q ?? ''), [params.q]);
  useEffect(() => setShown(PAGE_SIZE), [query, chip]);

  const q = query.trim();
  const search = useRecipeSearch({ q }, myRecipes);
  const hitFor = useMemo(() => new Map((search.hits ?? []).map((h) => [h.id, h])), [search.hits]);

  const recipes = useMemo(() => {
    let list: RecipeSummary[] = myRecipes;
    if (search.hits) {
      const byId = new Map(myRecipes.map((r) => [r.id, r]));
      list = search.hits.map((h) => byId.get(h.id)).filter((r): r is RecipeSummary => !!r);
    }
    return list.filter((r) => matchesQuickFilter(r, chip));
  }, [myRecipes, search.hits, chip]);

  const changeQuery = (text: string) => {
    setQuery(text);
    router.setParams({ q: text.trim() || undefined });
  };
  const clear = () => changeQuery('');

  const crumbs: { label: string; href?: Href }[] = [{ label: 'Home', href: '/' }];
  if (q) crumbs.push({ label: 'All recipes', href: '/recipes' }, { label: 'Search' });
  else crumbs.push({ label: 'All recipes' });

  return (
    <Page gap={18}>
      <Breadcrumb crumbs={crumbs} />
      <View style={styles.headerRow}>
        <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 30 }]}>
          Recipes
        </Text>
        {wide && <SearchRow query={query} onChange={changeQuery} wide />}
      </View>
      {!wide && <SearchRow query={query} onChange={changeQuery} />}
      <ChipRow
        value={chip}
        onChange={setChip}
        wide={wide}
        right={
          !q ? (
            <Text style={styles.muted}>
              Newest first · {recipes.length} {recipes.length === 1 ? 'recipe' : 'recipes'}
            </Text>
          ) : undefined
        }
      />

      {q && !search.loading && recipes.length > 0 && (
        <View style={styles.resultsBar}>
          <Text style={styles.body}>
            <Text style={{ fontFamily: fonts.semibold }}>
              {recipes.length} {recipes.length === 1 ? 'recipe' : 'recipes'}
            </Text>{' '}
            match “{q}” in titles, ingredients and tags
          </Text>
          <View style={styles.barActions}>
            <Text style={styles.muted}>Best match first</Text>
            <Text style={styles.link} role="button" onPress={clear}>
              Clear search
            </Text>
            <Text style={styles.link} role="button" onPress={() => setSaving(true)}>
              Save as smart book
            </Text>
          </View>
        </View>
      )}

      {loading || (q && search.loading) ? (
        <Text style={styles.muted}>{q ? 'Searching…' : 'Loading your recipes…'}</Text>
      ) : error || search.error ? (
        <Text style={styles.muted}>Couldn’t load your recipes: {error ?? search.error}</Text>
      ) : recipes.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>
            {q ? `No recipes match “${q}”` : myRecipes.length === 0 ? 'No recipes yet' : 'No recipes match this chip'}
          </Text>
          <Text style={styles.muted}>
            {q
              ? chip !== 'All'
                ? `Try a different word, or check the ${chip} chip isn’t hiding it.`
                : 'Try a different word.'
              : 'Recipes you add show up here.'}
          </Text>
          <View style={styles.emptyButtons}>
            {q ? <Button label="Clear search" onPress={clear} /> : null}
            <Button label="Add a recipe" primary href="/add-recipe" />
          </View>
        </View>
      ) : (
        <>
          <Grid minItemWidth={phone ? 150 : 180} gap={16}>
            {recipes.slice(0, shown).map((r) => (
              <RecipeCard key={r.id} recipe={r} note={q ? matchLabel(hitFor.get(r.id)) : null} bookId="all" />
            ))}
          </Grid>
          {recipes.length > shown && (
            <View style={styles.more}>
              <Button label="Show more" onPress={() => setShown(shown + PAGE_SIZE)} />
              <Text style={styles.muted}>
                Showing {shown} of {recipes.length}
              </Text>
            </View>
          )}
        </>
      )}

      {saving && (
        <SaveBookDialog
          filter={{ q }}
          count={recipes.length}
          suggestedName={q ? q.charAt(0).toUpperCase() + q.slice(1) : ''}
          onClose={() => setSaving(false)}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  h1: { fontFamily: fonts.headingBold, fontSize: 34, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.text, flexShrink: 1 },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  resultsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.primaryTint,
  },
  barActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 },
  empty: {
    paddingVertical: 32,
    paddingHorizontal: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontFamily: fonts.headingSemibold, fontSize: 18, color: colors.text, textAlign: 'center' },
  emptyButtons: { flexDirection: 'row', gap: 8, marginTop: 8 },
  more: { alignItems: 'center', gap: 8 },
});
