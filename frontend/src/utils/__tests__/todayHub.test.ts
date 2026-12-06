import { greeting, hasLoggedBefore, hubState, mealOfDay, monthsOf, weekLabel, weekOf } from '../todayHub';
import type { CalendarMonthResponse } from '../../api/calendar_service';
import type { TimelineEntry } from '../../types/timeline';

const food: TimelineEntry = {
  type: 'food', id: 'f', name: 'Oats', ingredients: [], quantity: null, notes: null, timestamp: new Date(),
};
const symptom: TimelineEntry = {
  type: 'symptom', id: 's', name: 'Fatigue', location: '', sensation: '', intensity: 3, duration: null, notes: null,
  timestamp: new Date(),
};
const month = (longest: number) => ({ month: '2026-12', days: [], current_streak: 0, longest_streak: longest }) as CalendarMonthResponse;

describe('weekOf', () => {
  test('runs Sunday to Saturday around the day', () => {
    // 2026-12-03 is a Thursday
    expect(weekOf('2026-12-03')).toEqual([
      '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    ]);
  });

  test('starts on the day itself when it is a Sunday', () => {
    expect(weekOf('2026-12-06')[0]).toBe('2026-12-06');
  });
});

test('monthsOf lists each month once', () => {
  expect(monthsOf(weekOf('2026-12-03'))).toEqual(['2026-11', '2026-12']);
  expect(monthsOf(weekOf('2026-12-10'))).toEqual(['2026-12']);
});

describe('hubState', () => {
  test('day one when nothing was ever logged', () => {
    expect(hubState(false, [])).toBe('day_one');
  });
  test('empty when there is history but nothing today', () => {
    expect(hubState(true, [])).toBe('empty');
  });
  test('calm when today only has food', () => {
    expect(hubState(true, [food])).toBe('calm');
  });
  test('in progress once a symptom is logged', () => {
    expect(hubState(true, [food, symptom])).toBe('in_progress');
  });
});

test('hasLoggedBefore looks at any loaded month', () => {
  expect(hasLoggedBefore([undefined, month(0)])).toBe(false);
  expect(hasLoggedBefore([month(0), month(2)])).toBe(true);
});

test('weekLabel', () => {
  expect(weekLabel(false, 0)).toBe('Your first day');
  expect(weekLabel(true, 3)).toBe('3 of 7 days logged');
});

test('mealOfDay goes by the clock', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 4, h, m);
  expect(mealOfDay(at(8, 10))).toBe('Breakfast');
  expect(mealOfDay(at(12, 45))).toBe('Lunch');
  expect(mealOfDay(at(18, 30))).toBe('Dinner');
  expect(mealOfDay(at(22))).toBe('Snack');
  expect(mealOfDay(at(3))).toBe('Snack');
  // Edges belong to the later meal
  expect(mealOfDay(at(5))).toBe('Breakfast');
  expect(mealOfDay(at(11))).toBe('Lunch');
  expect(mealOfDay(at(16))).toBe('Dinner');
  expect(mealOfDay(at(21))).toBe('Snack');
});

describe('greeting', () => {
  test.each([
    [5, 'Good morning'],
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [16, 'Good afternoon'],
    [17, 'Good evening'],
    [23, 'Good evening'],
    [2, 'Good evening'],
  ])('at %i:00 it says %s', (hour, expected) => {
    expect(greeting(new Date(2026, 11, 3, hour, 30))).toBe(expected);
  });
});
