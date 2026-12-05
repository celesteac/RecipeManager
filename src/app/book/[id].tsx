import { useLocalSearchParams } from 'expo-router';

import { ComingSoon } from '@/components/ComingSoon';
import { recipeBooks } from '@/data/sampleData';

export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const book = recipeBooks.find((b) => b.id === id);
  return <ComingSoon title={book?.name ?? 'All recipes'} note="The recipe book list view is coming soon." />;
}
