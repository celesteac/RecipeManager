import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useDismiss } from '@/lib/useDismiss';
import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { Icon } from './Icon';

/**
 * A select box: shows the chosen option and opens a list under it.
 * `label` is the accessible name ("Rule 1 field").
 * Pressing outside or Escape closes it. On web, with the box focused, the
 * up and down arrow keys move through the options, and Enter or Space picks.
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
  const [active, setActive] = useState(0);
  const current = options.find((o) => o.value === value);
  const ref = useDismiss(open, () => setOpen(false));

  // Keyboard on web: arrows open the list and move the highlight; Enter or
  // Space picks it; Tab closes it. Only while focus is inside this dropdown.
  const state = useRef({ open, active, options, value, onChange });
  state.current = { open, active, options, value, onChange };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const node = ref.current as unknown as HTMLElement | null;
      if (!node || !node.contains(document.activeElement)) return;
      const s = state.current;
      const n = s.options.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const step = e.key === 'ArrowDown' ? 1 : -1;
        if (!s.open) {
          setActive(Math.max(0, s.options.findIndex((o) => o.value === s.value)));
          setOpen(true);
        } else setActive((a) => (a + step + n) % n);
      } else if ((e.key === 'Enter' || e.key === ' ') && s.open) {
        setOpen(false);
        s.onChange(s.options[s.active].value);
      } else if (e.key === 'Tab') {
        setOpen(false);
        return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ref]);

  return (
    <View ref={ref} style={[{ position: 'relative' }, open && { zIndex: 50 }, style]}>
      <HoverButton
        onPress={() => {
          if (!open) setActive(Math.max(0, options.findIndex((o) => o.value === value)));
          setOpen(!open);
        }}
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
          {options.map((o, i) => (
            <Pressable
              key={o.value}
              onPress={() => {
                setOpen(false);
                onChange(o.value);
              }}
              onHoverIn={() => setActive(i)}
              focusable={false}
              style={[
                styles.option,
                o.value === value && { backgroundColor: colors.hover },
                i === active && styles.optionActive,
              ]}
            >
              <Text aria-selected={o.value === value} style={[styles.text, i === active && { fontFamily: fonts.semibold }]}>
                {o.label}
              </Text>
            </Pressable>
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
  optionActive: { backgroundColor: colors.primaryTint },
});
