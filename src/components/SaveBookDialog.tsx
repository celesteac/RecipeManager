import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { createBook } from '@/lib/books';
import { useLibrary } from '@/lib/library';
import { useMyProfile } from '@/lib/profile';
import { cleanFilter, describeFilter, type RecipeFilter } from '@/lib/recipeFilter';
import { colors, fonts } from '@/theme';
import { HoverButton } from './HoverButton';
import { Icon } from './Icon';
import { Button } from './ui';

const SHARING = { private: 'Private', friends: 'Friends', public: 'Public' } as const;

/** "Save as a smart book": name, description, and the rules it will use. Opens the new book when saved. */
export function SaveBookDialog({
  filter,
  count,
  onClose,
  suggestedName = '',
}: {
  filter: RecipeFilter;
  count: number;
  onClose: () => void;
  suggestedName?: string;
}) {
  const { user } = useAuth();
  const { profile } = useMyProfile();
  const library = useLibrary();
  const [name, setName] = useState(suggestedName);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = cleanFilter(filter);
  const rules = describeFilter(clean);
  const any = clean.match === 'any' && (clean.rules?.length ?? 0) > 1;

  const save = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const id = await createBook({ name, description, kind: 'smart', filter: clean, cover: { kind: 'first' } }, user.id);
      await library.reload();
      onClose();
      router.push(`/book/${id}` as Href);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} aria-label="Close">
        <Pressable style={styles.dialog} onPress={() => {}} role="dialog" aria-label="Save as a smart book">
          <View style={styles.head}>
            <View style={{ flexShrink: 1, gap: 2 }}>
              <Text role="heading" aria-level={2} style={styles.title}>
                Save as a smart book
              </Text>
              <Text style={styles.muted}>It keeps itself up to date as your recipes change.</Text>
            </View>
            <HoverButton onPress={onClose} label="Close" style={({ hovered }) => [styles.close, hovered && { backgroundColor: colors.hover }]}>
              <Icon name="close" size={18} color={colors.text} />
            </HoverButton>
          </View>

          <Text style={styles.label}>Book name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            aria-label="Book name"
            placeholder="e.g. Quick chicken dinners"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            onSubmitEditing={save}
          />
          <Text style={styles.label}>
            Description <Text style={styles.optional}>(optional)</Text>
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            aria-label="Description"
            placeholder="What's this book for?"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, { height: 60, paddingTop: 10, textAlignVertical: 'top' }]}
          />

          <View style={styles.summary}>
            <Text style={styles.summaryHead}>
              {rules.length === 0 ? 'Shows every recipe.' : `Shows recipes that match ${any ? 'any' : 'all'} of:`}
            </Text>
            {rules.map((r) => (
              <View key={r} style={styles.bullet}>
                <View style={styles.dot} />
                <Text style={styles.body}>{r}</Text>
              </View>
            ))}
            <Text style={styles.small}>
              {count} {count === 1 ? 'recipe' : 'recipes'} today ·{' '}
              <Text style={{ fontFamily: fonts.semibold }}>{SHARING[profile?.defaultBookVisibility ?? 'private']}</Text> (your
              default for new books)
            </Text>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.buttons}>
            <Button label="Cancel" onPress={onClose} />
            <Button label={saving ? 'Saving…' : 'Save book'} primary disabled={saving || !name.trim()} onPress={save} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(31,38,32,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 },
  title: { fontFamily: fonts.headingBold, fontSize: 22, color: colors.text },
  close: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginTop: 6 },
  optional: { fontFamily: fonts.regular, color: colors.textMuted },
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
  summary: { marginTop: 10, padding: 14, borderRadius: 12, backgroundColor: colors.placeholder, gap: 6 },
  summaryHead: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft, marginTop: 4 },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  error: { fontFamily: fonts.medium, fontSize: 13, color: colors.danger },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
});
