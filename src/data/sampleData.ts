// Sample data for the Recipes landing page until the Supabase tables exist.
// The shapes loosely follow the draft ERD (recipe books are saved filters over
// a user's recipes). Swap these for Supabase queries once the migration lands.

export type RecipeBook = {
  id: string;
  name: string;
  recipeCount: number;
  /** Short description of the book's saved filter, shown under the name. */
  filterSummary: string;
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
  { id: 'weeknight-dinners', name: 'Weeknight Dinners', recipeCount: 24, filterSummary: 'dinner · ≤ 30 min' },
  { id: 'grandmas-kitchen', name: "Grandma's Kitchen", recipeCount: 18, filterSummary: 'from the kitchen of: Grandma' },
  { id: 'holiday', name: 'Holiday', recipeCount: 12, filterSummary: 'holiday' },
  { id: 'meal-prep', name: 'Meal Prep', recipeCount: 9, filterSummary: 'meal prep' },
  { id: 'desserts', name: 'Desserts', recipeCount: 15, filterSummary: 'dessert' },
  { id: 'favorites', name: 'Favorites', recipeCount: 31, filterSummary: 'favorite' },
  { id: 'soups', name: 'Soups', recipeCount: 8, filterSummary: 'soup' },
  { id: 'breakfast', name: 'Breakfast', recipeCount: 7, filterSummary: 'breakfast' },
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
