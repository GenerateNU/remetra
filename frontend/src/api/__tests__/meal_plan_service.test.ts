import { apiClient } from '../client';
import { mealPlanService, plannedMealCount } from '../meal_plan_service';
import { recipeService } from '../recipe_service';
import { toDayKey } from '../../utils/dayKey';

jest.mock('../client', () => {
  class ApiError extends Error {}
  return { ApiError, apiClient: { get: jest.fn(), put: jest.fn(), delete: jest.fn() } };
});
jest.mock('../../utils/timezone', () => ({ deviceTimeZone: () => 'America/New_York' }));

const client = apiClient as unknown as { get: jest.Mock; put: jest.Mock; delete: jest.Mock };

afterEach(() => {
  jest.clearAllMocks();
  recipeService.useSampleData = false;
});

describe('mealPlanService against the API', () => {
  it('fetches the week on the device clock', async () => {
    const week = { start: '2026-11-29', today: '2026-12-01', days: [] };
    client.get.mockResolvedValue({ data: week });

    await expect(mealPlanService.getWeek()).resolves.toBe(week);
    expect(client.get).toHaveBeenCalledWith('/meal-plans/week', { params: { tz: 'America/New_York' } });
  });

  it('plans and clears one meal', async () => {
    client.put.mockResolvedValue({ data: { date: '2026-12-01', meal: 'lunch', recipe: {} } });
    client.delete.mockResolvedValue({});

    await mealPlanService.planMeal('2026-12-01', 'lunch', 'curry');
    await mealPlanService.clearMeal('2026-12-01', 'lunch');

    expect(client.put).toHaveBeenCalledWith(
      '/meal-plans/2026-12-01/lunch',
      { recipe_id: 'curry' },
      { params: { tz: 'America/New_York' } }
    );
    expect(client.delete).toHaveBeenCalledWith('/meal-plans/2026-12-01/lunch');
  });

  it("passes the backend's reason through", async () => {
    const detail = "This recipe has something you avoid, so it can't be planned.";
    client.put.mockRejectedValue({ response: { data: { detail } } });
    client.get.mockRejectedValue(new Error('network'));
    client.delete.mockRejectedValue(new Error('network'));

    await expect(mealPlanService.planMeal('2026-12-01', 'dinner', 'curry')).rejects.toThrow(detail);
    await expect(mealPlanService.getWeek()).rejects.toThrow("Couldn't load this week's meals.");
    await expect(mealPlanService.clearMeal('2026-12-01', 'dinner')).rejects.toThrow("Couldn't clear that meal.");
  });
});

describe('mealPlanService with sample data', () => {
  it('keeps each meal of the current week without calling the API', async () => {
    recipeService.useSampleData = true;
    const today = toDayKey(new Date());

    const empty = await mealPlanService.getWeek();
    expect(empty.days).toHaveLength(7);
    expect(empty.days.map((d) => d.date)).toContain(today);
    expect(new Date(empty.start + 'T00:00').getDay()).toBe(0);

    const planned = await mealPlanService.planMeal(today, 'lunch', 'sample-lemon-salmon');
    expect(planned.recipe.title).toBe('Lemon herb salmon with jasmine rice');
    await mealPlanService.planMeal(today, 'breakfast', 'sample-overnight-oats');

    const todayMeals = (await mealPlanService.getWeek()).days.find((d) => d.date === today)!.meals;
    expect(todayMeals.lunch?.id).toBe('sample-lemon-salmon');
    expect(todayMeals.dinner).toBeNull();
    expect(plannedMealCount(todayMeals)).toBe(2);

    await mealPlanService.clearMeal(today, 'lunch');
    await mealPlanService.clearMeal(today, 'breakfast');
    const after = await mealPlanService.getWeek();
    expect(after.days.every((d) => plannedMealCount(d.meals) === 0)).toBe(true);
    expect(client.get).not.toHaveBeenCalled();
  });

  it('rejects an unknown sample recipe', async () => {
    recipeService.useSampleData = true;
    await expect(mealPlanService.planMeal('2026-12-01', 'lunch', 'nope')).rejects.toThrow('Recipe not found');
  });
});
