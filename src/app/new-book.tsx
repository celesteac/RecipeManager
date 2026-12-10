import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { FilterRules } from '@/components/FilterRules';
import { HoverButton } from '@/components/HoverButton';
import { Icon, type IconName } from '@/components/Icon';
import { Grid } from '@/components/RecipeCards';
import { Breadcrumb, Button, Page } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { createBook, type CoverChoice } from '@/lib/books';
import { useLibrary } from '@/lib/library';
import { useMyProfile } from '@/lib/profile';
import { useRecipeSearch, type RecipeFilter } from '@/lib/recipeFilter';
import { pickCoverPhoto } from '@/lib/recipeForm';
import type { RecipeSummary } from '@/lib/recipes';
import { colors, fonts } from '@/theme';

const SHARING = { private: 'Private', friends: 'Friends', public: 'Public' } as const;

/** New recipe book: a collection (you pick the recipes) or a smart book (a saved filter). `?kind=` picks one. */
export default function NewBookScreen() {
  const params = useLocalSearchParams<{ kind?: string; recipe?: string }>();
  const { user } = useAuth();
  const { profile } = useMyProfile();
  const library = useLibrary();
  const { width } = useWindowDimensions();
  const narrow = width < 700;

  const [kind, setKind] = useState<'collection' | 'smart'>(params.kind === 'smart' ? 'smart' : 'collection');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [cover, setCover] = useState<'first' | 'upload' | 'blank'>('first');
  const [upload, setUpload] = useState<{ asset: Extract<CoverChoice, { kind: 'upload' }>['asset']; previewUrl: string } | null>(null);
  const [filter, setFilter] = useState<RecipeFilter>({ match: 'all', rules: [] });
  const [picked, setPicked] = useState<string[]>(params.recipe ? [params.recipe] : []);
  const [find, setFind] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Smart: what the filter matches right now. Collection: the recipes you ticked, in order.
  const search = useRecipeSearch(filter, library.recipes);
  const byId = useMemo(() => new Map(library.recipes.map((r) => [r.id, r])), [library.recipes]);
  const matches: RecipeSummary[] = search.hits
    ? search.hits.map((h) => byId.get(h.id)).filter((r): r is RecipeSummary => !!r)
    : library.recipes;
  const first = kind === 'smart' ? matches[0] : picked.map((id) => byId.get(id))[0];
  const previewUrl = cover === 'upload' ? upload?.previewUrl : cover === 'first' ? first?.coverUrl : null;

  const choose = async () => {
    setCover('upload');
    const c = await pickCoverPhoto();
    if (c?.kind === 'local') setUpload({ asset: c.asset, previewUrl: c.previewUrl });
  };

  const create = async () => {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const coverChoice: CoverChoice =
        cover === 'upload' && upload ? { kind: 'upload', asset: upload.asset } : cover === 'first' ? { kind: 'first' } : { kind: 'blank' };
      const id = await createBook({ name, description, kind, filter, cover: coverChoice, recipeIds: picked }, user.id);
      await library.reload();
      router.replace(`/book/${id}` as Href);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const q = find.trim().toLowerCase();
  const choices = library.recipes.filter((r) => !q || r.title.toLowerCase().includes(q));

  return (
    <Page maxWidth={880} gap={18}>
      <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: 'New recipe book' }]} />
      <Text role="heading" aria-level={1} style={styles.h1}>
        New recipe book
      </Text>

      <View style={styles.panel}>
        <Text style={styles.label}>Name</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          aria-label="Name"
          placeholder={kind === 'smart' ? 'e.g. Quick chicken dinners' : 'e.g. Date Night'}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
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

        <Text style={styles.label}>
          Cover photo <Text style={styles.optional}>(optional)</Text>
        </Text>
        <View role="radiogroup" aria-label="Cover photo" style={styles.radios}>
          <Radio label="Use the first recipe’s photo" on={cover === 'first'} onPress={() => setCover('first')} />
          <Radio label="Upload a photo" on={cover === 'upload'} onPress={choose} />
          <Radio label="Leave it blank" on={cover === 'blank'} onPress={() => setCover('blank')} />
        </View>
        <View style={[styles.coverRow, narrow && { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <Pressable
            onPress={cover === 'upload' ? choose : undefined}
            style={[styles.coverCard, cover === 'upload' && !upload && styles.coverDrop]}
            aria-label={cover === 'upload' ? 'Choose a cover photo' : undefined}
          >
            <View style={styles.coverImage}>
              {previewUrl ? (
                <Image source={{ uri: previewUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              ) : cover === 'upload' ? (
                <View style={{ alignItems: 'center', gap: 4 }}>
                  <Icon name="camera" size={22} color={colors.textSoft} />
                  <Text style={styles.coverHint}>Add a cover photo</Text>
                </View>
              ) : null}
            </View>
            {!(cover === 'upload' && !upload) && (
              <View style={styles.coverName}>
                <Text style={styles.coverNameText} numberOfLines={1}>
                  {name.trim() || 'Your book'}
                </Text>
              </View>
            )}
          </Pressable>
          <Text style={[styles.muted, { flexShrink: 1 }]}>
            {cover === 'upload'
              ? upload
                ? 'Click the cover to pick a different photo.'
                : 'Click to pick a photo. A blank cover shows the plain light sage card.'
              : cover === 'first'
                ? first?.coverUrl
                  ? 'Preview: the book card uses the first recipe’s photo, and follows it if the order changes.'
                  : 'The book card will use the first recipe’s photo once it has one.'
                : 'Preview: the book card shows a plain light sage cover.'}
          </Text>
        </View>

        <Text style={styles.label}>What kind of book?</Text>
        <View style={[styles.kinds, narrow && { flexDirection: 'column' }]} role="radiogroup" aria-label="What kind of book?">
          <KindCard
            icon="book"
            title="Collection"
            sub="I pick the recipes. Add them here or later from any recipe page."
            on={kind === 'collection'}
            onPress={() => setKind('collection')}
          />
          <KindCard
            icon="filters"
            title="Smart book"
            sub="Recipes that match a filter. It updates itself as your recipes change."
            on={kind === 'smart'}
            onPress={() => setKind('smart')}
          />
        </View>
        <Text style={styles.muted}>
          New books are <Text style={{ fontFamily: fonts.semibold }}>{SHARING[profile?.defaultBookVisibility ?? 'private']}</Text>. You
          can change the default in Settings.
        </Text>
      </View>

      {kind === 'collection' ? (
        <View style={styles.panel}>
          <View style={styles.sectionHead}>
            <Text role="heading" aria-level={2} style={styles.h2}>
              Add recipes <Text style={styles.optional}>(optional)</Text>
            </Text>
            <Text style={styles.selected}>{picked.length} selected</Text>
          </View>
          <View style={styles.findBox}>
            <Icon name="search" size={18} color={colors.textMuted} />
            <TextInput
              value={find}
              onChangeText={setFind}
              placeholder="Search your recipes"
              placeholderTextColor={colors.textMuted}
              aria-label="Search your recipes"
              style={styles.findInput}
            />
          </View>
          {choices.length === 0 ? (
            <Text style={styles.muted}>{library.recipes.length === 0 ? 'You haven’t added any recipes yet.' : 'No recipes match.'}</Text>
          ) : (
            <Grid minItemWidth={240} gap={8}>
              {choices.map((r) => {
                const on = picked.includes(r.id);
                return (
                  <HoverButton
                    key={r.id}
                    onPress={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])}
                    style={({ hovered }) => [styles.pick, on && styles.pickOn, hovered && !on && { backgroundColor: colors.hover }]}
                  >
                    <View role="checkbox" aria-checked={on} aria-label={r.title} style={[styles.check, on && styles.checkOn]}>
                      {on && <Icon name="check" size={14} color={colors.bg} />}
                    </View>
                    <View style={styles.thumb}>
                      {r.coverUrl && <Image source={{ uri: r.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
                    </View>
                    <View style={{ flexShrink: 1 }}>
                      <Text style={styles.pickTitle} numberOfLines={1}>
                        {r.title}
                      </Text>
                      {r.totalMinutes != null && <Text style={styles.pickSub}>{r.totalMinutes} min</Text>}
                    </View>
                  </HoverButton>
                );
              })}
            </Grid>
          )}
          <Text style={styles.muted}>Recipes keep the order you tick them in. You can reorder them on the book page.</Text>
        </View>
      ) : (
        <View style={[styles.panel, { zIndex: 5 }]}>
          <Text role="heading" aria-level={2} style={styles.h2}>
            Choose the filter
          </Text>
          <FilterRules filter={filter} onChange={setFilter} addStyle="button" />
          <View style={styles.matchBar}>
            <Text style={styles.matchText}>
              {search.loading ? 'Finding recipes…' : `${matches.length} ${matches.length === 1 ? 'recipe matches' : 'recipes match'} right now`}
            </Text>
            <View style={styles.thumbs}>
              {matches.slice(0, 4).map((r) => (
                <View key={r.id} style={styles.thumbSmall}>
                  {r.coverUrl && <Image source={{ uri: r.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
                </View>
              ))}
              {matches.length > 4 && (
                <View style={[styles.thumbSmall, styles.more]}>
                  <Text style={styles.moreText}>+{matches.length - 4}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.footer}>
        <Button label="Cancel" href="/" />
        <Button
          label={saving ? 'Creating…' : kind === 'smart' ? 'Create smart book' : 'Create collection'}
          primary
          disabled={saving || !name.trim()}
          onPress={create}
        />
      </View>
    </Page>
  );
}

function Radio({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable role="radio" aria-checked={on} onPress={onPress} style={styles.radio}>
      <View style={[styles.radioDot, on && { borderColor: colors.primary }]}>{on && <View style={styles.radioInner} />}</View>
      <Text style={styles.body}>{label}</Text>
    </Pressable>
  );
}

function KindCard({ icon, title, sub, on, onPress }: { icon: IconName; title: string; sub: string; on: boolean; onPress: () => void }) {
  return (
    <HoverButton onPress={onPress} style={({ hovered }) => [styles.kind, on && styles.kindOn, hovered && !on && { backgroundColor: colors.hover }]}>
      <View role="radio" aria-checked={on} aria-label={title} style={[styles.radioDot, { marginTop: 2 }, on && { borderColor: colors.primary }]}>
        {on && <View style={styles.radioInner} />}
      </View>
      <View style={{ flexShrink: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name={icon} size={18} color={colors.text} />
          <Text style={styles.kindTitle}>{title}</Text>
        </View>
        <Text style={styles.body}>{sub}</Text>
      </View>
    </HoverButton>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 32, color: colors.text },
  h2: { fontFamily: fonts.headingSemibold, fontSize: 19, color: colors.text },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text, marginTop: 6 },
  optional: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  error: { fontFamily: fonts.medium, fontSize: 14, color: colors.danger },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 20, gap: 8 },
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
  radios: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  radioDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  coverCard: { width: 220, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primary },
  coverDrop: { borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: colors.placeholder },
  coverImage: { height: 84, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  coverHint: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
  coverName: { paddingVertical: 10, paddingHorizontal: 12 },
  coverNameText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.bg },
  kinds: { flexDirection: 'row', gap: 12 },
  kind: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  kindOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.primaryTint },
  kindTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selected: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  findBox: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    marginBottom: 4,
  },
  findInput: { flex: 1, minWidth: 0, height: '100%', fontFamily: fonts.regular, fontSize: 14, color: colors.text, outlineStyle: 'none' } as object,
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8 },
  pickOn: { backgroundColor: colors.primaryTint },
  check: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  thumb: { width: 40, height: 40, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.sage },
  pickTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  pickSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  matchBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.placeholder,
    marginTop: 8,
    zIndex: -1,
  },
  matchText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  thumbs: { flexDirection: 'row', gap: 6 },
  thumbSmall: { width: 36, height: 36, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.sage },
  more: { backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textSoft },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
