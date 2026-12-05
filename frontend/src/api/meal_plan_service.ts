import { apiClient, ApiError } from './client';
import { deviceTimeZone } from './calendar_service';
import { RecipeSummary, SAMPLE_RECIPES, recipeService } from './recipe_service';
import { addDays, parseDayKey, toDayKey } from '../utils/dayKey';

export interface PlannedDay {
  date: string; // YYYY-MM-DD in the user's local timezone
  recipe: RecipeSummary | null; // dinner for that day, or null if the day is open
}

export interface WeekPlan {
  start: string; // the Sunday this week starts on
  today: string;
  days: PlannedDay[]; // Sunday to Saturday, always seven
}

function errorMessage(err: any, fallback: string): string {
  return err?.response?.data?.detail ?? fallback;
}

// Sample week for Expo Go without a backend, used when recipeService.useSampleData is on
const samplePlans = new Map<string, string>();

function sampleWeek(): WeekPlan {
  const today = toDayKey(new Date());
  const start = addDays(today, -parseDayKey(today).getDay());
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const recipe = SAMPLE_RECIPES.find((r) => r.id === samplePlans.get(date)) ?? null;
    return { date, recipe };
  });
  return { start, today, days };
}

export const mealPlanService = {
  // get_week()
  async getWeek(): Promise<WeekPlan> {
    if (recipeService.useSampleData) return sampleWeek();
    try {
      const { data } = await apiClient.get<WeekPlan>('/meal-plans/week', { params: { tz: deviceTimeZone() } });
      return data;
    } catch (err: any) {
      throw new ApiError(errorMessage(err, "Couldn't load this week's meals."));
    }
  },

  // plan_day(): sets or replaces dinner for one day (today through Saturday)
  async planDay(date: string, recipeId: string): Promise<PlannedDay> {
    if (recipeService.useSampleData) {
      samplePlans.set(date, recipeId);
      return sampleWeek().days.find((d) => d.date === date) ?? { date, recipe: null };
    }
    try {
      const { data } = await apiClient.put<PlannedDay>(
        `/meal-plans/${date}`,
        { recipe_id: recipeId },
        { params: { tz: deviceTimeZone() } }
      );
      return data;
    } catch (err: any) {
      throw new ApiError(errorMessage(err, "Couldn't plan that day."));
    }
  },

  // clear_day(): leaves the day open again
  async clearDay(date: string): Promise<void> {
    if (recipeService.useSampleData) {
      samplePlans.delete(date);
      return;
    }
    try {
      await apiClient.delete(`/meal-plans/${date}`);
    } catch (err: any) {
      throw new ApiError(errorMessage(err, "Couldn't clear that day."));
    }
  },
};
