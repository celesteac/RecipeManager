import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { addToCollection, removeFromCollection } from '@/lib/books';
import { useDismiss } from '@/lib/useDismiss';
import { useLibrary } from '@/lib/library';
import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { HoverLink } from './HoverLink';
import { Icon } from './Icon';

/**
 * "In collections: [Date Night ×]  [+ Add to collection]" on a recipe you own.
 * The button opens a list of your collections to tick, over the page.
 */
export function CollectionsRow({ recipeId }: { recipeId: string }) {
  const library = useLibrary();
  const [open, setOpen] = useState(false);
  const popRef = useDismiss(open, () => setOpen(false));
  const narrow = useWindowDimensions().width < 500;
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inBooks = library.collectionsWith(recipeId);
  const collections = library.books.filter((b) => b.kind === 'collection');
  const q = find.trim().toLowerCase();
  const shown = collections.filter((b) => !q || b.name.toLowerCase().includes(q));

  const toggle = async (bookId: string, on: boolean) => {
    setBusy(bookId);
    setError(null);
    try {
      if (on) await removeFromCollection(bookId, recipeId);
      else await addToCollection(bookId, recipeId, library.findBook(bookId)?.memberIds.length ?? 0);
      await library.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.row}>
      <Text style={styles.label}>In collections:</Text>
      {inBooks.map((b) => (
        <View key={b.id} style={styles.chip}>
          <HoverLink href={`/book/${b.id}` as Href} style={() => styles.chipLink}>
            <Icon name="book" size={14} color={colors.primaryDark} />
            <Text style={styles.chipText}>{b.name}</Text>
          </HoverLink>
          <HoverButton onPress={() => toggle(b.id, true)} label={`Take it out of ${b.name}`} style={() => styles.chipX}>
            <Icon name="close" size={14} color={colors.primaryDark} />
          </HoverButton>
        </View>
      ))}
      {/* On phones the list hangs from the whole row, so it fits on screen. */}
      <View ref={popRef} style={{ position: narrow ? 'static' : 'relative', zIndex: 40 }}>
        <HoverButton
          onPress={() => setOpen(!open)}
          style={({ hovered }) => [styles.addBtn, hovered && { backgroundColor: colors.hover }]}
        >
          <Icon name="book" size={14} color={colors.text} />
          <Text style={styles.addText}>+ Add to collection</Text>
        </HoverButton>
        {open && (
          <View style={[styles.pop, narrow && styles.popNarrow]} role="dialog" aria-label="Your collections">
            <Text style={styles.popHead}>Your collections</Text>
            {collections.length > 4 && (
              <View style={styles.find}>
                <Icon name="search" size={16} color={colors.textMuted} />
                <TextInput
                  value={find}
                  onChangeText={setFind}
                  placeholder="Find a collection"
                  placeholderTextColor={colors.textMuted}
                  aria-label="Find a collection"
                  style={styles.findInput}
                />
              </View>
            )}
            {collections.length === 0 && <Text style={styles.small}>You don’t have any collections yet.</Text>}
            {shown.map((b) => {
              const on = b.memberIds.includes(recipeId);
              return (
                <HoverButton
                  key={b.id}
                  onPress={() => toggle(b.id, on)}
                  disabled={busy === b.id}
                  style={({ hovered }) => [styles.item, (on || hovered) && { backgroundColor: on ? colors.primaryTint : colors.hover }]}
                >
                  <View role="checkbox" aria-checked={on} aria-label={b.name} style={[styles.check, on && styles.checkOn]}>
                    {on && <Icon name="check" size={13} color={colors.bg} />}
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <Text style={styles.small}>
                    {b.count} {b.count === 1 ? 'recipe' : 'recipes'}
                  </Text>
                </HoverButton>
              );
            })}
            <View style={styles.sep} />
            <HoverButton
              onPress={() => {
                setOpen(false);
                router.push(`/new-book?kind=collection&recipe=${recipeId}` as Href);
              }}
              style={({ hovered }) => [styles.item, hovered && { backgroundColor: colors.hover }]}
            >
              <Text style={styles.newText}>+ New collection</Text>
            </HoverButton>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Text style={styles.note}>Smart books pick recipes up from their filters, so they aren’t listed here.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6, zIndex: 40 },
  label: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    paddingLeft: 10,
    paddingRight: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
  },
  chipLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryDark },
  chipX: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  addText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  popNarrow: { top: '100%', marginTop: 6, left: 0, right: 0, width: 'auto' },
  pop: {
    position: 'absolute',
    top: 38,
    left: 0,
    width: 320,
    padding: 10,
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    zIndex: 40,
  },
  popHead: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.66,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginBottom: 4,
    marginLeft: 4,
  },
  find: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 8,
    marginBottom: 4,
  },
  findInput: { flex: 1, minWidth: 0, height: '100%', fontFamily: fonts.regular, fontSize: 14, color: colors.text, outlineStyle: 'none' } as object,
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8 },
  check: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemName: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  sep: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  newText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  error: { fontFamily: fonts.medium, fontSize: 12, color: colors.danger, marginHorizontal: 4 },
  note: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, marginHorizontal: 4, marginTop: 2 },
});
