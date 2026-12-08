import { type Href } from 'expo-router';
import { Children, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { RecipeBook } from '@/data/sampleData';
import type { RecipeSummary } from '@/lib/recipes';
import { colors, fonts } from '@/theme';
import { HoverLink } from './HoverLink';
import { Icon } from './Icon';

type PressState = { pressed: boolean; hovered?: boolean };

/**
 * Responsive grid, like CSS `repeat(auto-fill, minmax(minItemWidth, 1fr))`.
 * Pass `columns` to force a column count (the phone mockup uses 2).
 */
export function Grid({
  children,
  minItemWidth,
  gap,
  columns,
}: {
  children: ReactNode;
  minItemWidth: number;
  gap: number;
  columns?: number;
}) {
  const [width, setWidth] = useState(0);
  const cols = columns ?? Math.max(1, Math.floor((width + gap) / (minItemWidth + gap)));
  const itemWidth = width > 0 ? (width - gap * (cols - 1)) / cols : 0;

  return (
    <View
      style={[styles.grid, { gap }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 &&
        Children.map(children, (child) => <View style={{ width: itemWidth }}>{child}</View>)}
    </View>
  );
}

function PhotoPlaceholder({ height, label, rounded }: { height: number; label: string; rounded?: boolean }) {
  return (
    <View style={[styles.placeholder, { height }, rounded && { borderRadius: 12 }]}>
      <Icon name="book" size={22} color={colors.textMuted} />
      <Text style={styles.placeholderText}>{label}</Text>
    </View>
  );
}

export function BookCard({ book, compact }: { book: RecipeBook; compact?: boolean }) {
  return (
    <HoverLink href={`/book/${book.id}` as Href}
        style={({ hovered, pressed }) => [
          styles.bookCard,
          (hovered || pressed) && styles.bookCardHover,
        ]}
      >
        <PhotoPlaceholder height={compact ? 84 : 120} label="Cover photo" />
        <View style={[styles.bookBody, compact && styles.bookBodyCompact]}>
          <Text style={[styles.bookName, compact && { fontSize: 14 }]} numberOfLines={1}>
            {book.name}
          </Text>
          <Text style={[styles.bookMeta, compact && { fontSize: 11 }]} numberOfLines={2}>
            {book.recipeCount} recipes · {book.filterSummary}
          </Text>
        </View>
      </HoverLink>
  );
}

export function RecipeCard({ recipe }: { recipe: RecipeSummary }) {
  return (
    <HoverLink href={`/recipe/${recipe.id}` as Href} style={({ pressed }) => [styles.recipeCard, pressed && { opacity: 0.8 }]}>
        <View>
          <PhotoPlaceholder height={130} label="Photo" rounded />
          {recipe.favorite && (
            <View style={styles.favBadge} aria-label="Favorite">
              <Icon name="heart" size={14} color={colors.surface} filled />
            </View>
          )}
        </View>
        <Text style={styles.recipeTitle} numberOfLines={2}>
          {recipe.title}
        </Text>
        <View style={styles.recipeMeta}>
          {recipe.totalMinutes != null && <Text style={styles.recipeTime}>{recipe.totalMinutes} min</Text>}
          {recipe.tags.slice(0, 2).map((t) => (
            <Tag key={t} label={t} />
          ))}
        </View>
      </HoverLink>
  );
}

export function Tag({ label }: { label: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.tagText}>{label}</Text>
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ hovered }: PressState) => [
        styles.chip,
        hovered && !selected && { backgroundColor: colors.hover },
        selected && styles.chipOn,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },

  placeholder: {
    backgroundColor: colors.placeholder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  placeholderText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textMuted },

  bookCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    overflow: 'hidden',
  },
  bookCardHover: { borderColor: colors.borderStrong, transform: [{ translateY: -1 }] },
  bookBody: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 3 },
  bookBodyCompact: { paddingTop: 8, paddingHorizontal: 10, paddingBottom: 10, gap: 2 },
  bookName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  bookMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

  recipeCard: { gap: 8 },
  recipeTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  recipeMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  favBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeTime: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

  tag: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: colors.tagBg,
    justifyContent: 'center',
  },
  tagText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.tagText },

  chip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  chipTextOn: { color: colors.surface },
});
