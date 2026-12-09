import { Link, router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { RecipeForm } from '@/components/RecipeForm';
import { Breadcrumb, Button, Page } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLibrary } from '@/lib/library';
import { deleteRecipe, loadDraft, type RecipeDraft } from '@/lib/recipeForm';
import { colors, fonts } from '@/theme';

/** Edit a recipe you own: the add form, prefilled, with Delete at the bottom. */
export default function EditRecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const library = useLibrary();
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user || !id) return;
    let live = true;
    loadDraft(id, user.id)
      .then((d) => {
        if (!live) return;
        setDraft(d);
        setState(d ? 'ready' : 'missing');
      })
      .catch((e) => {
        if (!live) return;
        setError((e as Error).message);
        setState('missing');
      });
    return () => {
      live = false;
    };
  }, [id, user?.id]);

  const recipeHref = `/recipe/${id}` as Href;

  if (state !== 'ready' || !draft) {
    return (
      <Page>
        <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: 'Edit' }]} />
        {state === 'loading' ? (
          <Text style={styles.muted}>Loading recipe…</Text>
        ) : (
          <>
            <Text style={styles.h1}>Can’t edit this recipe</Text>
            <Text style={styles.muted}>{error ?? 'It may have been deleted, or it belongs to someone else. Copy it to make your own version.'}</Text>
            <Link href={recipeHref} style={styles.link}>
              Back to the recipe
            </Link>
          </>
        )}
      </Page>
    );
  }

  const remove = async () => {
    setDeleting(true);
    try {
      await deleteRecipe(draft.id!);
      await library.reload();
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  };

  const deleteControls = confirm ? (
    <View style={styles.confirm}>
      <Text style={styles.body}>Delete for good?</Text>
      <Button label="Keep it" small onPress={() => setConfirm(false)} disabled={deleting} />
      <Button label={deleting ? 'Deleting…' : 'Delete recipe'} small danger icon="trash" onPress={remove} disabled={deleting} />
      {error ? <Text style={[styles.body, { color: colors.heart }]}>{error}</Text> : null}
    </View>
  ) : (
    <Button label="Delete recipe" icon="trash" danger onPress={() => setConfirm(true)} />
  );

  return (
    <Page>
      <Breadcrumb crumbs={[{ label: 'Recipes', href: '/' }, { label: draft.title, href: recipeHref }, { label: 'Edit' }]} />
      <RecipeForm
        mode="edit"
        initial={draft}
        cancelHref={recipeHref}
        footerStart={deleteControls}
        onDeleteShortcut={() => setConfirm(true)}
        onEscape={() => setConfirm(false)}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  h1: { fontFamily: fonts.headingBold, fontSize: 30, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  confirm: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
