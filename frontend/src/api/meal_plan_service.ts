import { apiClient, ApiError } from './client';
import { deviceTimeZone } from './calendar_service';
import { RecipeSummary, SAMPLE_RECIPES, recipeService } from './recipe_service';
import { addDays, parseDayKey, toDayKey } from '../utils/dayKey';

export type MealType = 'breakfast' | 'lunch' | 'dinner';

/** The meals a day can be planned for, in the order they're eaten. */
export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner'];

export const MEAL_LABELS: Record<MealType, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

/** The recipe planned for each meal of a day; null means that meal is open. */
export type DayMeals = Record<MealType, RecipeSummary | null>;

export interface PlannedDay {
  date: string; // YYYY-MM-DD in the user's local timezone
  meals: DayMeals;
}

export interface PlannedMeal {
  date: string;
  meal: MealType;
  recipe: RecipeSummary;
}

export interface WeekPlan {
  start: string; // the Sunday this week starts on
  today: string;
  days: PlannedDay[]; // Sunday to Saturday, always seven
}

export function plannedMealCount(meals: DayMeals): number {
  return MEAL_TYPES.filter((meal) => meals[meal] !== null).length;
}

function errorMessage(err: any, fallback: string): string {
  return err?.response?.data?.detail ?? fallback;
}

// Sample week for Expo Go without a backend, used when recipeService.useSampleData is on
const samplePlans = new Map<string, string>();
const sampleKey = (date: string, meal: MealType) => `${date}|${meal}`;

function sampleMeals(date: string): DayMeals {
  const find = (meal: MealType) => SAMPLE_RECIPES.find((r) => r.id === samplePlans.get(sampleKey(date, meal))) ?? null;
  return { breakfast: find('breakfast'), lunch: find('lunch'), dinner: find('dinner') };
}

function sampleWeek(): WeekPlan {
  const today = toDayKey(new Date());
  const start = addDays(today, -parseDayKey(today).getDay());
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, meals: sampleMeals(date) };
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

  // plan_meal(): sets or replaces one meal on a day (today through Saturday)
  async planMeal(date: string, meal: MealType, recipeId: string): Promise<PlannedMeal> {
    if (recipeService.useSampleData) {
      const recipe = SAMPLE_RECIPES.find((r) => r.id === recipeId);
      if (!recipe) throw new ApiError('Recipe not found');
      samplePlans.set(sampleKey(date, meal), recipeId);
      return { date, meal, recipe };
    }
    try {
      const { data } = await apiClient.put<PlannedMeal>(
        `/meal-plans/${date}/${meal}`,
        { recipe_id: recipeId },
        { params: { tz: deviceTimeZone() } }
      );
      return data;
    } catch (err: any) {
      throw new ApiError(errorMessage(err, "Couldn't plan that meal."));
    }
  },

  // clear_meal(): leaves one meal open again
  async clearMeal(date: string, meal: MealType): Promise<void> {
    if (recipeService.useSampleData) {
      samplePlans.delete(sampleKey(date, meal));
      return;
    }
    try {
      await apiClient.delete(`/meal-plans/${date}/${meal}`);
    } catch (err: any) {
      throw new ApiError(errorMessage(err, "Couldn't clear that meal."));
    }
  },
};
