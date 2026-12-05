import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { mealPlanService } from '../../../api/meal_plan_service';
import { RecipeSummary, recipeService } from '../../../api/recipe_service';
import { PlanDaySheet, sortForDinner } from '../PlanDaySheet';

jest.mock('../../../api/meal_plan_service', () => ({ mealPlanService: { planDay: jest.fn() } }));
jest.mock('../../../api/recipe_service', () => ({
  recipeService: { listRecipes: jest.fn(), addFavorite: jest.fn(), removeFavorite: jest.fn() },
}));

const listRecipes = recipeService.listRecipes as jest.Mock;
const addFavorite = recipeService.addFavorite as jest.Mock;
const planDay = mealPlanService.planDay as jest.Mock;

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

const TUESDAY = '2026-12-01';

function renderSheet() {
  const onClose = jest.fn();
  const onPlanned = jest.fn();
  render(<PlanDaySheet date={TUESDAY} onClose={onClose} onPlanned={onPlanned} />);
  return { onClose, onPlanned };
}

afterEach(() => jest.clearAllMocks());

describe('PlanDaySheet', () => {
  it('names the day and lists recipes', async () => {
    listRecipes.mockResolvedValue([recipe('Lemon herb salmon')]);
    renderSheet();

    expect(screen.getByText('Plan Tuesday')).toBeTruthy();
    expect(await screen.findByText('Lemon herb salmon')).toBeTruthy();
    expect(screen.getByText('35 min, 2 servings')).toBeTruthy();
  });

  it('plans the tapped recipe for that day', async () => {
    listRecipes.mockResolvedValue([recipe('Lemon herb salmon')]);
    planDay.mockResolvedValue({ date: TUESDAY, recipe: null });
    const { onPlanned } = renderSheet();

    fireEvent.press(await screen.findByText('Lemon herb salmon'));

    await waitFor(() => expect(onPlanned).toHaveBeenCalled());
    expect(planDay).toHaveBeenCalledWith(TUESDAY, 'Lemon herb salmon');
  });

  it("shows the backend's reason when a recipe can't be planned", async () => {
    listRecipes.mockResolvedValue([recipe('Garlic curry')]);
    planDay.mockRejectedValue(new Error("This recipe has something you avoid, so it can't be planned."));
    const { onPlanned } = renderSheet();

    fireEvent.press(await screen.findByText('Garlic curry'));

    expect(await screen.findByText("This recipe has something you avoid, so it can't be planned.")).toBeTruthy();
    expect(onPlanned).not.toHaveBeenCalled();
  });

  it('leaves the day open', async () => {
    listRecipes.mockResolvedValue([]);
    const { onClose } = renderSheet();

    expect(await screen.findByText('No recipes fit your profile yet.')).toBeTruthy();
    fireEvent.press(screen.getByText('Leave Tuesday open'));

    expect(onClose).toHaveBeenCalled();
    expect(planDay).not.toHaveBeenCalled();
  });

  it('favorites a recipe without planning it', async () => {
    listRecipes.mockResolvedValue([recipe('Lemon herb salmon')]);
    addFavorite.mockResolvedValue(undefined);
    renderSheet();

    fireEvent.press(await screen.findByLabelText('Add Lemon herb salmon to favorites'));

    expect(await screen.findByLabelText('Remove Lemon herb salmon from favorites')).toBeTruthy();
    expect(addFavorite).toHaveBeenCalledWith('Lemon herb salmon');
    expect(planDay).not.toHaveBeenCalled();
  });

  it('puts the heart back if favoriting fails', async () => {
    listRecipes.mockResolvedValue([recipe('Lemon herb salmon')]);
    addFavorite.mockRejectedValue(new Error('offline'));
    renderSheet();

    fireEvent.press(await screen.findByLabelText('Add Lemon herb salmon to favorites'));

    expect(await screen.findByLabelText('Add Lemon herb salmon to favorites')).toBeTruthy();
  });

  it('offers retry when recipes fail to load', async () => {
    listRecipes.mockRejectedValueOnce(new Error('Failed to load recipes')).mockResolvedValue([recipe('Salmon')]);
    renderSheet();

    fireEvent.press(await screen.findByText('Retry'));

    expect(await screen.findByText('Salmon')).toBeTruthy();
  });
});

describe('sortForDinner', () => {
  it('puts favorites first, then dinners, keeping the API order within each', () => {
    const sorted = sortForDinner([
      recipe('a-lunch', { meal_type: 'lunch' }),
      recipe('b-dinner', { meal_type: 'Dinner' }),
      recipe('c-fav', { is_favorite: true }),
      recipe('d-dinner', { meal_type: 'dinner' }),
    ]);
    expect(sorted.map((r) => r.id)).toEqual(['c-fav', 'b-dinner', 'd-dinner', 'a-lunch']);
  });
});
