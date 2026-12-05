import { fireEvent, render, screen } from '@testing-library/react-native';
import type { DayMeals, WeekPlan } from '../../../api/meal_plan_service';
import type { RecipeSummary } from '../../../api/recipe_service';
import { WeekMealsCard, plannedSummary } from '../WeekMealsCard';
import { weekdayName } from '../WeekDays';

// The first render loads and transforms the icon and SVG libraries. On CI there's no transform cache
// and the runner is slower, so that first test can pass Jest's default 5s; give it room.
jest.setTimeout(20000);

const CURRY: RecipeSummary = {
  id: 'curry',
  title: 'Coconut lentil curry',
  total_minutes: 40,
  servings: 4,
  meal_type: 'dinner',
  is_favorite: false,
  flagged_ingredients: [],
};

const OPEN: DayMeals = { breakfast: null, lunch: null, dinner: null };

// Week of Sunday 2026-11-29, today Tuesday 12-01; by default Wednesday has lunch and dinner planned
function week(planned: Record<string, Partial<DayMeals>> = { '2026-12-02': { lunch: CURRY, dinner: CURRY } }): WeekPlan {
  const dates = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
  return {
    start: dates[0],
    today: '2026-12-01',
    days: dates.map((date) => ({ date, meals: { ...OPEN, ...planned[date] } })),
  };
}

function renderCard(props: Partial<React.ComponentProps<typeof WeekMealsCard>> = {}) {
  const onPressDay = jest.fn();
  const onRetry = jest.fn();
  render(<WeekMealsCard week={week()} error={null} onRetry={onRetry} onPressDay={onPressDay} {...props} />);
  return { onPressDay, onRetry };
}

describe('WeekMealsCard', () => {
  it('shows seven days with the planned meal count', () => {
    renderCard();

    expect(screen.getByText("This week's meals")).toBeTruthy();
    for (const label of ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText('2 meals planned. Tap a day to plan or change it.')).toBeTruthy();
  });

  it('labels today, planned, and past days for screen readers', () => {
    renderCard();

    expect(screen.getByLabelText('Tuesday, today, nothing planned, tap to plan')).toBeTruthy();
    expect(screen.getByLabelText('Wednesday, 2 of 3 meals planned')).toBeTruthy();
    expect(screen.getByLabelText('Monday, nothing planned')).toBeDisabled();
  });

  it('passes the tapped day up', () => {
    const { onPressDay } = renderCard();

    fireEvent.press(screen.getByLabelText('Wednesday, 2 of 3 meals planned'));
    fireEvent.press(screen.getByLabelText('Tuesday, today, nothing planned, tap to plan'));

    expect(onPressDay.mock.calls.map(([day]) => day.date)).toEqual(['2026-12-02', '2026-12-01']);
  });

  it('still opens a past day that had a meal', () => {
    const { onPressDay } = renderCard({ week: week({ '2026-11-30': { breakfast: CURRY } }) });

    fireEvent.press(screen.getByLabelText('Monday, 1 of 3 meals planned'));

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
    expect(plannedSummary(week({}))).toBe('Nothing planned yet. Tap a day to plan a meal.');
  });

  it('says "meal" for one', () => {
    expect(plannedSummary(week({ '2026-12-03': { breakfast: CURRY } }))).toBe(
      '1 meal planned. Tap a day to plan or change it.'
    );
  });
});

describe('weekdayName', () => {
  it('reads the local day, not UTC', () => {
    expect(weekdayName('2026-11-29')).toBe('Sunday');
  });
});
