import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { WeekPlan, mealPlanService } from '../../api/meal_plan_service';

/**
 * This week's plan, fetched each time the screen comes into focus so a day planned from a recipe
 * shows up when you come back. `reload` refetches after a change made on this screen.
 * A newer request wins, so a slow refresh can't paint an older week over one just planned.
 */
export function useWeekPlan() {
  const [week, setWeek] = useState<WeekPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const reload = useCallback(() => {
    const id = ++request.current;
    mealPlanService.getWeek().then(
      (data) => {
        if (request.current !== id) return;
        setWeek(data);
        setError(null);
      },
      (e) => {
        if (request.current !== id) return;
        setError(e instanceof Error ? e.message : "Couldn't load this week's meals.");
      }
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
      return () => {
        request.current += 1;
      };
    }, [reload])
  );

  return { week, error, reload };
}
