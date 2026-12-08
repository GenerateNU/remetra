// A sample GET /dinner/tonight recipe for tests: Figma's dinner ("07 Meal details", "06 Swap sheet").
// The swaps list also names ingredients the recipe doesn't have, so tests can check those are ignored.
import type { DinnerRecipe } from '../dinner_service';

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
