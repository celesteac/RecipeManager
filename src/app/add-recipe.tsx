import { useState } from 'react';
import { Text } from 'react-native';

import { RecipeForm } from '@/components/RecipeForm';
import { Page } from '@/components/ui';
import { useMyProfile } from '@/lib/profile';
import { emptyDraft } from '@/lib/recipeForm';
import { colors, fonts } from '@/theme';

export default function AddRecipeScreen() {
  // Bumping the key gives "Save and add another" a fresh, empty form.
  const [formKey, setFormKey] = useState(0);
  // New recipes start with the sharing picked in Settings.
  const { profile, loading } = useMyProfile();
  if (loading && !profile) {
    return (
      <Page>
        <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.textMuted }}>Loading…</Text>
      </Page>
    );
  }
  return (
    <Page>
      <RecipeForm
        key={formKey}
        mode="add"
        initial={emptyDraft('', profile?.defaultVisibility ?? 'friends')}
        cancelHref="/"
        onAddAnother={() => setFormKey((k) => k + 1)}
      />
    </Page>
  );
}
