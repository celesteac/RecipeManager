import { useState } from 'react';

import { RecipeForm } from '@/components/RecipeForm';
import { Page } from '@/components/ui';
import { emptyDraft } from '@/lib/recipeForm';

export default function AddRecipeScreen() {
  // Bumping the key gives "Save and add another" a fresh, empty form.
  const [formKey, setFormKey] = useState(0);
  return (
    <Page>
      <RecipeForm
        key={formKey}
        mode="add"
        initial={emptyDraft()}
        cancelHref="/"
        onAddAnother={() => setFormKey((k) => k + 1)}
      />
    </Page>
  );
}
