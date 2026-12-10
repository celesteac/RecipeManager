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
