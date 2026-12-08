import { apiClient, ApiError } from './client';

export interface FlaggedIngredient {
  name: string;
  // The ingredient's family, e.g. "onion & garlic". Not sent by the backend yet, will be built out.
  family: string | null;
}

export interface RecipeSummary {
  id: string;
  title: string;
  total_minutes: number | null;
  servings: number | null;
  meal_type: string;
  is_favorite: boolean;
  flagged_ingredients: FlaggedIngredient[];
}

export interface RecipeIngredient {
  name: string;
  quantity: string;
}

export interface RecipeDetail extends RecipeSummary {
  ingredients: RecipeIngredient[];
  steps: string[];
  source_url: string;
}

export const RECIPE_PAGE_SIZE = 20;

export interface RecipeFilters {
  search?: string;
  max_minutes?: number;
  meal_type?: string;
  favorites_only?: boolean;
  prefer_meal?: string;
  limit?: number;
  offset?: number;
}

export interface RecipePage {
  items: RecipeSummary[];
  total: number;
  limit: number;
  offset: number;
}

export const SAMPLE_RECIPES: RecipeDetail[] = [
  {
    id: 'sample-overnight-oats',
    title: 'Overnight oats with berries',
    total_minutes: 10,
    servings: 1,
    meal_type: 'breakfast',
    is_favorite: true,
    flagged_ingredients: [],
    ingredients: [
      { name: 'Rolled oats', quantity: '1/2 cup' },
      { name: 'Milk', quantity: '1/2 cup' },
      { name: 'Mixed berries', quantity: '1/2 cup' },
    ],
    steps: ['Stir the oats and milk together in a jar.', 'Top with berries and refrigerate overnight.'],
    source_url: 'https://www.food.com/',
  },
  {
    id: 'sample-lemon-salmon',
    title: 'Lemon herb salmon with jasmine rice',
    total_minutes: 35,
    servings: 2,
    meal_type: 'dinner',
    is_favorite: true,
    flagged_ingredients: [],
    ingredients: [
      { name: 'Salmon fillets', quantity: '2 fillets' },
      { name: 'Jasmine rice', quantity: '1 cup' },
      { name: 'Lemon', quantity: '1, zested and juiced' },
      { name: 'Fresh dill', quantity: '2 tbsp, chopped' },
      { name: 'Green beans', quantity: '200 g' },
      { name: 'Olive oil', quantity: '2 tbsp' },
    ],
    steps: [
      'Rinse the rice and cook it with 1½ cups of water for 15 minutes.',
      'Season the salmon with lemon zest, dill and a pinch of salt.',
      'Roast the salmon and green beans at 200°C for 12 to 14 minutes.',
      'Finish with lemon juice and a drizzle of olive oil, then serve over the rice.',
    ],
    source_url: 'https://www.food.com/',
  },
  {
    id: 'sample-turkey-lettuce-cups',
    title: 'Turkey taco lettuce cups',
    total_minutes: 25,
    servings: 2,
    meal_type: 'lunch',
    is_favorite: false,
    flagged_ingredients: [],
    ingredients: [
      { name: 'Ground turkey', quantity: '250 g' },
      { name: 'Butter lettuce', quantity: '1 head' },
      { name: 'Tomato', quantity: '1, diced' },
    ],
    steps: ['Brown the turkey in a pan.', 'Spoon into lettuce leaves and top with tomato.'],
    source_url: 'https://www.food.com/',
  },
  {
    id: 'sample-coconut-lentil-curry',
    title: 'Coconut lentil curry',
    total_minutes: 40,
    servings: 4,
    meal_type: 'dinner',
    is_favorite: false,
    flagged_ingredients: [{ name: 'Garlic', family: 'onion & garlic' }],
    ingredients: [
      { name: 'Red lentils', quantity: '1 cup' },
      { name: 'Coconut milk', quantity: '1 can' },
      { name: 'Garlic', quantity: '2 cloves' },
      { name: 'Curry powder', quantity: '1 tbsp' },
    ],
    steps: ['Sauté the garlic and curry powder.', 'Add lentils and coconut milk and simmer for 25 minutes.'],
    source_url: 'https://www.food.com/',
  },
];

function toSummary(recipe: RecipeDetail): RecipeSummary {
  return {
    id: recipe.id,
    title: recipe.title,
    total_minutes: recipe.total_minutes,
    servings: recipe.servings,
    meal_type: recipe.meal_type,
    is_favorite: recipe.is_favorite,
    flagged_ingredients: recipe.flagged_ingredients,
  };
}

function filterSampleRecipes(filters: RecipeFilters): RecipeSummary[] {
  const search = filters.search?.trim().toLowerCase();
  return SAMPLE_RECIPES.filter((recipe) => {
    if (
      search &&
      !recipe.title.toLowerCase().includes(search) &&
      !recipe.ingredients.some((ingredient) => ingredient.name.toLowerCase().includes(search))
    ) {
      return false;
    }
    if (filters.max_minutes !== undefined && (recipe.total_minutes == null || recipe.total_minutes > filters.max_minutes)) {
      return false;
    }
    if (filters.meal_type && recipe.meal_type !== filters.meal_type) return false;
    if (filters.favorites_only && !recipe.is_favorite) return false;
    return true;
  }).map(toSummary);
}

function orderForMeal(recipes: RecipeSummary[], meal?: string): RecipeSummary[] {
  if (!meal) return recipes;
  const wanted = meal.toLowerCase();
  const rank = (recipe: RecipeSummary) => (recipe.is_favorite ? 0 : recipe.meal_type?.toLowerCase() === wanted ? 1 : 2);
  return recipes
    .map((recipe, index) => ({ recipe, index }))
    .sort((a, b) => rank(a.recipe) - rank(b.recipe) || a.index - b.index)
    .map(({ recipe }) => recipe);
}

function toPage(recipes: RecipeSummary[], limit: number, offset: number): RecipePage {
  return { items: recipes.slice(offset, offset + limit), total: recipes.length, limit, offset };
}

function setSampleFavorite(id: string, isFavorite: boolean): void {
  const recipe = SAMPLE_RECIPES.find((r) => r.id === id);
  if (recipe) recipe.is_favorite = isFavorite;
}

export const recipeService = {
  // Returns sample data until the backend endpoints exist. Set to false to call the real API.
  useSampleData: false,

  // list_recipes(): one page. The server orders favorites and `prefer_meal` ahead of the rest.
  async listRecipes(filters: RecipeFilters = {}): Promise<RecipePage> {
    const limit = filters.limit ?? RECIPE_PAGE_SIZE;
    const offset = filters.offset ?? 0;
    if (recipeService.useSampleData) {
      return toPage(orderForMeal(filterSampleRecipes(filters), filters.prefer_meal), limit, offset);
    }
    try {
      const params: Record<string, string | number | boolean> = { limit, offset };
      if (filters.search) params.search = filters.search;
      if (filters.max_minutes !== undefined) params.max_minutes = filters.max_minutes;
      if (filters.meal_type) params.meal_type = filters.meal_type;
      if (filters.favorites_only) params.favorites_only = true;
      if (filters.prefer_meal) params.prefer_meal = filters.prefer_meal;
      const { data } = await apiClient.get<RecipePage>('/recipes/', { params });
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to load recipes');
    }
  },

  // get_recipe()
  async getRecipe(id: string): Promise<RecipeDetail> {
    if (recipeService.useSampleData) {
      const recipe = SAMPLE_RECIPES.find((r) => r.id === id);
      if (!recipe) throw new ApiError('Recipe not found');
      return recipe;
    }
    try {
      const { data } = await apiClient.get<RecipeDetail>(`/recipes/${id}`);
      return data;
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to load recipe');
    }
  },

  // add_favorite()
  async addFavorite(id: string): Promise<void> {
    if (recipeService.useSampleData) {
      setSampleFavorite(id, true);
      return;
    }
    try {
      await apiClient.post(`/recipes/${id}/favorite`);
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to add favorite');
    }
  },

  // remove_favorite()
  async removeFavorite(id: string): Promise<void> {
    if (recipeService.useSampleData) {
      setSampleFavorite(id, false);
      return;
    }
    try {
      await apiClient.delete(`/recipes/${id}/favorite`);
    } catch (err: any) {
      throw new ApiError(err.response?.data?.detail ?? 'Failed to remove favorite');
    }
  },
};