import { apiClient, ApiError } from './client';

/**
 * Tonight's dinner from GET /dinner/tonight: the recipe the nightly meal choice wrote for the user's day,
 * with quantities, steps and the kitchen swaps that apply to its ingredients. Each optional field is
 * hidden when missing; the backend doesn't send `fit_note` yet.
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

/** Why there's no recipe: nothing fits today (excluded), it isn't written yet (not_ready), or the user hasn't agreed to the AI features (no_ai_consent). */
export type NoDinnerReason = 'excluded' | 'not_ready' | 'no_ai_consent';

/** What GET /dinner/tonight returns. `recipe` is null exactly when `reason` is set. */
export interface TonightsDinnerResponse {
  date: string; // YYYY-MM-DD in the user's timezone
  recipe: DinnerRecipe | null;
  reason: NoDinnerReason | null;
}

/** A day that has its dinner. */
export interface TonightsDinner {
  date: string;
  recipe: DinnerRecipe;
}

export const dinnerService = {
  /** Today's dinner on the user's own clock, or why there isn't one. */
  async getTonightsDinner(): Promise<TonightsDinnerResponse> {
    try {
      const { data } = await apiClient.get<TonightsDinnerResponse>('/dinner/tonight');
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Couldn’t load tonight’s dinner.');
    }
  },
};
