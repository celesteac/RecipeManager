import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { useLibrary } from '@/lib/library';
import { instructionSteps } from '@/lib/recipeDetail';
import {
  blankHeading,
  blankIngredient,
  importFromUrl,
  pickCoverPhoto,
  saveDraft,
  useTags,
  validateDraft,
  type IngredientDraft,
  type RecipeDraft,
} from '@/lib/recipeForm';
import type { Visibility } from '@/lib/recipes';
import { colors, fonts } from '@/theme';
import { DragList } from './DragList';
import { HoverButton } from './HoverButton';
import { Icon, type IconName } from './Icon';
import { Button, Section, useIsWide } from './ui';
import { MentionInput } from './MentionInput';

type Props = {
  initial: RecipeDraft;
  /** Add page shows the import bar and "Save and add another". */
  mode: 'add' | 'edit';
  cancelHref: Href;
  /** Edit page: the Delete button at the bottom. */
  footerStart?: ReactNode;
  onAddAnother?: () => void;
  /** Edit page: ⌘/Ctrl+Shift+Backspace asks to delete. */
  onDeleteShortcut?: () => void;
  /** Escape pressed (closes the delete confirmation). */
  onEscape?: () => void;
};

const isMac = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';

/** The add/edit recipe form from the web mockups: import bar, then two columns. */
export function RecipeForm({ initial, mode, cancelHref, footerStart, onAddAnother, onDeleteShortcut, onEscape }: Props) {
  const { user } = useAuth();
  const library = useLibrary();
  const wide = useIsWide();
  const { tags, createTag } = useTags();
  const [d, setD] = useState<RecipeDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<'web' | 'blank'>(mode === 'add' ? 'web' : 'blank');
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newTag, setNewTag] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [extra, setExtra] = useState({ materials: !!initial.materials, nutrition: !!initial.nutrition });
  /** Row to focus once it mounts (new rows from Enter or the add buttons). */
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const setNutrition = (key: string, value: string) =>
    setD((prev) => {
      const next: Record<string, unknown> = { ...(prev.nutrition ?? {}), [key]: value };
      if (!value.trim()) delete next[key];
      return { ...prev, nutrition: Object.keys(next).length ? next : null };
    });
  const set = <K extends keyof RecipeDraft>(k: K, v: RecipeDraft[K]) => setD((prev) => ({ ...prev, [k]: v }));
  const setIng = (i: number, patch: Partial<IngredientDraft>) =>
    setD((prev) => ({ ...prev, ingredients: prev.ingredients.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  /** Move row `from` so it ends up at index `to` (drag and the arrow buttons). */
  const moveIngTo = (from: number, to: number) =>
    setD((prev) => {
      if (to < 0 || to >= prev.ingredients.length || to === from) return prev;
      const list = [...prev.ingredients];
      const [row] = list.splice(from, 1);
      list.splice(to, 0, row);
      return { ...prev, ingredients: list };
    });
  const moveIng = (i: number, by: -1 | 1) => moveIngTo(i, i + by);
  /** Insert a blank ingredient after row i (or at the end) and focus it. */
  const addIngAfter = (i?: number) => {
    const row = blankIngredient();
    setD((prev) => {
      const list = [...prev.ingredients];
      list.splice(i == null ? list.length : i + 1, 0, row);
      return { ...prev, ingredients: list };
    });
    setFocusKey(row.key);
  };
  const addHeading = () => {
    const h = blankHeading();
    setD((prev) => ({ ...prev, ingredients: [...prev.ingredients, h, blankIngredient()] }));
    setFocusKey(h.key);
  };
  const removeIng = (i: number) =>
    setD((prev) => ({
      ...prev,
      ingredients: prev.ingredients.length > 1 ? prev.ingredients.filter((_, j) => j !== i) : [blankIngredient()],
    }));

  /** Pasting several lines into an ingredient name splits them into rows. */
  const pasteIntoName = (i: number, text: string) => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return setIng(i, { name: text });
    setD((prev) => {
      const list = [...prev.ingredients];
      list.splice(i, 1, ...lines.map((name) => ({ ...blankIngredient(), name })));
      return { ...prev, ingredients: list };
    });
  };

  const runImport = async () => {
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportMsg(null);
    try {
      const res = await importFromUrl(importUrl.trim(), d);
      setD(res.draft);
      setImportMsg({ ok: true, text: res.summary });
    } catch (e) {
      setImportMsg({ ok: false, text: (e as Error).message });
    } finally {
      setImporting(false);
    }
  };

  const pickCover = async () => {
    try {
      const cover = await pickCoverPhoto();
      if (cover) setD((prev) => ({ ...prev, cover, coverChanged: true }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const addTag = async () => {
    if (!newTag?.trim() || !user) return setNewTag(null);
    try {
      const id = await createTag(newTag, user.id);
      setD((prev) => ({ ...prev, tagIds: prev.tagIds.includes(id) ? prev.tagIds : [...prev.tagIds, id] }));
      setNewTag(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const save = async (another = false) => {
    if (!user) return;
    const problems = validateDraft(d);
    if (problems.length) return setError(problems.join(' '));
    setSaving(true);
    setError(null);
    try {
      const id = await saveDraft(d, user.id);
      await library.reload();
      if (another && onAddAnother) {
        onAddAnother();
      } else {
        router.replace(`/recipe/${id}` as Href);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // Keyboard shortcuts (web). A ref keeps the handler pointing at the latest save().
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      } else if (mod && e.shiftKey && (e.key === 'Backspace' || e.key === 'Delete') && onDeleteShortcut) {
        e.preventDefault();
        onDeleteShortcut();
      } else if (e.key === 'Escape') {
        onEscape?.();
      }
    };
    // Capture phase, so text fields can't swallow the shortcut first.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onDeleteShortcut, onEscape]);

  const actions = (
    <View style={styles.row8}>
      <Button label="Cancel" href={cancelHref} />
      <Button label={saving ? 'Saving…' : mode === 'add' ? 'Save recipe' : 'Save changes'} primary onPress={() => save()} disabled={saving} />
    </View>
  );

  const left = (
    <View style={[styles.col, wide && { flex: 1 }]}>
      <Section title="Details" style={{ zIndex: 10 }}>
        <View style={styles.cover}>
          {d.cover?.previewUrl ? (
            <Image source={{ uri: d.cover.previewUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="Cover photo" />
          ) : (
            <Text style={styles.coverText}>Cover photo</Text>
          )}
          <View style={styles.row8}>
            <Button small label={d.cover ? 'Replace' : 'Add photo'} icon="camera" onPress={pickCover} />
            {d.cover && <Button small label="Remove" onPress={() => setD((p) => ({ ...p, cover: null, coverChanged: true }))} />}
          </View>
        </View>
        <Field label="Title" value={d.title} onChange={(v) => set('title', v)} placeholder="e.g. Lemon Garlic Chicken" />
        <Field label="Description" value={d.description} onChange={(v) => set('description', v)} placeholder="A short intro shown under the title" multiline rows={2} />
        <KitchenField value={d.fromKitchenOf} onChange={(v) => set('fromKitchenOf', v)} />
        <Field label="Source URL" value={d.sourceUrl} onChange={(v) => set('sourceUrl', v)} placeholder="https://…" hint="Where this recipe came from. Optional." keyboard="url" />
      </Section>
      <Section title="Time and servings">
        <View style={styles.row10}>
          <Field label="Prep (minutes)" value={d.prepMinutes} onChange={(v) => set('prepMinutes', v)} placeholder="0" keyboard="number" flex />
          <Field label="Cook (minutes)" value={d.cookMinutes} onChange={(v) => set('cookMinutes', v)} placeholder="0" keyboard="number" flex />
          <Field label="Total (minutes)" value={d.totalMinutes} onChange={(v) => set('totalMinutes', v)} placeholder="0" keyboard="number" flex />
        </View>
        <View style={styles.row10}>
          <Field label="Servings" value={d.servings} onChange={(v) => set('servings', v)} placeholder="4" flex />
          <View style={{ flex: 1 }} />
        </View>
      </Section>
      <Section>
        <SectionHead title="Tags" hint="Recipes are added to books that filter on these" />
        <View style={styles.chips}>
          {tags.map((t) => {
            const on = d.tagIds.includes(t.id);
            return (
              <Chip
                key={t.id}
                label={t.name}
                on={on}
                onPress={() => set('tagIds', on ? d.tagIds.filter((x) => x !== t.id) : [...d.tagIds, t.id])}
              />
            );
          })}
          {newTag == null ? (
            <Chip label="+ New tag" dashed onPress={() => setNewTag('')} />
          ) : (
            <TextInput
              autoFocus
              value={newTag}
              onChangeText={setNewTag}
              onSubmitEditing={addTag}
              onBlur={addTag}
              placeholder="Tag name"
              placeholderTextColor={colors.textMuted}
              aria-label="New tag name"
              style={[styles.input, styles.tagInput]}
            />
          )}
        </View>
      </Section>
      <Section title="Sharing">
        <View style={[styles.row10, { alignItems: 'center' }]}>
          <Segmented<Visibility>
            options={[
              ['private', 'Private'],
              ['friends', 'Friends'],
              ['public', 'Public'],
            ]}
            value={d.visibility}
            onChange={(v) => set('visibility', v)}
            label="Who can see this recipe"
          />
          <Text style={styles.hint}>{VISIBILITY_HINT[d.visibility]}</Text>
        </View>
      </Section>
    </View>
  );

  const steps = instructionSteps(d.instructions);
  const right = (
    <View style={[styles.col, wide && { flex: 1.6 }]}>
      <Section>
        <SectionHead title="Ingredients" hint={Platform.OS === 'web' ? 'Enter adds the next ingredient. Paste a list into a name to split it.' : 'Paste a list into a name to split it.'} />
        {wide && (
          <View style={styles.ingHead} aria-hidden>
            <View style={{ width: 22 }} />
            <Text style={[styles.colLabel, { width: 64 }]}>Qty</Text>
            <Text style={[styles.colLabel, { width: 84 }]}>Unit</Text>
            <Text style={[styles.colLabel, { flex: 2 }]}>Ingredient</Text>
            <Text style={[styles.colLabel, { flex: 1.4 }]}>Note</Text>
            <View style={{ width: 108 }} />
          </View>
        )}
        <DragList
          items={d.ingredients}
          keyOf={(ing) => ing.key}
          gap={wide ? 6 : 14}
          onMove={moveIngTo}
          renderItem={(ing, i, handle) =>
            ing.heading ? (
              <View style={[styles.ingRow, i > 0 && { marginTop: 10 }]}>
                {handle}
                <TextInput
                  aria-label={`Subheading ${i + 1}`}
                  value={ing.name}
                  onChangeText={(v) => setIng(i, { name: v })}
                  autoFocus={ing.key === focusKey}
                  onSubmitEditing={() => addIngAfter(i)}
                  placeholder="Subheading, e.g. Sauce"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.small, styles.headingInput]}
                />
                <IconButton icon="up" label={`Move subheading ${i + 1} up`} onPress={() => moveIng(i, -1)} disabled={i === 0} />
                <IconButton icon="down" label={`Move subheading ${i + 1} down`} onPress={() => moveIng(i, 1)} disabled={i === d.ingredients.length - 1} />
                <IconButton icon="close" label={`Remove subheading ${i + 1}`} onPress={() => removeIng(i)} />
              </View>
            ) : (
            <View style={[styles.ingRow, !wide && styles.ingRowNarrow]}>
              {handle}
              <TextInput autoFocus={ing.key === focusKey} onSubmitEditing={() => addIngAfter(i)} aria-label={`Ingredient ${i + 1} quantity`} value={ing.quantity} onChangeText={(v) => setIng(i, { quantity: v })} placeholder="Qty" placeholderTextColor={colors.textMuted} style={[styles.input, styles.small, { width: 64 }]} />
              <TextInput onSubmitEditing={() => addIngAfter(i)} aria-label={`Ingredient ${i + 1} unit`} value={ing.unit} onChangeText={(v) => setIng(i, { unit: v })} placeholder="Unit" placeholderTextColor={colors.textMuted} style={[styles.input, styles.small, { width: 84 }]} />
              <TextInput onSubmitEditing={() => addIngAfter(i)} aria-label={`Ingredient ${i + 1} name`} value={ing.name} onChangeText={(v) => pasteIntoName(i, v)} placeholder="Ingredient" placeholderTextColor={colors.textMuted} style={[styles.input, styles.small, wide ? { flex: 2, minWidth: 0 } : styles.fullRow]} />
              <TextInput onSubmitEditing={() => addIngAfter(i)} aria-label={`Ingredient ${i + 1} note`} value={ing.note} onChangeText={(v) => setIng(i, { note: v })} placeholder="Note" placeholderTextColor={colors.textMuted} style={[styles.input, styles.small, wide ? { flex: 1.4, minWidth: 0 } : { flex: 1, minWidth: 0 }]} />
              <IconButton icon="up" label={`Move ingredient ${i + 1} up`} onPress={() => moveIng(i, -1)} disabled={i === 0} />
              <IconButton icon="down" label={`Move ingredient ${i + 1} down`} onPress={() => moveIng(i, 1)} disabled={i === d.ingredients.length - 1} />
              <IconButton icon="close" label={`Remove ingredient ${i + 1}`} onPress={() => removeIng(i)} />
            </View>
            )
          }
        />
        <View style={styles.row8}>
          <Pressable role="button" onPress={() => addIngAfter()} style={styles.textBtn}>
            <Text style={styles.textBtnLabel}>+ Add ingredient</Text>
          </Pressable>
          <Pressable role="button" onPress={addHeading} style={styles.textBtn}>
            <Text style={styles.textBtnLabel}>+ Add subheading</Text>
          </Pressable>
        </View>
      </Section>
      <Section>
        <SectionHead title="Instructions" hint="One step per line. Step numbers are added for you." />
        <View style={styles.toolbar}>
          <View style={{ flex: 1 }} />
          <Segmented<'write' | 'preview'>
            options={[
              ['write', 'Write'],
              ['preview', 'Preview'],
            ]}
            value={preview ? 'preview' : 'write'}
            onChange={(v) => setPreview(v === 'preview')}
            label="Instructions view"
          />
        </View>
        {preview ? (
          <View style={{ gap: 12, minHeight: 120 }}>
            {steps.length === 0 ? (
              <Text style={styles.hint}>Nothing to preview yet.</Text>
            ) : (
              steps.map((s, i) => (
                <View key={i} style={styles.step}>
                  <View style={styles.stepNum}>
                    <Text style={styles.stepNumText}>{i + 1}</Text>
                  </View>
                  <Text style={[styles.body, { flex: 1 }]}>{s.replace(/\*\*(.+?)\*\*/g, '$1')}</Text>
                </View>
              ))
            )}
          </View>
        ) : (
          <Field label="Steps" value={d.instructions} onChange={(v) => set('instructions', v)} placeholder={'Preheat the oven to 400°F.\nSeason the chicken with salt and pepper.\nRoast for 25 minutes.'} multiline rows={8} />
        )}
      </Section>
      <Section title="Notes">
        <Field label="Notes" value={d.notes} onChange={(v) => set('notes', v)} placeholder="Tips, swaps, what you changed" multiline rows={3} />
        {extra.materials && (
          <Field label="Materials" value={d.materials} onChange={(v) => set('materials', v)} placeholder="Sheet pan, 10-inch skillet…" multiline rows={2} />
        )}
        {(!extra.materials || !extra.nutrition) && (
          <View style={[styles.chips, { alignItems: 'center' }]}>
            <Text style={styles.hint}>Add a section:</Text>
            {!extra.materials && <Chip label="+ Materials" onPress={() => setExtra((x) => ({ ...x, materials: true }))} />}
            {!extra.nutrition && <Chip label="+ Nutrition" onPress={() => setExtra((x) => ({ ...x, nutrition: true }))} />}
          </View>
        )}
      </Section>
      {extra.nutrition && (
        <Section>
          <SectionHead title="Nutrition" hint="Per serving. Optional." />
          <View style={styles.row10}>
            {nutritionKeys(d.nutrition).map((k) => (
              <View key={k} style={{ flexBasis: 140, flexGrow: 1 }}>
                <Field
                  label={NUTRITION_LABELS[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}
                  value={String(d.nutrition?.[k] ?? '')}
                  onChange={(v) => setNutrition(k, v)}
                  placeholder={NUTRITION_PLACEHOLDERS[k] ?? ''}
                />
              </View>
            ))}
          </View>
        </Section>
      )}
    </View>
  );

  return (
    <View style={{ gap: 20 }}>
      <View style={styles.header}>
        <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 26 }]}>
          {mode === 'add' ? 'Add a recipe' : 'Edit recipe'}
        </Text>
        {actions}
      </View>

      {mode === 'add' && (
        <>
          <View style={styles.sources}>
            <SourceCard icon="link" title="From a website" sub="Paste a recipe link" on={source === 'web'} onPress={() => setSource('web')} narrow={!wide} />
            <SourceCard icon="camera" title="From a photo" sub="Coming soon" disabled narrow={!wide} />
            <SourceCard icon="chat" title="With AI" sub="Coming soon" disabled narrow={!wide} />
            <SourceCard icon="file" title="Blank" sub="Type it in yourself" on={source === 'blank'} onPress={() => setSource('blank')} narrow={!wide} />
          </View>
          {source === 'web' && (
            <Section style={{ paddingVertical: 16 }}>
              <Text nativeID="import-url-label" style={styles.label}>
                Paste a recipe URL
              </Text>
              <View style={styles.row8}>
                <TextInput
                  aria-labelledby="import-url-label"
                  value={importUrl}
                  onChangeText={setImportUrl}
                  onSubmitEditing={runImport}
                  placeholder="https://…"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  keyboardType="url"
                  style={[styles.input, { flexGrow: 1, flexBasis: 280, height: 44 }]}
                />
                <Button label={importing ? 'Importing…' : 'Import'} primary onPress={runImport} disabled={importing || !importUrl.trim()} />
              </View>
              {importing && <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />}
              {importMsg && (
                <View style={[styles.notice, !importMsg.ok && styles.noticeError]}>
                  {importMsg.ok && <Icon name="check" size={18} color={colors.primaryDark} />}
                  <Text style={[styles.noticeText, !importMsg.ok && { color: colors.heart }]}>{importMsg.text}</Text>
                </View>
              )}
            </Section>
          )}
        </>
      )}

      <View style={[styles.columns, wide && { flexDirection: 'row', alignItems: 'flex-start' }]}>
        {left}
        {right}
      </View>

      {error && (
        <View style={[styles.notice, styles.noticeError]} role="alert">
          <Text style={[styles.noticeText, { color: colors.heart }]}>{error}</Text>
        </View>
      )}
      <View style={styles.footer}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>{footerStart}</View>
        <Button label="Cancel" href={cancelHref} />
        {mode === 'add' && onAddAnother && <Button label="Save and add another" onPress={() => save(true)} disabled={saving} />}
        <Button label={saving ? 'Saving…' : mode === 'add' ? 'Save recipe' : 'Save changes'} primary onPress={() => save()} disabled={saving} />
      </View>
      {Platform.OS === 'web' && (
        <Text style={[styles.hint, { textAlign: 'right' }]}>
          Shortcuts: {MOD}+S save · Enter in an ingredient adds another
          {onDeleteShortcut ? ` · ${MOD}+Shift+Backspace delete` : ''}
        </Text>
      )}
    </View>
  );
}

// Standard nutrition fields, named like the schema.org keys the importer produces.
const NUTRITION_LABELS: Record<string, string> = {
  calories: 'Calories',
  protein: 'Protein',
  carbohydrate: 'Carbs',
  fat: 'Fat',
  fiber: 'Fiber',
  sugar: 'Sugar',
  sodium: 'Sodium',
};
const NUTRITION_PLACEHOLDERS: Record<string, string> = {
  calories: '450 kcal',
  protein: '30 g',
  carbohydrate: '40 g',
  fat: '18 g',
  fiber: '5 g',
  sugar: '6 g',
  sodium: '800 mg',
};
/** The standard fields, then any others the recipe already has (e.g. saturated_fat from an import). */
function nutritionKeys(n: Record<string, unknown> | null) {
  const base = Object.keys(NUTRITION_LABELS);
  const extra = Object.keys(n ?? {}).filter((k) => !base.includes(k) && k !== 'serving_size');
  return [...base, ...extra];
}

export const VISIBILITY_HINT: Record<Visibility, string> = {
  private: 'Only you can see it.',
  friends: 'Your friends can see and copy it.',
  public: 'Public recipes can be copied by anyone.',
};

// ---------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------

let fieldSeq = 0;

function KitchenField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [id] = useState(() => `field-${fieldSeq++}`);
  return (
    <View style={{ gap: 6, zIndex: 10 }}>
      <Text nativeID={id} style={styles.label}>
        From the kitchen of
      </Text>
      <MentionInput value={value} onChange={onChange} labelledBy={id} placeholder="Whose recipe is this? Type @ to tag a friend (optional)" />
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  multiline,
  rows = 1,
  mono,
  flex,
  keyboard,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  rows?: number;
  mono?: boolean;
  flex?: boolean;
  keyboard?: 'url' | 'number';
}) {
  const [id] = useState(() => `field-${fieldSeq++}`);
  return (
    <View style={[{ gap: 6 }, flex && { flex: 1, minWidth: 90 }]}>
      <Text nativeID={id} style={styles.label}>
        {label}
      </Text>
      <TextInput
        aria-labelledby={id}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline={multiline}
        numberOfLines={multiline ? rows : undefined}
        keyboardType={keyboard === 'number' ? 'number-pad' : keyboard === 'url' ? 'url' : 'default'}
        autoCapitalize={keyboard ? 'none' : 'sentences'}
        style={[
          styles.input,
          multiline && { height: undefined, minHeight: 22 * rows + 22, paddingVertical: 10, textAlignVertical: 'top' },
          mono && { fontFamily: Platform.select({ web: 'ui-monospace, Menlo, Consolas, monospace', default: undefined }) },
        ]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function SectionHead({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={styles.sectionHead}>
      <Text role="heading" aria-level={2} style={styles.sectionTitle}>
        {title}
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function Chip({ label, on, dashed, onPress }: { label: string; on?: boolean; dashed?: boolean; onPress: () => void }) {
  return (
    <HoverButton
      onPress={onPress}
      style={({ hovered }) => [
        styles.chip,
        dashed && { borderStyle: 'dashed' },
        hovered && !on && { backgroundColor: colors.hover },
        on && styles.chipOn,
      ]}
    >
      <Text style={[styles.chipText, on && { color: colors.bg }]} aria-checked={on}>
        {label}
      </Text>
    </HoverButton>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View role="radiogroup" aria-label={label} style={styles.segmented}>
      {options.map(([v, text]) => {
        const on = v === value;
        return (
          <Pressable key={v} role="radio" aria-checked={on} onPress={() => onChange(v)} style={[styles.segment, on && styles.segmentOn]}>
            <Text style={[styles.segmentText, on && { color: colors.bg }]}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function IconButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <HoverButton
      onPress={onPress}
      disabled={disabled}
      label={label}
      style={({ hovered }) => [styles.iconBtn, hovered && !disabled && { backgroundColor: colors.hover }, disabled && { opacity: 0.35 }]}
    >
      <Icon name={icon} size={16} color={colors.textMuted} />
    </HoverButton>
  );
}

function SourceCard({
  icon,
  title,
  sub,
  on,
  disabled,
  narrow,
  onPress,
}: {
  narrow?: boolean;
  icon: IconName;
  title: string;
  sub: string;
  on?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <HoverButton
      onPress={onPress ?? (() => {})}
      disabled={disabled}
      style={({ hovered }) => [
        styles.source,
        narrow && { flexBasis: 140, minHeight: 60, paddingVertical: 8, gap: 8 },
        on && styles.sourceOn,
        hovered && !on && !disabled && { backgroundColor: colors.hover },
        disabled && { opacity: 0.55 },
      ]}
    >
      <Icon name={icon} size={24} color={colors.primary} />
      <View style={{ gap: 2, flexShrink: 1 }}>
        <Text style={styles.sourceTitle}>{title}</Text>
        <Text style={styles.sourceSub}>{sub}</Text>
      </View>
    </HoverButton>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  row8: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row10: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  columns: { gap: 16 },
  col: { gap: 16, minWidth: 0 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'flex-end' },

  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  source: {
    flexGrow: 1,
    flexBasis: 200,
    minHeight: 76,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sourceOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primaryTint },
  sourceTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  sourceSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSoft },

  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.text, lineHeight: 23 },
  input: {
    height: 42,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  small: { height: 38, paddingHorizontal: 10, fontSize: 14, borderRadius: 8 },
  headingInput: { flex: 1, minWidth: 0, fontFamily: fonts.headingSemibold, fontSize: 15, backgroundColor: colors.primaryTint, borderColor: colors.primaryTint },
  fullRow: { flexBasis: '100%', flexGrow: 1 },

  cover: {
    height: 200,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.placeholder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  coverText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },

  sectionHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontFamily: fonts.headingSemibold, fontSize: 19, color: colors.text },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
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
  tagInput: { height: 32, borderRadius: 16, width: 140, fontSize: 13 },

  segmented: { flexDirection: 'row', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 10, overflow: 'hidden' },
  segment: { height: 38, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: colors.surface },
  segmentOn: { backgroundColor: colors.primary },
  segmentText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },

  ingHead: { flexDirection: 'row', gap: 6 },
  colLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  ingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ingRowNarrow: { flexWrap: 'wrap' },
  iconBtn: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  textBtn: { alignSelf: 'flex-start', height: 36, justifyContent: 'center', paddingHorizontal: 4 },
  textBtnLabel: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },

  toolbar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 },
  step: { flexDirection: 'row', gap: 12 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },

  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.primaryTint,
  },
  noticeError: { backgroundColor: '#F6E0DC' },
  noticeText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.primaryDark },
});
