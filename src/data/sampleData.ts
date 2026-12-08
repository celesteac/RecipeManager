// Sample data for the Recipes landing page until the Supabase tables exist.
// The shapes loosely follow the draft ERD (recipe books are saved filters over
// a user's recipes). Swap these for Supabase queries once the migration lands.

export type RecipeBook = {
  id: string;
  name: string;
  recipeCount: number;
  /** Short description of the book's saved filter, shown under the name. */
  filterSummary: string;
  /** The saved filter. Every rule must match (a "match all" filter). */
  filter: BookFilter;
};

/** A recipe book's saved filter rules. Every rule that is set must match. */
export type BookFilter = {
  tag?: string;
  maxMinutes?: number;
  fromKitchenOf?: string;
  favorite?: boolean;
};

export type Recipe = {
  id: string;
  title: string;
  totalMinutes: number;
  tags: string[];
  favorite: boolean;
  made: boolean;
};

/** Quick filters shown as chips above the books. Tag chips match the default tags in the database. */
export const quickFilters = [
  'All',
  'Favorites',
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Dessert',
  'Meal Prep',
] as const;

export type QuickFilter = (typeof quickFilters)[number];

export const recipeBooks: RecipeBook[] = [
  { id: 'weeknight-dinners', name: 'Weeknight Dinners', recipeCount: 24, filterSummary: 'dinner · ≤ 30 min', filter: { tag: 'dinner', maxMinutes: 30 } },
  { id: 'grandmas-kitchen', name: "Grandma's Kitchen", recipeCount: 18, filterSummary: 'from the kitchen of: Grandma', filter: { fromKitchenOf: 'Grandma' } },
  { id: 'holiday', name: 'Holiday', recipeCount: 12, filterSummary: 'holiday', filter: { tag: 'holiday' } },
  { id: 'meal-prep', name: 'Meal Prep', recipeCount: 9, filterSummary: 'meal prep', filter: { tag: 'meal prep' } },
  { id: 'desserts', name: 'Desserts', recipeCount: 15, filterSummary: 'dessert', filter: { tag: 'dessert' } },
  { id: 'favorites', name: 'Favorites', recipeCount: 31, filterSummary: 'favorite', filter: { favorite: true } },
  { id: 'soups', name: 'Soups', recipeCount: 8, filterSummary: 'soup', filter: { tag: 'soup' } },
  { id: 'breakfast', name: 'Breakfast', recipeCount: 7, filterSummary: 'breakfast', filter: { tag: 'breakfast' } },
];

/** Most recently added first. */
export const recentRecipes: Recipe[] = [
  { id: 'lemon-garlic-chicken', title: 'Lemon Garlic Chicken', totalMinutes: 25, tags: ['dinner'], favorite: true, made: true },
  { id: 'brown-butter-cookies', title: 'Brown Butter Cookies', totalMinutes: 40, tags: ['dessert'], favorite: true, made: false },
  { id: 'black-bean-tacos', title: 'Black Bean Tacos', totalMinutes: 20, tags: ['dinner', 'meal prep'], favorite: false, made: true },
  { id: 'overnight-oats', title: 'Overnight Oats', totalMinutes: 5, tags: ['breakfast', 'meal prep'], favorite: false, made: true },
  { id: 'tomato-soup', title: 'Tomato Soup', totalMinutes: 30, tags: ['soup', 'lunch'], favorite: false, made: false },
];

/** Does a recipe pass the selected quick filter chip? Tag names compare case-insensitively. */
export function matchesQuickFilter(
  recipe: { favorite: boolean; tags: string[] },
  filter: QuickFilter,
): boolean {
  switch (filter) {
    case 'All':
      return true;
    case 'Favorites':
      return recipe.favorite;
    default:
      return recipe.tags.some((t) => t.toLowerCase() === filter.toLowerCase());
  }
}

/** The readable rules of a book's filter, for the filter bar on the book page. */
export function describeFilter(f: BookFilter): string[] {
  const rules: string[] = [];
  if (f.tag) rules.push(`tag includes ${f.tag}`);
  if (f.maxMinutes != null) rules.push(`total time ≤ ${f.maxMinutes} min`);
  if (f.fromKitchenOf) rules.push(`from the kitchen of ${f.fromKitchenOf}`);
  if (f.favorite) rules.push('is a favorite');
  return rules;
}

/** Does a recipe pass every rule of a book's filter? Text compares case-insensitively. */
export function matchesBookFilter(
  recipe: { tags: string[]; totalMinutes: number | null; fromKitchenOf: string | null; favorite: boolean },
  f: BookFilter,
): boolean {
  if (f.tag && !recipe.tags.some((t) => t.toLowerCase() === f.tag!.toLowerCase())) return false;
  if (f.maxMinutes != null && (recipe.totalMinutes == null || recipe.totalMinutes > f.maxMinutes)) return false;
  if (f.fromKitchenOf && recipe.fromKitchenOf?.toLowerCase() !== f.fromKitchenOf.toLowerCase()) return false;
  if (f.favorite && !recipe.favorite) return false;
  return true;
}
