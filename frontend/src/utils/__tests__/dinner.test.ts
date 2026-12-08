import { SAMPLE_RECIPE } from '../../api/__fixtures__/dinner';
import { appliedSwaps, ingredientsAsEaten, madeLabel, swapLines } from '../dinner';

test('only swaps that are on and replace an ingredient in the recipe apply', () => {
  // The sample has garlic but no soy sauce
  expect(appliedSwaps(SAMPLE_RECIPE, ['Garlic', 'Soy sauce']).map((s) => s.ingredient)).toEqual(['Garlic']);
  expect(appliedSwaps(SAMPLE_RECIPE, [])).toEqual([]);
});

test('swap lines read like Figma’s ingredient row', () => {
  expect(swapLines(SAMPLE_RECIPE, ['Garlic'])).toEqual({ Garlic: 'Swap: garlic-infused oil' });
});

test('the ingredients as eaten replace swapped ones and keep quantities', () => {
  const eaten = ingredientsAsEaten(SAMPLE_RECIPE, ['Garlic']);

  expect(eaten).toContainEqual({ name: 'Garlic-infused oil', quantity: '2 cloves' });
  expect(eaten.map((i) => i.name)).not.toContain('Garlic');
  expect(eaten).toHaveLength(SAMPLE_RECIPE.ingredients.length);
});

test('the made label gives the time and how many swaps', () => {
  const at = new Date(2026, 11, 7, 19, 16);

  expect(madeLabel(at, 1)).toMatch(/^Made at 7:16\sPM, with one swap$/);
  expect(madeLabel(at, 2)).toMatch(/with two swaps$/);
  expect(madeLabel(at, 0)).toMatch(/^Made at 7:16\sPM$/);
});
