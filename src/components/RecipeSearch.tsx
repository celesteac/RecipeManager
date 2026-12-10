import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { quickFilters, type QuickFilter } from '@/data/quickFilters';
import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { HoverLink } from './HoverLink';
import { Icon } from './Icon';
import { Chip } from './RecipeCards';

/** The search box with a clear (×) button, and the Filters button beside it. */
export function SearchRow({
  query,
  onChange,
  onSubmit,
  wide,
}: {
  query: string;
  onChange: (q: string) => void;
  onSubmit?: () => void;
  wide?: boolean;
}) {
  return (
    <View style={[styles.searchRow, wide && styles.searchRowWide]}>
      <View style={[styles.searchBox, query !== '' && { borderColor: colors.primary }]}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          placeholder="Search recipes, ingredients, tags"
          placeholderTextColor={colors.textMuted}
          aria-label="Search recipes"
          style={styles.searchInput}
          returnKeyType="search"
        />
        {query !== '' && (
          <HoverButton onPress={() => onChange('')} label="Clear search" style={({ hovered }) => [styles.clear, hovered && { backgroundColor: colors.hover }]}>
            <Icon name="close" size={16} color={colors.textMuted} />
          </HoverButton>
        )}
      </View>
      <HoverLink href="/filters" aria-label="Filters" style={() => [styles.filterButton, wide && styles.filterButtonWide]}>
        {wide ? <Text style={styles.filterButtonText}>Filters</Text> : <Icon name="filters" color={colors.text} />}
      </HoverLink>
    </View>
  );
}

/** The quick filter chips, with an optional note on the right ("Newest first · See all 42"). */
export function ChipRow({
  value,
  onChange,
  wide,
  right,
}: {
  value: QuickFilter;
  onChange: (f: QuickFilter) => void;
  wide: boolean;
  right?: React.ReactNode;
}) {
  return (
    <View style={[styles.chipRow, !wide && { flexDirection: 'column', alignItems: 'stretch' }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        style={wide ? { flexShrink: 1 } : styles.chipsBleed}
      >
        {quickFilters.map((f) => (
          <Chip key={f} label={f} selected={f === value} onPress={() => onChange(f)} />
        ))}
      </ScrollView>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
    outlineStyle: 'none',
  } as object,
  clear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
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

  chipRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  chips: { gap: 8, flexDirection: 'row' },
  chipsBleed: { marginHorizontal: -20, paddingHorizontal: 20, flexGrow: 0 },
  right: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
});
