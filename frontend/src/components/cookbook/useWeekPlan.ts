import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { WeekPlan, mealPlanService } from '../../api/meal_plan_service';

/**
 * This week's plan, fetched each time the screen comes into focus so a day planned from a recipe
 * shows up when you come back. `reload` refetches after a change made on this screen.
 */
export function useWeekPlan() {
  const [week, setWeek] = useState<WeekPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    let cancelled = false;
    mealPlanService.getWeek().then(
      (data) => {
        if (cancelled) return;
        setWeek(data);
        setError(null);
      },
      (e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Couldn't load this week's meals.");
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useFocusEffect(reload);

  return { week, error, reload };
}
