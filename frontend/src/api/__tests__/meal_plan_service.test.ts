import { apiClient } from '../client';
import { mealPlanService } from '../meal_plan_service';
import { recipeService } from '../recipe_service';
import { toDayKey } from '../../utils/dayKey';

jest.mock('../client', () => {
  class ApiError extends Error {}
  return { ApiError, apiClient: { get: jest.fn(), put: jest.fn(), delete: jest.fn() } };
});
jest.mock('../calendar_service', () => ({ deviceTimeZone: () => 'America/New_York' }));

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

  it('plans and clears a day', async () => {
    client.put.mockResolvedValue({ data: { date: '2026-12-01', recipe: null } });
    client.delete.mockResolvedValue({});

    await mealPlanService.planDay('2026-12-01', 'curry');
    await mealPlanService.clearDay('2026-12-01');

    expect(client.put).toHaveBeenCalledWith(
      '/meal-plans/2026-12-01',
      { recipe_id: 'curry' },
      { params: { tz: 'America/New_York' } }
    );
    expect(client.delete).toHaveBeenCalledWith('/meal-plans/2026-12-01');
  });

  it("passes the backend's reason through", async () => {
    const detail = "This recipe has something you avoid, so it can't be planned.";
    client.put.mockRejectedValue({ response: { data: { detail } } });
    client.get.mockRejectedValue(new Error('network'));
    client.delete.mockRejectedValue(new Error('network'));

    await expect(mealPlanService.planDay('2026-12-01', 'curry')).rejects.toThrow(detail);
    await expect(mealPlanService.getWeek()).rejects.toThrow("Couldn't load this week's meals.");
    await expect(mealPlanService.clearDay('2026-12-01')).rejects.toThrow("Couldn't clear that day.");
  });
});

describe('mealPlanService with sample data', () => {
  it('keeps a plan for the current week without calling the API', async () => {
    recipeService.useSampleData = true;
    const today = toDayKey(new Date());

    const empty = await mealPlanService.getWeek();
    expect(empty.days).toHaveLength(7);
    expect(empty.days.map((d) => d.date)).toContain(today);
    expect(new Date(empty.start + 'T00:00').getDay()).toBe(0);

    const planned = await mealPlanService.planDay(today, 'sample-lemon-salmon');
    expect(planned.recipe?.title).toBe('Lemon herb salmon with jasmine rice');

    await mealPlanService.clearDay(today);
    const after = await mealPlanService.getWeek();
    expect(after.days.every((d) => d.recipe === null)).toBe(true);
    expect(client.get).not.toHaveBeenCalled();
  });
});
