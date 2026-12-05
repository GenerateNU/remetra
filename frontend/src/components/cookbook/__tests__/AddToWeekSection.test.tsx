import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { DayMeals, WeekPlan, mealPlanService } from '../../../api/meal_plan_service';
import type { RecipeSummary } from '../../../api/recipe_service';
import { AddToWeekSection, suggestedMeal } from '../AddToWeekSection';

// The first render loads and transforms the icon and SVG libraries. On CI there's no transform cache
// and the runner is slower, so that first test can pass Jest's default 5s; give it room.
jest.setTimeout(20000);

jest.mock('@react-navigation/native', () => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
  const { useEffect } = require('react');
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock('../../../api/meal_plan_service', () => ({
  ...jest.requireActual('../../../api/meal_plan_service'),
  mealPlanService: { getWeek: jest.fn(), planMeal: jest.fn(), clearMeal: jest.fn() },
}));

const getWeek = mealPlanService.getWeek as jest.Mock;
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

const SALMON = recipe('Salmon');
const OPEN: DayMeals = { breakfast: null, lunch: null, dinner: null };

// Week of Sunday 2026-11-29, today Tuesday 12-01
function week(planned: Record<string, Partial<DayMeals>> = {}): WeekPlan {
  const dates = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
  return {
    start: dates[0],
    today: '2026-12-01',
    days: dates.map((date) => ({ date, meals: { ...OPEN, ...planned[date] } })),
  };
}

beforeEach(() => {
  planMeal.mockResolvedValue({});
  clearMeal.mockResolvedValue(undefined);
});
afterEach(() => jest.clearAllMocks());

describe('AddToWeekSection', () => {
  it('shows the week with past days disabled, even ones with meals', async () => {
    getWeek.mockResolvedValue(week({ '2026-11-30': { lunch: recipe('Soup') } }));
    render(<AddToWeekSection recipe={SALMON} />);

    expect(screen.getByText('Add to this week')).toBeTruthy();
    expect(await screen.findByLabelText('Monday, 1 of 3 meals planned')).toBeDisabled();
    expect(screen.getByLabelText('Tuesday, today, nothing planned, tap to plan')).not.toBeDisabled();
  });

  it('plans the recipe for the chosen meal and says so', async () => {
    getWeek.mockResolvedValue(week());
    render(<AddToWeekSection recipe={SALMON} />);

    fireEvent.press(await screen.findByLabelText('Wednesday, nothing planned, tap to plan'));
    expect(screen.getByText('Add to Wednesday')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Lunch, Open'));

    expect(await screen.findByText("Added to Wednesday's lunch.")).toBeTruthy();
    expect(planMeal).toHaveBeenCalledWith('2026-12-02', 'lunch', 'Salmon');
    expect(getWeek).toHaveBeenCalledTimes(2); // reloaded to show the new dot
  });

  it('says what a meal would replace, and removes the recipe if it is already there', async () => {
    getWeek.mockResolvedValue(week({ '2026-12-01': { breakfast: recipe('Oats'), dinner: SALMON } }));
    render(<AddToWeekSection recipe={SALMON} />);

    fireEvent.press(await screen.findByLabelText('Tuesday, today, 2 of 3 meals planned'));

    expect(screen.getByLabelText('Breakfast, Replaces Oats')).toBeTruthy();
    expect(screen.getByLabelText('Lunch, Open, suggested')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Dinner, Planned. Tap to remove.'));

    expect(await screen.findByText("Removed from Tuesday's dinner.")).toBeTruthy();
    expect(clearMeal).toHaveBeenCalledWith('2026-12-01', 'dinner');
    expect(planMeal).not.toHaveBeenCalled();
  });

  it("keeps the picker open with the backend's reason when planning fails", async () => {
    getWeek.mockResolvedValue(week());
    planMeal.mockRejectedValue(new Error("This recipe has something you avoid, so it can't be planned."));
    render(<AddToWeekSection recipe={SALMON} />);

    fireEvent.press(await screen.findByLabelText('Tuesday, today, nothing planned, tap to plan'));
    fireEvent.press(screen.getByLabelText('Dinner, Open'));

    expect(await screen.findByText("This recipe has something you avoid, so it can't be planned.")).toBeTruthy();
    expect(screen.getByText('Add to Tuesday')).toBeTruthy();
    fireEvent.press(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByText('Add to Tuesday')).toBeNull());
  });

  it('shows the error with retry when the week fails to load', async () => {
    getWeek.mockRejectedValueOnce(new Error("Couldn't load this week's meals.")).mockResolvedValue(week());
    render(<AddToWeekSection recipe={SALMON} />);

    fireEvent.press(await screen.findByText('Retry'));

    expect(await screen.findByText('Sun')).toBeTruthy();
  });
});

describe('suggestedMeal', () => {
  const day = { date: '2026-12-01', meals: { ...OPEN, breakfast: recipe('Oats') } };

  it("uses the recipe's own meal type when it has one", () => {
    expect(suggestedMeal(recipe('x', { meal_type: 'Dinner' }), day)).toBe('dinner');
  });

  it('otherwise suggests the first open meal, or dinner when the day is full', () => {
    expect(suggestedMeal(recipe('x'), day)).toBe('lunch');
    const full = { ...day, meals: { breakfast: recipe('a'), lunch: recipe('b'), dinner: recipe('c') } };
    expect(suggestedMeal(recipe('x'), full)).toBe('dinner');
  });
});
