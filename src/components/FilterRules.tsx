import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { useTags } from '@/lib/recipeForm';
import { useDismiss } from '@/lib/useDismiss';
import { FIELD_ORDER, FIELDS, type RecipeFilter, type Rule, type RuleField } from '@/lib/recipeFilter';
import type { Visibility } from '@/lib/recipes';
import { colors, fonts } from '@/theme';
import { Dropdown } from './Dropdown';
import { MentionInput } from './MentionInput';
import { HoverButton } from './HoverButton';
import { Icon } from './Icon';
import { Segmented } from './RecipeForm';

/**
 * The rule builder from the Filters and New book mockups: "Show recipes that
 * match All / Any of these rules", one row per rule (field, operator, value),
 * and a way to add rules. `addStyle` 'chips' shows every field as a "+ Field"
 * chip (Filters page); 'button' shows one "+ Add rule" link (New book).
 */
export function FilterRules({
  filter,
  onChange,
  addStyle = 'chips',
}: {
  filter: RecipeFilter;
  onChange: (f: RecipeFilter) => void;
  addStyle?: 'chips' | 'button';
}) {
  const rules = filter.rules ?? [];
  const { width } = useWindowDimensions();
  const narrow = width < 700;
  const [picking, setPicking] = useState(false);

  const setRules = (next: Rule[]) => onChange({ ...filter, rules: next, match: filter.match ?? 'all' });
  const setRule = (i: number, r: Rule) => setRules(rules.map((x, j) => (j === i ? r : x)));
  const add = (field: RuleField) => {
    setRules([...rules, structuredClone(FIELDS[field].start)]);
    setPicking(false);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.matchRow}>
        <Text style={styles.text}>Show recipes that match</Text>
        <Segmented<'all' | 'any'>
          options={[
            ['all', 'All'],
            ['any', 'Any'],
          ]}
          value={filter.match ?? 'all'}
          onChange={(m) => onChange({ ...filter, match: m })}
          label="Match all or any rules"
        />
        <Text style={styles.text}>of these rules</Text>
      </View>

      {rules.map((r, i) => (
        // Later rows sit under earlier ones so an open list isn't hidden by the next row.
        <View key={i} style={[styles.row, narrow && styles.rowNarrow, { zIndex: rules.length - i }]}>
          <Dropdown<RuleField>
            value={r.field}
            options={FIELD_ORDER.map((f) => ({ value: f, label: FIELDS[f].label }))}
            onChange={(f) => f !== r.field && setRule(i, structuredClone(FIELDS[f].start))}
            label={`Rule ${i + 1} field`}
            style={narrow ? undefined : { flex: 3 }}
          />
          <Dropdown
            value={r.op}
            options={FIELDS[r.field].ops.map((o) => ({ value: o.op, label: o.label }))}
            onChange={(op) => setRule(i, { ...r, op } as Rule)}
            label={`Rule ${i + 1} condition`}
            style={narrow ? undefined : { flex: 3 }}
          />
          <View style={narrow ? undefined : { flex: 4 }}>
            <RuleValue rule={r} index={i} onChange={(v) => setRule(i, { ...r, value: v } as Rule)} />
          </View>
          <HoverButton
            onPress={() => setRules(rules.filter((_, j) => j !== i))}
            label={`Remove rule ${i + 1}`}
            style={({ hovered }) => [styles.remove, narrow && styles.removeNarrow, hovered && { backgroundColor: colors.hover }]}
          >
            <Icon name="close" size={16} color={colors.textMuted} />
          </HoverButton>
        </View>
      ))}

      {addStyle === 'chips' ? (
        <View style={styles.addBox}>
          <Text style={styles.addLabel}>Add a rule for</Text>
          <View style={styles.chips}>
            {FIELD_ORDER.map((f) => (
              <HoverButton
                key={f}
                onPress={() => add(f)}
                label={`Add a ${FIELDS[f].label} rule`}
                style={({ hovered }) => [styles.addChip, hovered && { backgroundColor: colors.hover }]}
              >
                <Text style={styles.addChipText}>+ {FIELDS[f].label}</Text>
              </HoverButton>
            ))}
          </View>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <HoverButton onPress={() => setPicking(!picking)} style={() => styles.addLink}>
            <Text style={styles.addLinkText}>+ Add rule</Text>
          </HoverButton>
          {picking && (
            <View style={styles.chips}>
              {FIELD_ORDER.map((f) => (
                <HoverButton
                  key={f}
                  onPress={() => add(f)}
                  label={`Add a ${FIELDS[f].label} rule`}
                  style={({ hovered }) => [styles.addChip, hovered && { backgroundColor: colors.hover }]}
                >
                  <Text style={styles.addChipText}>{FIELDS[f].label}</Text>
                </HoverButton>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

/** The value box of one rule, which depends on the field. */
function RuleValue({ rule, index, onChange }: { rule: Rule; index: number; onChange: (v: Rule['value']) => void }) {
  const kind = FIELDS[rule.field].kind;
  const label = `Rule ${index + 1} value`;
  switch (kind) {
    case 'tags':
      return <TagValue value={rule.value as string[]} onChange={onChange} label={label} />;
    case 'text':
      if (rule.field === 'from_kitchen_of')
        return (
          <MentionInput
            value={rule.value as string}
            onChange={onChange}
            label={label}
            placeholder="Name, or type @ for a friend"
          />
        );
      return (
        <TextInput
          value={rule.value as string}
          onChangeText={onChange}
          placeholder={rule.field === 'ingredient' ? 'e.g. chicken' : rule.field === 'title' ? 'e.g. soup' : 'e.g. Grandma'}
          placeholderTextColor={colors.textMuted}
          aria-label={label}
          style={styles.input}
        />
      );
    case 'minutes':
    case 'number':
    case 'days':
      return (
        <NumberValue
          value={rule.value as number}
          onChange={onChange}
          label={label}
          suffix={kind === 'minutes' ? 'min' : kind === 'days' ? (rule.op === 'within_days' ? 'days' : 'days ago') : ''}
        />
      );
    case 'yesno':
      return (
        <Dropdown<'yes' | 'no'>
          value={rule.value ? 'yes' : 'no'}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: rule.field === 'made_it' ? 'Not yet' : 'No' },
          ]}
          onChange={(v) => onChange(v === 'yes')}
          label={label}
        />
      );
    case 'owner':
      return (
        <Dropdown<'original' | 'copy'>
          value={rule.value as 'original' | 'copy'}
          options={[
            { value: 'original', label: 'Me (my own recipe)' },
            { value: 'copy', label: 'Someone else (a copy)' },
          ]}
          onChange={onChange}
          label={label}
        />
      );
    case 'sharing': {
      const on = rule.value as Visibility[];
      return (
        <View style={styles.inline} role="group" aria-label={label}>
          {(['private', 'friends', 'public'] as const).map((v) => {
            const sel = on.includes(v);
            return (
              <HoverButton
                key={v}
                onPress={() => onChange(sel ? on.filter((x) => x !== v) : [...on, v])}
                style={({ hovered }) => [styles.toggle, sel && styles.toggleOn, hovered && !sel && { backgroundColor: colors.hover }]}
              >
                <Text role="checkbox" aria-checked={sel} style={[styles.toggleText, sel && { color: colors.bg }]}>
                  {v === 'private' ? 'Private' : v === 'friends' ? 'Friends' : 'Public'}
                </Text>
              </HoverButton>
            );
          })}
        </View>
      );
    }
  }
}

function NumberValue({ value, onChange, label, suffix }: { value: number; onChange: (v: number) => void; label: string; suffix: string }) {
  const [text, setText] = useState(String(value));
  return (
    <View style={[styles.input, styles.inline, { paddingRight: 12 }]}>
      <TextInput
        value={text}
        onChangeText={(t) => {
          const clean = t.replace(/[^0-9]/g, '');
          setText(clean);
          if (clean !== '') onChange(Number(clean));
        }}
        inputMode="numeric"
        aria-label={label}
        style={styles.bareInput}
      />
      {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
    </View>
  );
}

/** Tag chips with × and an "Add…" box that suggests your tags. */
function TagValue({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const { tags } = useTags();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const add = (name: string) => {
    const clean = name.trim();
    if (clean && !value.some((v) => v.toLowerCase() === clean.toLowerCase())) onChange([...value, clean]);
    setText('');
  };
  const q = text.trim().toLowerCase();
  // Your tags, shown as soon as the box is focused, narrowed as you type.
  const suggestions = open
    ? tags
        .filter((t) => (!q || t.name.toLowerCase().includes(q)) && !value.some((v) => v.toLowerCase() === t.name.toLowerCase()))
        .slice(0, 10)
    : [];
  return (
    <View ref={ref} style={{ position: 'relative', zIndex: open ? 60 : undefined }}>
      <View style={[styles.input, styles.tagBox]}>
        {value.map((t) => (
          <View key={t} style={styles.tagChip}>
            <Text style={styles.tagChipText}>{t}</Text>
            <HoverButton onPress={() => onChange(value.filter((v) => v !== t))} label={`Remove ${t}`} style={() => ({})}>
              <Icon name="close" size={13} color={colors.tagText} />
            </HoverButton>
          </View>
        ))}
        <TextInput
          value={text}
          onChangeText={(t) => (t.endsWith(',') ? add(t.slice(0, -1)) : setText(t))}
          onSubmitEditing={() => add(text)}
          onFocus={() => setOpen(true)}
          submitBehavior="submit"
          placeholder="Add…"
          placeholderTextColor={colors.textMuted}
          aria-label={label}
          style={[styles.bareInput, { minWidth: 60 }]}
        />
      </View>
      {suggestions.length > 0 && (
        <View style={styles.suggest}>
          {suggestions.map((t) => (
            <HoverButton
              key={t.id}
              onPress={() => add(t.name)}
              style={({ hovered }) => [styles.suggestItem, hovered && { backgroundColor: colors.hover }]}
            >
              <Text style={styles.text}>{t.name}</Text>
            </HoverButton>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  text: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  matchRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowNarrow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingRight: 44,
  },
  remove: { width: 36, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  removeNarrow: { position: 'absolute', top: 10, right: 4 },
  input: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
  },
  bareInput: { flex: 1, minWidth: 0, height: 38, fontFamily: fonts.regular, fontSize: 14, color: colors.text, outlineStyle: 'none' } as object,
  suffix: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingVertical: 4 },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: colors.tagBg,
  },
  tagChipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.tagText },
  suggest: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 4,
    paddingVertical: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    zIndex: 50,
  },
  suggestItem: { paddingVertical: 8, paddingHorizontal: 12 },
  toggle: { height: 36, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: 'center' },
  toggleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },

  addBox: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, gap: 8, zIndex: -1 },
  addLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  addChipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  addLink: { alignSelf: 'flex-start', paddingVertical: 4 },
  addLinkText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
});
