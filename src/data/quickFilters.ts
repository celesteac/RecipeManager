/** Quick filter chips above the recipes. Tag chips match the default tags in the database. */
export const quickFilters = ['All', 'Favorites', 'Made it', 'Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Meal Prep'] as const;

export type QuickFilter = (typeof quickFilters)[number];

/** Does a recipe pass the selected quick filter chip? Tag names compare case-insensitively. */
export function matchesQuickFilter(recipe: { favorite: boolean; madeIt: boolean; tags: string[] }, filter: QuickFilter): boolean {
  switch (filter) {
    case 'All':
      return true;
    case 'Favorites':
      return recipe.favorite;
    case 'Made it':
      return recipe.madeIt;
    default:
      return recipe.tags.some((t) => t.toLowerCase() === filter.toLowerCase());
  }
}
