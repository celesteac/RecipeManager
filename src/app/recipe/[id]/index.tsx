import { Link, router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { CollectionsRow } from '@/components/CollectionPicker';
import { Icon } from '@/components/Icon';
import { MentionText, UserChip } from '@/components/UserChip';
import { Breadcrumb, Button, Page, Section, canPrint, printPage, shareLink, useIsWide } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLibrary } from '@/lib/library';
import { deleteRecipe } from '@/lib/recipeForm';
import { cloneRecipe, formatIngredient, instructionSteps, useRecipe } from '@/lib/recipeDetail';
import { colors, fonts } from '@/theme';

/** Single recipe page. `?book=<id>` adds that book to the breadcrumb. */
export default function RecipeScreen() {
  const { id, book: bookId } = useLocalSearchParams<{ id: string; book?: string }>();
  const { user } = useAuth();
  const wide = useIsWide();
  const { recipe, loading, error, toggleFavorite, toggleMadeIt } = useRecipe(id);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState('');
  const [copying, setCopying] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const library = useLibrary();
  const book = bookId && bookId !== 'all' ? library.findBook(bookId) : undefined;
  const crumbs: { label: string; href?: Href }[] = [{ label: 'Recipes', href: '/' }];
  if (bookId === 'all') crumbs.push({ label: 'All recipes', href: '/recipes' });
  else if (book) crumbs.push({ label: book.name, href: `/book/${book.id}` as Href });

  if (loading) {
    return (
      <Page>
        <Breadcrumb crumbs={crumbs} />
        <Text style={styles.muted}>Loading recipe…</Text>
      </Page>
    );
  }
  if (!recipe) {
    return (
      <Page>
        <Breadcrumb crumbs={[...crumbs, { label: 'Not found' }]} />
        <Text style={styles.h1}>Recipe not found</Text>
        <Text style={styles.muted}>
          {error ? `Couldn’t load it: ${error}` : 'It may have been deleted, or it isn’t shared with you.'}
        </Text>
        <Link href="/" style={styles.link}>
          Back to recipes
        </Link>
      </Page>
    );
  }

  const isOwner = recipe.ownerId === user?.id;
  const kitchen = recipe.mine?.fromKitchenOf;
  const tags = recipe.mine?.tags ?? [];
  const steps = instructionSteps(recipe.instructions);
  const stats = [
    { value: recipe.prepMinutes, label: 'Prep', unit: ' min' },
    { value: recipe.cookMinutes, label: 'Cook', unit: ' min' },
    { value: recipe.totalMinutes, label: 'Total', unit: ' min' },
    { value: recipe.servings, label: 'Servings', unit: '' },
  ].filter((s) => s.value != null && s.value !== '');
  const nutrition = recipe.nutrition ? Object.entries(recipe.nutrition) : [];

  const toggleIngredient = (i: number) => {
    const next = new Set(checked);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setChecked(next);
  };

  const copy = async () => {
    setCopying(true);
    try {
      const newId = await cloneRecipe(recipe.id);
      library.reload();
      router.push(`/recipe/${newId}` as Href);
    } catch (e) {
      setToast(`Couldn’t copy it: ${(e as Error).message}`);
    } finally {
      setCopying(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteRecipe(recipe.id);
      await library.reload();
      router.replace((book ? `/book/${book.id}` : bookId === 'all' ? '/recipes' : '/') as Href);
    } catch (e) {
      setToast(`Couldn’t delete it: ${(e as Error).message}`);
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const left = (
    <View style={[styles.col, wide && { flex: 1 }]}>
      <View style={styles.cover}>
        {recipe.coverUrl ? (
          <Image source={{ uri: recipe.coverUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Photo of ${recipe.title}`} />
        ) : (
          <>
            <Icon name="book" size={26} color={colors.textMuted} />
            <Text style={styles.coverText}>{isOwner ? 'Add a cover photo with Edit' : 'No photo'}</Text>
          </>
        )}
      </View>
      {stats.length > 0 && (
        <View style={styles.stats}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Text style={styles.statValue}>
                {s.value}
                {s.unit}
              </Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>
      )}
      <Section title="Ingredients">
        {recipe.ingredients.length === 0 ? (
          <Text style={styles.muted}>No ingredients listed.</Text>
        ) : (
          <View>
            {recipe.ingredients.map((ing, i) => {
              const on = checked.has(i);
              const newGroup = (ing.section ?? null) !== (i > 0 ? recipe.ingredients[i - 1].section ?? null : null);
              return (
                <View key={i}>
                {newGroup && ing.section ? (
                  <Text role="heading" aria-level={3} style={[styles.groupTitle, i > 0 && { marginTop: 10 }]}>
                    {ing.section}
                  </Text>
                ) : null}
                <Pressable
                  role="checkbox"
                  aria-checked={on}
                  onPress={() => toggleIngredient(i)}
                  style={styles.ingredient}
                >
                  <View style={[styles.checkbox, on && styles.checkboxOn]}>
                    {on && <Icon name="check" size={14} color={colors.surface} />}
                  </View>
                  <Text style={[styles.body, on && styles.struck]}>{formatIngredient(ing)}</Text>
                </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </Section>
      {recipe.materials ? (
        <Section title="Materials">
          <Text style={styles.body}>{recipe.materials}</Text>
        </Section>
      ) : null}
    </View>
  );

  const right = (
    <View style={[styles.col, wide && { flex: 1.6 }]}>
      <Section title="Instructions">
        {steps.length === 0 ? (
          <Text style={styles.muted}>No instructions yet.</Text>
        ) : (
          <View style={{ gap: 14 }}>
            {steps.map((step, i) => (
              <View key={i} style={styles.step}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>{i + 1}</Text>
                </View>
                <Text style={[styles.body, styles.stepText]}>{step}</Text>
              </View>
            ))}
          </View>
        )}
      </Section>
      {recipe.notes ? (
        <Section title="Notes">
          <Text style={[styles.body, { lineHeight: 24 }]}>{recipe.notes}</Text>
        </Section>
      ) : null}
      {nutrition.length > 0 && (
        <Section title="Nutrition">
          <Text style={styles.muted}>
            {nutrition.map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`).join(' · ')}
          </Text>
        </Section>
      )}
    </View>
  );

  return (
    <Page>
      <Breadcrumb crumbs={[...crumbs, { label: recipe.title }]} />

      <View style={styles.header}>
        <View style={styles.titleBlock}>
          {tags.length > 0 && (
            <View style={styles.bigTags} aria-label="Tags">
              {tags.map((t) => (
                <View key={t} style={styles.bigTag}>
                  <Text style={styles.bigTagText}>{t}</Text>
                </View>
              ))}
            </View>
          )}
          <Text role="heading" aria-level={1} style={[styles.h1, !wide && { fontSize: 28 }]}>
            {recipe.title}
          </Text>
          <View style={styles.metaRow}>
            {isOwner ? (
              <Text style={styles.small}>Your recipe</Text>
            ) : (
              <View style={styles.byline}>
                <Text style={styles.small}>By</Text>
                <UserChip
                  id={recipe.ownerId}
                  person={{ id: recipe.ownerId, username: '', displayName: recipe.ownerName ?? 'another cook' }}
                  size={13}
                />
              </View>
            )}
            <View style={styles.visibility}>
              <Text style={styles.visibilityText}>{VISIBILITY[recipe.visibility]}</Text>
            </View>
          </View>
          {kitchen ? (
            <View style={{ marginTop: 4 }}>
              <MentionText prefix="From the kitchen of" text={kitchen} style={[styles.kitchen, { marginTop: 0 }]} />
            </View>
          ) : null}
          {recipe.sourceUrl ? (
            <Text style={styles.sourceLine} numberOfLines={1}>
              Original recipe:{' '}
              <Text
                role="link"
                aria-label={`Original recipe: ${recipe.sourceUrl}`}
                onPress={() => Linking.openURL(recipe.sourceUrl!)}
                style={styles.sourceLink}
              >
                {linkPreview(recipe.sourceUrl)}
              </Text>
            </Text>
          ) : null}
          {recipe.description ? <Text style={[styles.body, { marginTop: 4 }]}>{recipe.description}</Text> : null}
          {isOwner && recipe.mine && <CollectionsRow recipeId={recipe.id} />}
        </View>
        <View style={styles.actions}>
          {recipe.mine && (
            <Button
              label={recipe.mine.madeIt ? 'Made it' : 'I made it'}
              icon={recipe.mine.madeIt ? 'circleCheck' : 'circle'}
              selected={recipe.mine.madeIt}
              onPress={async () => {
                await toggleMadeIt();
                library.reload(); // smart books can filter on "made it"
              }}
            />
          )}
          {recipe.mine && (
            <Button
              label={recipe.mine.favorite ? 'Favorited' : 'Favorite'}
              icon="heart"
              iconFilled={recipe.mine.favorite}
              onPress={async () => {
                await toggleFavorite();
                library.reload(); // keep favorite counts and badges elsewhere in sync
              }}
            />
          )}
          {isOwner && <Button label="Edit" icon="edit" href={`/recipe/${recipe.id}/edit` as Href} />}
          {!isOwner && <Button label={copying ? 'Copying…' : 'Copy'} icon="copy" onPress={copy} disabled={copying} />}
          <Button label="Share" icon="share" onPress={async () => setToast(await shareLink(`/recipe/${recipe.id}`, recipe.title))} />
          {canPrint && <Button label="Export PDF" icon="printer" onPress={printPage} />}
          {isOwner && !confirmDelete && <Button label="Delete" icon="trash" onPress={() => setConfirmDelete(true)} />}
        </View>
      </View>
      {confirmDelete && (
        <View style={styles.confirm} role="alert">
          <Text style={[styles.body, { flex: 1, minWidth: 200 }]}>
            Delete “{recipe.title}”? This removes it for everyone it’s shared with and from all recipe books. It can’t be undone.
          </Text>
          <Button label="Keep it" small onPress={() => setConfirmDelete(false)} disabled={deleting} />
          <Button label={deleting ? 'Deleting…' : 'Delete recipe'} small danger icon="trash" onPress={remove} disabled={deleting} />
        </View>
      )}
      {toast ? <Text style={styles.toast}>{toast}</Text> : null}
      {error ? <Text style={styles.toast}>{error}</Text> : null}

      <View style={[styles.columns, wide && { flexDirection: 'row', alignItems: 'flex-start' }]}>
        {left}
        {right}
      </View>
    </Page>
  );
}

/** "https://www.budgetbytes.com/one-pot-pasta/" → "budgetbytes.com/one-pot-pasta". */
function linkPreview(url: string) {
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname + u.search).replace(/\/$/, '');
    return u.hostname.replace(/^www\./, '') + path;
  } catch {
    return url;
  }
}

const VISIBILITY = { private: 'Private', friends: 'Friends', public: 'Public' } as const;

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 36, lineHeight: 40, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  strong: { fontFamily: fonts.semibold, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  toast: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primary },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 2 },

  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, zIndex: 20 },
  titleBlock: { gap: 6, flexShrink: 1, flexGrow: 1, flexBasis: 420, minWidth: 0, zIndex: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  small: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  kitchen: { fontFamily: fonts.regular, fontSize: 16, color: colors.textSoft, marginTop: 4 },
  sourceLine: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  sourceLink: { fontFamily: fonts.semibold, color: colors.primary, textDecorationLine: 'underline' },
  bigTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  bigTag: { height: 30, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.tagBg, justifyContent: 'center' },
  bigTagText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.tagText },
  visibility: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: colors.primaryTint,
    justifyContent: 'center',
  },
  visibilityText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.primaryDark },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, flexShrink: 1, maxWidth: '100%', marginLeft: 'auto' },

  columns: { gap: 20 },
  col: { gap: 16, minWidth: 0 },
  confirm: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#F6E0DC',
  },
  groupTitle: { fontFamily: fonts.headingSemibold, fontSize: 15, color: colors.primaryDark, paddingVertical: 4 },
  cover: {
    overflow: 'hidden',
    height: 260,
    borderRadius: 14,
    backgroundColor: colors.placeholder,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  coverText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.textMuted },
  stats: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
  },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 12 },
  statValue: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },

  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 38 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  struck: { textDecorationLine: 'line-through', color: colors.textMuted },

  step: { flexDirection: 'row', gap: 14 },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  stepText: { flex: 1, fontSize: 16, lineHeight: 25 },
});
