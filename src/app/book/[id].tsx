import { Link, Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { HoverButton } from '@/components/HoverButton';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/People';
import { Segmented } from '@/components/RecipeForm';
import { Grid, RecipeCard } from '@/components/RecipeCards';
import { RecipeTable } from '@/components/RecipeTable';
import { Breadcrumb, Button, Page, canPrint, printPage, shareLink, useIsWide } from '@/components/ui';
import { useDismiss } from '@/lib/useDismiss';
import { deleteBook, removeFromCollection, reorderCollection, updateBook } from '@/lib/books';
import { recipesInBook, useLibrary } from '@/lib/library';
import { describeFilter } from '@/lib/recipeFilter';
import type { RecipeSummary, Visibility } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

type Sort = 'own' | 'recent' | 'name' | 'time';
const SORT_LABELS: Record<Sort, string> = { own: 'Your order', recent: 'Recently added', name: 'Name', time: 'Total time' };
const PAGE_SIZE = 25;
const SHARING_HINT: Record<Visibility, string> = {
  private: 'Only you can see it.',
  friends: 'Your friends can see it on your profile, with the recipes in it they can already open.',
  public: 'Anyone can see it on your profile, with the recipes in it they can already open.',
};
const BOOK_SHARING = { private: 'private', friends: 'shared with friends', public: 'public' } as const;

/** A recipe book: a collection you picked by hand, or a smart book that fills itself from a filter. */
export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const phone = width < 600;
  const library = useLibrary();
  const book = id === 'all' ? undefined : library.findBook(id);
  const collection = book?.kind === 'collection';

  const [view, setView] = useState<'table' | 'cards'>(phone ? 'cards' : 'table');
  const [sort, setSort] = useState<Sort>('own');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const menuRef = useDismiss(menu, () => setMenu(false));
  const [editing, setEditing] = useState<'name' | 'description' | 'sharing' | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  // The collection's order while a reorder or removal is saving.
  const [order, setOrder] = useState<string[] | null>(null);
  useEffect(() => setOrder(null), [book?.memberIds]);

  const recipes = useMemo(() => {
    if (!book) return [];
    const list = recipesInBook(order ? { memberIds: order } : book, library.recipes);
    if (sort === 'recent') list.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'time') list.sort((a, b) => (a.totalMinutes ?? Infinity) - (b.totalMinutes ?? Infinity));
    return list;
  }, [library.recipes, book, order, sort]);

  if (id === 'all') return <Redirect href="/recipes" />;
  if (!book) {
    return (
      <Page>
        <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: library.loading ? 'Loading…' : 'Not found' }]} />
        {!library.loading && (
          <>
            <Text style={styles.h1}>Recipe book not found</Text>
            <Link href="/" style={styles.link}>
              Back to recipes
            </Link>
          </>
        )}
      </Page>
    );
  }

  const rules = describeFilter(book.filter);
  const anyRules = book.filter.match === 'any' && (book.filter.rules?.length ?? 0) > 1;
  const sorts: Sort[] = collection ? ['own', 'recent', 'name', 'time'] : ['own', 'name', 'time', 'recent'];
  const sortLabel = (s: Sort) => (s === 'own' && !collection ? (book.filter.q ? 'Best match' : 'Recently added') : SORT_LABELS[s]);
  const nextSort = () => setSort(sorts[(sorts.indexOf(sort) + 1) % sorts.length]);
  const canDrag = collection && sort === 'own' && view === 'table';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await library.reload();
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = () =>
    run(async () => {
      if (editing === 'name') await updateBook(book.id, { name: draft });
      else if (editing === 'sharing') await updateBook(book.id, { visibility: draft as Visibility });
      else await updateBook(book.id, { description: draft });
      setEditing(null);
    });

  const move = (from: number, to: number) => {
    const ids = recipes.map((r) => r.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    setOrder(ids);
    run(() => reorderCollection(book.id, ids));
  };

  const remove = (r: RecipeSummary) => {
    setOrder(recipes.map((x) => x.id).filter((x) => x !== r.id));
    run(() => removeFromCollection(book.id, r.id));
  };

  const destroy = async () => {
    setBusy(true);
    try {
      await deleteBook(book.id);
      await library.reload();
      router.replace('/');
    } catch (e) {
      setToast((e as Error).message);
      setBusy(false);
    }
  };

  const menuItems = [
    { label: 'Rename', onPress: () => (setMenu(false), setDraft(book.name), setEditing('name')) },
    { label: 'Edit description', onPress: () => (setMenu(false), setDraft(book.description ?? ''), setEditing('description')) },
    { label: 'Sharing', onPress: () => (setMenu(false), setDraft(book.visibility), setEditing('sharing')) },
    ...(collection ? [] : [{ label: 'Edit filter', onPress: () => (setMenu(false), router.push(`/filters?book=${book.id}` as Href)) }]),
    { label: 'Delete book…', danger: true, onPress: () => (setMenu(false), setConfirmDelete(true)) },
  ];

  return (
    <Page gap={18}>
      <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: book.name }]} />

      <View style={[styles.titleRow, { zIndex: 20 }]}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text role="heading" aria-level={1} style={[styles.h1, phone && { fontSize: 26 }]}>
            {book.name}
          </Text>
          <Text style={styles.muted}>
            {recipes.length} {recipes.length === 1 ? 'recipe' : 'recipes'} · {collection ? 'collection' : 'smart book'} ·{' '}
            {BOOK_SHARING[book.visibility]}
          </Text>
          {book.description ? <Text style={styles.body}>{book.description}</Text> : null}
        </View>
        <View style={styles.actions}>
          <Button label="Share book" onPress={async () => setToast(await shareLink(`/book/${book.id}`, book.name))} />
          {canPrint && <Button label="Export PDF" onPress={printPage} />}
          <View ref={menuRef} style={{ position: 'relative', zIndex: 30 }}>
            <Button label="Edit ▾" icon="edit" onPress={() => setMenu(!menu)} />
            <Menu open={menu} items={menuItems} />
          </View>
          <Button label="+ Add recipe" primary href="/add-recipe" />
        </View>
      </View>
      {toast ? <Text style={styles.toast}>{toast}</Text> : null}

      {editing && (
        <View style={styles.editBox}>
          <Text style={styles.label}>{editing === 'name' ? 'Book name' : editing === 'sharing' ? 'Who can see this book?' : 'Description'}</Text>
          {editing === 'sharing' ? (
            <View style={{ gap: 6 }}>
              <Segmented<Visibility>
                options={[
                  ['private', 'Private'],
                  ['friends', 'Friends'],
                  ['public', 'Public'],
                ]}
                value={draft as Visibility}
                onChange={setDraft}
                label="Book sharing"
              />
              <Text style={styles.muted}>
                {collection
                  ? SHARING_HINT[draft as Visibility]
                  : 'Smart books are only ever shown to you, so this has no effect yet.'}
              </Text>
            </View>
          ) : (
          <TextInput
            value={draft}
            onChangeText={setDraft}
            autoFocus
            multiline={editing === 'description'}
            aria-label={editing === 'name' ? 'Book name' : 'Description'}
            onSubmitEditing={editing === 'name' ? saveEdit : undefined}
            style={[styles.input, editing === 'description' && { height: 70, paddingTop: 10, textAlignVertical: 'top' }]}
          />
          )}
          <View style={styles.actions}>
            <Button small label={busy ? 'Saving…' : 'Save'} primary disabled={busy || (editing === 'name' && !draft.trim())} onPress={saveEdit} />
            <Button small label="Cancel" onPress={() => setEditing(null)} />
          </View>
        </View>
      )}

      {confirmDelete && (
        <View style={styles.danger}>
          <Text style={[styles.body, { flexShrink: 1 }]}>
            Delete “{book.name}”?{' '}
            {collection
              ? `The ${recipes.length} ${recipes.length === 1 ? 'recipe stays' : 'recipes stay'} in your library. Only the book is removed.`
              : 'Your recipes stay in your library. Only the saved filter is removed.'}
          </Text>
          <View style={styles.actions}>
            <Button label="Keep it" onPress={() => setConfirmDelete(false)} />
            <Button label={busy ? 'Deleting…' : 'Delete book'} danger disabled={busy} onPress={destroy} />
          </View>
        </View>
      )}

      {!collection && (
        <View style={styles.filterBar}>
          <Text style={styles.filterLabel}>Filter: match {anyRules ? 'any' : 'all'}</Text>
          {rules.length === 0 && <Text style={styles.muted}>every recipe</Text>}
          {rules.map((r) => (
            <View key={r} style={styles.rule}>
              <Text style={styles.ruleText}>{r}</Text>
            </View>
          ))}
          <Link href={`/filters?book=${book.id}` as Href} style={styles.link}>
            Edit filter
          </Link>
        </View>
      )}

      <View style={styles.toolbar}>
        {collection ? (
          <Text style={[styles.muted, { flexShrink: 1 }]}>
            {canDrag ? 'Drag the handles to reorder. ' : ''}Removing a recipe only takes it out of this book.
          </Text>
        ) : (
          <View />
        )}
        <View style={styles.actions}>
          <View role="group" aria-label="View" style={styles.segmented}>
            {(['table', 'cards'] as const).map((v) => (
              <HoverButton
                key={v}
                onPress={() => setView(v)}
                style={({ hovered }) => [styles.segment, view === v ? styles.segmentOn : hovered && { backgroundColor: colors.hover }]}
              >
                <Icon name={v === 'table' ? 'table' : 'grid'} size={16} color={view === v ? colors.bg : colors.text} />
                <Text style={[styles.segmentText, view === v && { color: colors.bg }]}>{v === 'table' ? 'Table' : 'Cards'}</Text>
              </HoverButton>
            ))}
          </View>
          <Button small label={`Sort: ${sortLabel(sort)}`} onPress={nextSort} />
        </View>
      </View>

      {library.loading ? (
        <Text style={styles.muted}>Loading your recipes…</Text>
      ) : library.error ? (
        <Text style={styles.muted}>Couldn’t load your recipes: {library.error}</Text>
      ) : recipes.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No recipes in this book yet</Text>
          <Text style={styles.muted}>
            {collection
              ? 'Add recipes from any recipe page with “Add to collection”.'
              : 'Recipes that match this book’s filter show up here automatically.'}
          </Text>
        </View>
      ) : view === 'table' ? (
        <RecipeTable
          recipes={recipes.slice(0, shown)}
          bookId={book.id}
          wide={wide}
          onMove={canDrag ? move : undefined}
          onRemove={collection ? remove : undefined}
        />
      ) : (
        <Grid minItemWidth={phone ? 150 : 200} gap={16}>
          {recipes.slice(0, shown).map((r) => (
            <RecipeCard key={r.id} recipe={r} bookId={book.id} />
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

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  toast: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, flexShrink: 1, maxWidth: '100%' },
  input: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
  },
  editBox: { gap: 8, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  danger: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.dangerTint,
  },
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
  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 10, overflow: 'hidden' },
  segment: { height: 36, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface },
  segmentOn: { backgroundColor: colors.text },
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
