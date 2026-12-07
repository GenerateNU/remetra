import { recipeService } from '../recipe_service';
import { apiClient, ApiError } from '../client';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const mockGet = apiClient.get as jest.Mock;
const mockPost = apiClient.post as jest.Mock;
const mockDelete = apiClient.delete as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  recipeService.useSampleData = true;
});

test('sample search matches titles and ingredients', async () => {
  const byTitle = await recipeService.listRecipes({ search: 'salm' });
  const byIngredient = await recipeService.listRecipes({ search: 'lentils' });

  expect(byTitle.items.map((r) => r.id)).toEqual(['sample-lemon-salmon']);
  expect(byIngredient.items.map((r) => r.id)).toEqual(['sample-coconut-lentil-curry']);
  expect(mockGet).not.toHaveBeenCalled();
});

test('sample filters apply max time, meal type and favorites', async () => {
  const quick = await recipeService.listRecipes({ max_minutes: 20 });
  const lunch = await recipeService.listRecipes({ meal_type: 'lunch' });
  const favorites = await recipeService.listRecipes({ favorites_only: true });

  expect(quick.items.every((r) => r.total_minutes != null && r.total_minutes <= 20)).toBe(true);
  expect(lunch.items.every((r) => r.meal_type === 'lunch')).toBe(true);
  expect(favorites.items.every((r) => r.is_favorite)).toBe(true);
});

test('sample pages keep the filtered order', async () => {
  const page = await recipeService.listRecipes({ limit: 1, offset: 1 });

  expect(page.total).toBe(4);
  expect(page.items).toHaveLength(1);
  expect(page.items[0].id).toBe('sample-lemon-salmon');
});

test('sample getRecipe returns details and rejects unknown ids', async () => {
  const recipe = await recipeService.getRecipe('sample-lemon-salmon');

  expect(recipe.ingredients.length).toBeGreaterThan(0);
  expect(recipe.steps.length).toBeGreaterThan(0);
  await expect(recipeService.getRecipe('missing')).rejects.toEqual(new ApiError('Recipe not found'));
});

test('real listRecipes sends the filters as query params', async () => {
  recipeService.useSampleData = false;
  mockGet.mockResolvedValue({ data: [] });

  await recipeService.listRecipes({ search: 'salm', max_minutes: 20 });

  expect(mockGet).toHaveBeenCalledWith('/recipes/', {
    params: { search: 'salm', max_minutes: 20, limit: 20, offset: 0 },
  });
});

test('real getRecipe calls the recipe endpoint', async () => {
  recipeService.useSampleData = false;
  mockGet.mockResolvedValue({ data: { id: 'abc' } });

  await recipeService.getRecipe('abc');

  expect(mockGet).toHaveBeenCalledWith('/recipes/abc');
});

test('real favorites call POST and DELETE', async () => {
  recipeService.useSampleData = false;
  mockPost.mockResolvedValue({});
  mockDelete.mockResolvedValue({});

  await recipeService.addFavorite('abc');
  await recipeService.removeFavorite('abc');

  expect(mockPost).toHaveBeenCalledWith('/recipes/abc/favorite');
  expect(mockDelete).toHaveBeenCalledWith('/recipes/abc/favorite');
});

test('errors carry the backend detail', async () => {
  recipeService.useSampleData = false;
  mockGet.mockRejectedValue({ response: { data: { detail: 'Something went wrong' } } });

  await expect(recipeService.listRecipes()).rejects.toEqual(new ApiError('Something went wrong'));
});