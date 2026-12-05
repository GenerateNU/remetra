import { fireEvent, render, screen } from '@testing-library/react-native';
import type { WeekPlan } from '../../../api/meal_plan_service';
import type { RecipeSummary } from '../../../api/recipe_service';
import { WeekMealsCard, plannedSummary } from '../WeekMealsCard';
import { weekdayName } from '../WeekDays';

const CURRY: RecipeSummary = {
  id: 'curry',
  title: 'Coconut lentil curry',
  total_minutes: 40,
  servings: 4,
  meal_type: 'dinner',
  is_favorite: false,
  flagged_ingredients: [],
};

// Week of Sunday 2026-11-29, today Tuesday 12-01, curry planned Wednesday
function week(planned: Record<string, RecipeSummary> = { '2026-12-02': CURRY }): WeekPlan {
  const dates = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
  return {
    start: dates[0],
    today: '2026-12-01',
    days: dates.map((date) => ({ date, recipe: planned[date] ?? null })),
  };
}

function renderCard(props: Partial<React.ComponentProps<typeof WeekMealsCard>> = {}) {
  const onPressDay = jest.fn();
  const onRetry = jest.fn();
  render(<WeekMealsCard week={week()} error={null} onRetry={onRetry} onPressDay={onPressDay} {...props} />);
  return { onPressDay, onRetry };
}

describe('WeekMealsCard', () => {
  it('shows seven days with the planned count', () => {
    renderCard();

    expect(screen.getByText("This week's meals")).toBeTruthy();
    for (const label of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('1 planned. Tap a day to open it or plan one.')).toBeTruthy();
  });

  it('labels today, planned, and past days for screen readers', () => {
    renderCard();

    expect(screen.getByLabelText('Tuesday, today, nothing planned, tap to plan')).toBeTruthy();
    expect(screen.getByLabelText('Wednesday, Coconut lentil curry')).toBeTruthy();
    expect(screen.getByLabelText('Monday, not planned')).toBeDisabled();
  });

  it('passes the tapped day up', () => {
    const { onPressDay } = renderCard();

    fireEvent.press(screen.getByLabelText('Wednesday, Coconut lentil curry'));
    fireEvent.press(screen.getByLabelText('Tuesday, today, nothing planned, tap to plan'));

    expect(onPressDay.mock.calls.map(([day]) => day.date)).toEqual(['2026-12-02', '2026-12-01']);
  });

  it('still opens a past day that had a meal', () => {
    const { onPressDay } = renderCard({ week: week({ '2026-11-30': CURRY }) });

    fireEvent.press(screen.getByLabelText('Monday, Coconut lentil curry'));

    expect(onPressDay).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner while loading and the error with retry when it fails', () => {
    renderCard({ week: null });
    expect(screen.queryByText('Sun')).toBeNull();

    const { onRetry } = renderCard({ week: null, error: "Couldn't load this week's meals." });
    fireEvent.press(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('plannedSummary', () => {
  it('invites planning when nothing is planned', () => {
    expect(plannedSummary(week({}))).toBe('Nothing planned yet. Tap a day to plan dinner.');
  });
});

describe('weekdayName', () => {
  it('reads the local day, not UTC', () => {
    expect(weekdayName('2026-11-29')).toBe('Sunday');
  });
});
