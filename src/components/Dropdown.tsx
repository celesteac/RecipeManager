import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { Icon } from './Icon';

/**
 * A select box: shows the chosen option and opens a list under it.
 * `label` is the accessible name ("Rule 1 field").
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  style,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  style?: object;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={[{ position: 'relative' }, open && { zIndex: 50 }, style]}>
      <HoverButton
        onPress={() => setOpen(!open)}
        label={label}
        style={({ hovered }) => [styles.box, hovered && { borderColor: colors.primary }]}
      >
        <Text style={styles.text} numberOfLines={1}>
          {current?.label ?? ''}
        </Text>
        <Icon name="down" size={16} color={colors.textMuted} />
      </HoverButton>
      {open && (
        <View role="list" aria-label={label} style={styles.list}>
          {options.map((o) => (
            <HoverButton
              key={o.value}
              onPress={() => {
                setOpen(false);
                onChange(o.value);
              }}
              style={({ hovered }) => [styles.option, (hovered || o.value === value) && { backgroundColor: colors.hover }]}
            >
              <Text aria-selected={o.value === value} style={styles.text}>
                {o.label}
              </Text>
            </HoverButton>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  text: { fontFamily: fonts.regular, fontSize: 14, color: colors.text, flexShrink: 1 },
  list: {
    position: 'absolute',
    top: 44,
    left: 0,
    right: 0,
    minWidth: 160,
    paddingVertical: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    zIndex: 50,
  },
  option: { paddingVertical: 9, paddingHorizontal: 12 },
});
