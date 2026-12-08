import type { DinnerIngredient, DinnerRecipe, KitchenSwap } from '../api/dinner_service';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The swaps that are switched on and replace an ingredient this recipe actually has. */
export function appliedSwaps(recipe: DinnerRecipe, swapsOn: string[]): KitchenSwap[] {
  return (recipe.swaps ?? []).filter(
    (swap) =>
      swapsOn.some((on) => sameName(on, swap.ingredient)) &&
      recipe.ingredients.some((ingredient) => sameName(ingredient.name, swap.ingredient))
  );
}

/** Ingredient name → "Swap: garlic-infused oil", for the ingredient rows. */
export function swapLines(recipe: DinnerRecipe, swapsOn: string[]): Record<string, string> {
  const lines: Record<string, string> = {};
  for (const swap of appliedSwaps(recipe, swapsOn)) {
    const ingredient = recipe.ingredients.find((i) => sameName(i.name, swap.ingredient));
    if (ingredient) lines[ingredient.name] = `Swap: ${swap.swap.charAt(0).toLowerCase()}${swap.swap.slice(1)}`;
  }
  return lines;
}

/** The ingredients as eaten: each swapped ingredient replaced by its swap, quantities kept. */
export function ingredientsAsEaten(recipe: DinnerRecipe, swapsOn: string[]): DinnerIngredient[] {
  const swaps = appliedSwaps(recipe, swapsOn);
  return recipe.ingredients.map((ingredient) => {
    const swap = swaps.find((s) => sameName(s.ingredient, ingredient.name));
    return swap ? { ...ingredient, name: swap.swap } : ingredient;
  });
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "Made at 7:16 PM, with one swap", as on Figma's Dinner made row. */
export function madeLabel(madeAt: Date, swapCount: number): string {
  const time = madeAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (swapCount === 0) return `Made at ${time}`;
  const count = NUMBER_WORDS[swapCount] ?? String(swapCount);
  return `Made at ${time}, with ${count} ${swapCount === 1 ? 'swap' : 'swaps'}`;
}
