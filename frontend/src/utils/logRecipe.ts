import { foodService } from '../api/food_service';
import { foodLogService } from '../api/food_log_service';
import { RecipeDetail } from '../api/recipe_service';
import { useBankStore } from '../store/bankStore';
import { useUIStore } from '../store/uiStore';

type EatenRecipe = Pick<RecipeDetail, 'title'> & { ingredients: { name: string }[] };

const ingredientKey = (names: string[]) =>
  names
    .map((name) => name.trim().toLowerCase())
    .sort()
    .join('|');

/**
 * Log a recipe as eaten at `timestamp`, reusing a saved food with the same name and ingredients or creating
 * one. Ingredients have to match too, so a dinner made with a kitchen swap isn't logged as the original.
 */
export async function logRecipeAsEaten(recipe: EatenRecipe, timestamp: Date): Promise<void> {
  const { foods, fetchFoods } = useBankStore.getState();
  const wanted = ingredientKey(recipe.ingredients.map((ingredient) => ingredient.name));
  let foodId = foods.find(
    (food) => food.name === recipe.title && ingredientKey(food.ingredients ?? []) === wanted
  )?.id;

  if (!foodId) {
    const created = await foodService.createFood({
      name: recipe.title,
      ingredients: recipe.ingredients.map((ingredient) => ingredient.name),
    });
    foodId = created.id;
    // History looks up food names from the bank, so refresh it to include the new food
    await fetchFoods();
  }

  await foodLogService.createFoodLog({
    food_id: foodId,
    timestamp: timestamp.toISOString(),
    quantity: '1 serving',
    // The backend stamps the signed-in user as the owner, whatever is sent here
    username: '',
  });

  useUIStore.getState().notifyLogCreated();
}