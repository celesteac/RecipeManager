import { useLocalSearchParams } from 'expo-router';

import { ComingSoon } from '@/components/ComingSoon';
import { recentRecipes } from '@/data/sampleData';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = recentRecipes.find((r) => r.id === id);
  return <ComingSoon title={recipe?.title ?? 'Recipe'} note="The single recipe view is coming soon." />;
}
