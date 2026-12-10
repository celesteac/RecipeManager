import { type Href } from 'expo-router';
import { Children, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { LibraryBook } from '@/lib/library';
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
  maxRows,
}: {
  children: ReactNode;
  minItemWidth: number;
  gap: number;
  columns?: number;
  /** Show only this many rows of children. */
  maxRows?: number;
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
        Children.toArray(children)
          .slice(0, maxRows ? cols * maxRows : undefined)
          .map((child, i) => (
            <View key={i} style={{ width: itemWidth }}>
              {child}
            </View>
          ))}
    </View>
  );
}

/** A recipe book card: light sage cover over a dark sage name strip. */
export function BookCard({
  name,
  meta,
  href,
  compact,
  coverUrl,
}: {
  name: string;
  meta: string;
  href: Href;
  compact?: boolean;
  coverUrl?: string | null;
}) {
  return (
    <HoverLink
      href={href}
      style={({ hovered, pressed }) => [styles.bookCard, (hovered || pressed) && styles.cardHover]}
    >
      <View style={[styles.bookCover, { height: compact ? 84 : 120 }]}>
        {coverUrl ? (
          <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Cover of ${name}`} />
        ) : (
          <Icon name="book" size={22} color={colors.text} />
        )}
      </View>
      <View style={[styles.bookBody, compact && styles.bookBodyCompact]}>
        <Text style={[styles.bookName, compact && { fontSize: 14 }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.bookMeta, compact && { fontSize: 11 }]} numberOfLines={2}>
          {meta}
        </Text>
      </View>
    </HoverLink>
  );
}

/** Book card with the live recipe count, e.g. "3 recipes · dinner · ≤ 30 min". */
export function LibraryBookCard({ book, compact }: { book: LibraryBook; compact?: boolean }) {
  const count = `${book.count} ${book.count === 1 ? 'recipe' : 'recipes'}`;
  return (
    <BookCard
      name={book.name}
      meta={book.summary ? `${count} · ${book.summary}` : count}
      href={`/book/${book.id}` as Href}
      compact={compact}
      coverUrl={book.coverUrl}
    />
  );
}

/** A recipe card: cover photo (or a cream placeholder) over a sage strip with the title, time and tags. */
export function RecipeCard({
  recipe,
  showTime = true,
  note,
  bookId,
}: {
  recipe: RecipeSummary;
  showTime?: boolean;
  /** A small line under the tags, e.g. "Matches: Ingredient: chicken broth". */
  note?: string | null;
  /** Adds ?book= to the link, for the recipe page's breadcrumb. */
  bookId?: string;
}) {
  return (
    <HoverLink
      href={(bookId ? `/recipe/${recipe.id}?book=${bookId}` : `/recipe/${recipe.id}`) as Href}
      style={({ hovered, pressed }) => [styles.recipeCard, (hovered || pressed) && styles.cardHover]}
    >
      <View>
        <View style={styles.recipePhoto}>
          {recipe.coverUrl ? (
            <Image
              source={{ uri: recipe.coverUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              accessibilityLabel={`Photo of ${recipe.title}`}
            />
          ) : (
            <Text style={styles.recipePhotoText}>Photo</Text>
          )}
        </View>
        {recipe.favorite && (
          <View style={styles.favBadge} aria-label="Favorite">
            <Icon name="heart" size={14} color={colors.surface} filled />
          </View>
        )}
      </View>
      <View style={styles.recipeBody}>
        <Text style={styles.recipeTitle} numberOfLines={2}>
          {recipe.title}
        </Text>
        <View style={styles.recipeMeta}>
          {showTime && recipe.totalMinutes != null && <Text style={styles.recipeTime}>{recipe.totalMinutes} min</Text>}
          {recipe.tags.slice(0, 2).map((t) => (
            <Tag key={t} label={t} />
          ))}
        </View>
        {note ? (
          <Text style={styles.recipeNote} numberOfLines={1}>
            {note}
          </Text>
        ) : null}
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

  cardHover: { transform: [{ translateY: -2 }], shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },

  bookCard: {
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 14,
    overflow: 'hidden',
  },
  bookCover: {
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  bookCoverText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },
  bookBody: { paddingTop: 12, paddingHorizontal: 14, paddingBottom: 14, gap: 3 },
  bookBodyCompact: { paddingTop: 8, paddingHorizontal: 10, paddingBottom: 10, gap: 2 },
  bookName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.bg },
  bookMeta: { fontFamily: fonts.regular, fontSize: 12, color: colors.onPrimaryMuted },

  recipeCard: {
    backgroundColor: colors.sage,
    borderWidth: 2,
    borderColor: colors.sage,
    borderRadius: 14,
    overflow: 'hidden',
  },
  recipePhoto: { height: 130, overflow: 'hidden', backgroundColor: colors.placeholder, alignItems: 'center', justifyContent: 'center' },
  recipePhotoText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSoft },
  recipeBody: { paddingTop: 10, paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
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
  recipeNote: { fontFamily: fonts.regular, fontSize: 11, color: colors.textSoft },
  recipeTime: { fontFamily: fonts.regular, fontSize: 12, color: colors.text },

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
