import { apiClient, ApiError } from './client';

/**
 * Tonight's dinner, as the meal recommender (#192) will return it: a recipe with quantities and steps.
 * `total_minutes`, `effort`, `fit_note` and `swaps` are what the Figma screens show beyond #192's
 * output; each is optional and hidden when missing.
 */
export interface DinnerIngredient {
  name: string;
  quantity: string;
}

/** A common kitchen swap, e.g. Garlic → Garlic-infused oil. `ingredient` names the recipe ingredient it replaces. */
export interface KitchenSwap {
  ingredient: string;
  swap: string;
  note: string;
}

export interface DinnerRecipe {
  title: string;
  ingredients: DinnerIngredient[];
  steps: string[];
  servings: number | null;
  total_minutes?: number | null;
  effort?: string | null; // e.g. "Easy"
  fit_note?: string | null; // e.g. "Fits your plan: no gluten and nothing you've excluded."
  swaps?: KitchenSwap[];
}

export interface TonightsDinner {
  date: string; // YYYY-MM-DD in the user's timezone
  recipe: DinnerRecipe;
}

// Figma's sample dinner ("07 Meal details", "06 Swap sheet")
export const SAMPLE_RECIPE: DinnerRecipe = {
  title: 'Lemon herb salmon with jasmine rice',
  total_minutes: 35,
  servings: 2,
  effort: 'Easy',
  fit_note: 'Fits your plan: no gluten and nothing you’ve excluded.',
  ingredients: [
    { name: 'Salmon fillets', quantity: '2 fillets' },
    { name: 'Jasmine rice', quantity: '1 cup' },
    { name: 'Lemon', quantity: '1, zested and juiced' },
    { name: 'Fresh dill', quantity: '2 tbsp, chopped' },
    { name: 'Garlic', quantity: '2 cloves' },
    { name: 'Green beans', quantity: '200 g' },
    { name: 'Olive oil', quantity: '2 tbsp' },
  ],
  steps: [
    'Rinse the rice and cook it with 1½ cups of water for 15 minutes.',
    'Season the salmon with lemon zest, dill and a pinch of salt.',
    'Roast the salmon and green beans at 200°C for 12 to 14 minutes.',
    'Finish with lemon juice and a drizzle of olive oil, then serve over the rice.',
  ],
  swaps: [
    { ingredient: 'Garlic', swap: 'Garlic-infused oil', note: 'Same flavor, cooked into the oil' },
    { ingredient: 'Soy sauce', swap: 'Tamari', note: 'Same savory depth' },
    { ingredient: 'Onion', swap: 'Green onion tops', note: 'Milder, still fresh' },
  ],
};

export const dinnerService = {
  // Returns the sample data until the backend endpoint exists. Set to false so it calls the real API.
  useSampleData: true,

  /** Tonight's dinner, or null when no idea fits today (every idea includes something the user excluded). */
  async getTonightsDinner(date: string): Promise<TonightsDinner | null> {
    if (dinnerService.useSampleData) {
      return { date, recipe: SAMPLE_RECIPE };
    }
    try {
      const { data } = await apiClient.get<TonightsDinner | null>('/dinner/tonight');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Couldn’t load tonight’s dinner.');
    }
  },
};
