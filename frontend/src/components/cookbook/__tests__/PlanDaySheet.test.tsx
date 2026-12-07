import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DayMeals, mealPlanService } from '../../../api/meal_plan_service';
import { RecipePage, RecipeSummary, recipeService } from '../../../api/recipe_service';
import { PlanDaySheet, firstOpenMeal, sortForMeal } from '../PlanDaySheet';

// The first render loads and transforms the icon and SVG libraries. On CI there's no transform cache
// and the runner is slower, so that first test can pass Jest's default 5s; give it room.
jest.setTimeout(20000);

jest.mock('../../../api/meal_plan_service', () => ({
  ...jest.requireActual('../../../api/meal_plan_service'),
  mealPlanService: { planMeal: jest.fn(), clearMeal: jest.fn() },
}));
jest.mock('../../../api/recipe_service', () => ({
  ...jest.requireActual('../../../api/recipe_service'),
  recipeService: { listRecipes: jest.fn(), addFavorite: jest.fn(), removeFavorite: jest.fn() },
}));

const listRecipes = recipeService.listRecipes as jest.Mock;
const addFavorite = recipeService.addFavorite as jest.Mock;
const planMeal = mealPlanService.planMeal as jest.Mock;
const clearMeal = mealPlanService.clearMeal as jest.Mock;

function recipe(id: string, overrides: Partial<RecipeSummary> = {}): RecipeSummary {
  return {
    id,
    title: id,
    total_minutes: 35,
    servings: 2,
    meal_type: '',
    is_favorite: false,
    flagged_ingredients: [],
    ...overrides,
  };
}

function page(items: RecipeSummary[], total = items.length): RecipePage {
  return { items, total, limit: 20, offset: 0 };
}

const TUESDAY = '2026-12-01';
const OPEN: DayMeals = { breakfast: null, lunch: null, dinner: null };

function renderSheet(meals: Partial<DayMeals> = {}, today = TUESDAY) {
  const props = { onClose: jest.fn(), onChanged: jest.fn(), onOpenRecipe: jest.fn() };
  render(<PlanDaySheet day={{ date: TUESDAY, meals: { ...OPEN, ...meals } }} today={today} {...props} />);
  return props;
}

beforeEach(() => {
  planMeal.mockImplementation(async (date, meal, id) => ({ date, meal, recipe: recipe(id) }));
  clearMeal.mockResolvedValue(undefined);
});
afterEach(() => jest.clearAllMocks());

describe('PlanDaySheet', () => {
  it('names the day, starts on breakfast, and lists recipes', async () => {
    listRecipes.mockResolvedValue(page([recipe('Lemon herb salmon')]));
    renderSheet();

    expect(screen.getByText('Plan Tuesday')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Breakfast' })).toBeSelected();
    expect(await screen.findByText('Lemon herb salmon')).toBeTruthy();
    expect(screen.getByText('35 min, 2 servings')).toBeTruthy();
  });

  it('plans the tapped recipe for the chosen meal, then moves to the next open meal', async () => {
    listRecipes.mockResolvedValue(page([recipe('Oats'), recipe('Salmon')]));
    const { onChanged } = renderSheet();

    fireEvent.press(await screen.findByText('Oats'));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(planMeal).toHaveBeenCalledWith(TUESDAY, 'breakfast', 'Oats');
    expect(screen.getByRole('tab', { name: 'Lunch' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Breakfast, planned' })).toBeTruthy();
  });

  it('plans whichever meal is picked', async () => {
    listRecipes.mockResolvedValue(page([recipe('Salmon')]));
    renderSheet();

    fireEvent.press(screen.getByRole('tab', { name: 'Dinner' }));
    fireEvent.press(await screen.findByText('Salmon'));

    await waitFor(() => expect(planMeal).toHaveBeenCalledWith(TUESDAY, 'dinner', 'Salmon'));
  });

  it('shows the planned recipe with a way to clear it or swap it', async () => {
    listRecipes.mockResolvedValue(page([recipe('Oats'), recipe('Salmon')]));
    const { onChanged, onOpenRecipe } = renderSheet({ breakfast: recipe('Oats'), lunch: recipe('Salmon') });

    // Breakfast and lunch are planned, so it opens on dinner
    expect(screen.getByRole('tab', { name: 'Dinner' })).toBeSelected();
    fireEvent.press(screen.getByRole('tab', { name: 'Breakfast, planned' }));

    expect(await screen.findByText('Swap for another')).toBeTruthy();
    expect(screen.getAllByText('Oats')).toHaveLength(1); // the planned one isn't offered again
    fireEvent.press(screen.getByText('Oats'));
    expect(onOpenRecipe).toHaveBeenCalledWith('Oats');

    fireEvent.press(screen.getByText('Clear breakfast'));
    await waitFor(() => expect(clearMeal).toHaveBeenCalledWith(TUESDAY, 'breakfast'));
    expect(onChanged).toHaveBeenCalled();
    expect(screen.queryByText('Clear breakfast')).toBeNull();
  });

  it("shows the backend's reason when a recipe can't be planned", async () => {
    listRecipes.mockResolvedValue(page([recipe('Garlic curry')]));
    planMeal.mockRejectedValue(new Error("This recipe has something you avoid, so it can't be planned."));
    const { onChanged } = renderSheet();

    fireEvent.press(await screen.findByText('Garlic curry'));

    expect(await screen.findByText("This recipe has something you avoid, so it can't be planned.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('shows an error if clearing fails', async () => {
    listRecipes.mockResolvedValue(page([]));
    clearMeal.mockRejectedValue(new Error("Couldn't clear that meal."));
    renderSheet({ breakfast: recipe('Oats'), lunch: recipe('Salmon'), dinner: recipe('Curry') });

    fireEvent.press(screen.getByText('Clear breakfast'));

    expect(await screen.findByText("Couldn't clear that meal.")).toBeTruthy();
  });

  it('leaves the day open, or says Done once something is planned', async () => {
    listRecipes.mockResolvedValue(page([]));
    const { onClose } = renderSheet();

    expect(await screen.findByText('No recipes fit your profile yet.')).toBeTruthy();
    fireEvent.press(screen.getByText('Leave Tuesday open'));
    expect(onClose).toHaveBeenCalled();
    expect(planMeal).not.toHaveBeenCalled();
  });

  it('is read-only for a past day', () => {
    const { onOpenRecipe } = renderSheet({ dinner: recipe('Curry') }, '2026-12-03');

    expect(screen.getByText('Tuesday')).toBeTruthy();
    expect(listRecipes).not.toHaveBeenCalled();
    expect(screen.getByText('Nothing was planned for breakfast.')).toBeTruthy();
    fireEvent.press(screen.getByRole('tab', { name: 'Dinner, planned' }));
    expect(screen.queryByText('Clear dinner')).toBeNull();
    fireEvent.press(screen.getByText('Curry'));
    expect(onOpenRecipe).toHaveBeenCalledWith('Curry');
    expect(screen.getByText('Done')).toBeTruthy();
  });

  it('favorites a recipe without planning it', async () => {
    listRecipes.mockResolvedValue(page([recipe('Salmon')]));
    addFavorite.mockResolvedValue(undefined);
    renderSheet();

    fireEvent.press(await screen.findByLabelText('Add Salmon to favorites'));
    expect(await screen.findByLabelText('Remove Salmon from favorites')).toBeTruthy();
    expect(addFavorite).toHaveBeenCalledWith('Salmon');
    expect(planMeal).not.toHaveBeenCalled();
  });

  it('puts the heart back if favoriting fails', async () => {
    listRecipes.mockResolvedValue(page([recipe('Salmon')]));
    addFavorite.mockRejectedValue(new Error('offline'));
    renderSheet();

    fireEvent.press(await screen.findByLabelText('Add Salmon to favorites'));

    expect(await screen.findByLabelText('Add Salmon to favorites')).toBeTruthy();
  });

  it('fills the heart on the recipe already planned for this meal', async () => {
    listRecipes.mockResolvedValue(page([]));
    addFavorite.mockResolvedValue(undefined);
    renderSheet({ breakfast: recipe('Oats') });

    fireEvent.press(screen.getByRole('tab', { name: 'Breakfast, planned' }));
    fireEvent.press(screen.getByLabelText('Add Oats to favorites'));

    expect(await screen.findByLabelText('Remove Oats from favorites')).toBeTruthy();
    expect(addFavorite).toHaveBeenCalledWith('Oats');
  });

  it('loads the next page when there are more recipes', async () => {
    listRecipes
      .mockResolvedValueOnce(page([recipe('Oats')], 2))
      .mockResolvedValueOnce({ items: [recipe('Salmon')], total: 2, limit: 20, offset: 1 });
    renderSheet();

    fireEvent.press(await screen.findByText('Show more (1 of 2)'));

    expect(await screen.findByText('Salmon')).toBeTruthy();
    expect(listRecipes).toHaveBeenLastCalledWith({ prefer_meal: 'breakfast', offset: 1, limit: 20 });
  });

  it('offers retry when recipes fail to load', async () => {
    listRecipes.mockRejectedValueOnce(new Error('Failed to load recipes')).mockResolvedValue(page([recipe('Salmon')]));
    renderSheet();

    fireEvent.press(await screen.findByText('Retry'));

    expect(await screen.findByText('Salmon')).toBeTruthy();
  });
});

describe('sortForMeal', () => {
  it("puts favorites first, then this meal's recipes, keeping the API order within each", () => {
    const sorted = sortForMeal(
      [
        recipe('a-dinner', { meal_type: 'dinner' }),
        recipe('b-lunch', { meal_type: 'Lunch' }),
        recipe('c-fav', { is_favorite: true }),
        recipe('d-lunch', { meal_type: 'lunch' }),
      ],
      'lunch'
    );
    expect(sorted.map((r) => r.id)).toEqual(['c-fav', 'b-lunch', 'd-lunch', 'a-dinner']);
  });
});

describe('firstOpenMeal', () => {
  it('falls back to breakfast when the day is full', () => {
    const full = { breakfast: recipe('a'), lunch: recipe('b'), dinner: recipe('c') };
    expect(firstOpenMeal(full)).toBe('breakfast');
    expect(firstOpenMeal({ ...full, lunch: null })).toBe('lunch');
  });
});
