import { type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { RecipeSummary } from '@/lib/recipes';
import { formatMinutes } from '@/lib/recipeFilter';
import { colors, fonts } from '@/theme';
import { DragList } from './DragList';
import { HoverButton } from './HoverButton';
import { HoverLink } from './HoverLink';
import { Icon } from './Icon';
import { Tag } from './RecipeCards';
import { MentionText } from './UserChip';

const COLUMNS = [
  { key: 'name', label: 'Name', width: 240 },
  { key: 'tags', label: 'Tags', width: 180 },
  { key: 'time', label: 'Total time', width: 96 },
  { key: 'servings', label: 'Servings', width: 84 },
  { key: 'kitchen', label: 'From the kitchen of', width: 160 },
  { key: 'fav', label: 'Favorite', width: 72 },
  { key: 'made', label: 'Made', width: 64 },
] as const;

/**
 * The table view of recipes (book pages, Filters). Scrolls sideways inside
 * its box on narrow screens. Pass onMove to show drag handles, and onRemove
 * for a Remove button on each row (collections).
 */
export function RecipeTable({
  recipes,
  bookId,
  wide,
  onMove,
  onRemove,
}: {
  recipes: RecipeSummary[];
  /** Adds ?book= to recipe links, for the recipe page's breadcrumb. */
  bookId?: string;
  wide: boolean;
  onMove?: (from: number, to: number) => void;
  onRemove?: (r: RecipeSummary) => void;
}) {
  const row = (r: RecipeSummary, handle: ReactNode) => (
    <View role="row" style={styles.tr}>
      {onMove && <View style={styles.handleCell}>{handle}</View>}
      <View role="cell" style={cell(COLUMNS[0].width)}>
        <HoverLink
          href={(bookId ? `/recipe/${r.id}?book=${bookId}` : `/recipe/${r.id}`) as Href}
          style={({ hovered }) => [styles.nameCell, hovered && { opacity: 0.75 }]}
        >
          <View style={styles.thumb} aria-hidden>
            {r.coverUrl && <Image source={{ uri: r.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
          </View>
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
        {r.totalMinutes != null ? formatMinutes(r.totalMinutes) : '—'}
      </Text>
      <Text role="cell" style={[styles.td, cell(COLUMNS[3].width)]} numberOfLines={1}>
        {r.servings ?? '—'}
      </Text>
      <View role="cell" style={[cell(COLUMNS[4].width), { overflow: 'hidden' }]}>
        {r.fromKitchenOf ? <MentionText text={r.fromKitchenOf} style={styles.td} size={13} /> : <Text style={styles.td}>—</Text>}
      </View>
      <View role="cell" style={cell(COLUMNS[5].width)}>
        {r.favorite && (
          <View aria-label="Favorite">
            <Icon name="heart" size={16} color={colors.heart} filled />
          </View>
        )}
      </View>
      <View role="cell" style={cell(COLUMNS[6].width)}>
        {r.madeIt && (
          <View aria-label="Made it">
            <Icon name="check" size={16} color={colors.primary} />
          </View>
        )}
      </View>
      {onRemove && (
        <View role="cell" style={styles.removeCell}>
          <HoverButton
            onPress={() => onRemove(r)}
            label={`Remove ${r.title} from this book`}
            style={({ hovered }) => [styles.removeBtn, hovered && { backgroundColor: colors.hover }]}
          >
            <Icon name="close" size={14} color={colors.text} />
            <Text style={styles.removeText}>Remove</Text>
          </HoverButton>
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.tableBox}>
      <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
        <View role="table" style={{ flexGrow: 1, minWidth: wide ? '100%' : undefined }}>
          <View role="row" style={[styles.tr, styles.thead]}>
            {onMove && <View style={styles.handleCell} />}
            {COLUMNS.map((c) => (
              <Text key={c.key} role="columnheader" style={[styles.th, cell(c.width)]}>
                {c.label}
              </Text>
            ))}
            {onRemove && <View style={styles.removeCell} />}
          </View>
          {onMove ? (
            <DragList
              items={recipes}
              keyOf={(r) => r.id}
              gap={0}
              onMove={onMove}
              renderItem={(r, i, handle) => (
                <View style={[styles.rowBg, i < recipes.length - 1 && styles.trBorder]}>{row(r, handle)}</View>
              )}
            />
          ) : (
            recipes.map((r, i) => (
              <View key={r.id} style={i < recipes.length - 1 && styles.trBorder}>
                {row(r, null)}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// Columns share extra width on wide screens and keep their minimum on narrow ones.
const cell = (width: number) => ({ flexGrow: width, flexBasis: width, minWidth: width, paddingHorizontal: 12 });

const styles = StyleSheet.create({
  tableBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  tr: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10 },
  rowBg: { backgroundColor: colors.surface },
  thead: { minHeight: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
  trBorder: { borderBottomWidth: 1, borderBottomColor: colors.hover },
  th: { fontFamily: fonts.bold, fontSize: 12, color: colors.textMuted },
  td: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 36, height: 36, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.sage },
  nameText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, flexShrink: 1 },
  tagCell: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  handleCell: { width: 36, alignItems: 'center', paddingLeft: 8 },
  removeCell: { width: 110, paddingHorizontal: 10 },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  removeText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
});
