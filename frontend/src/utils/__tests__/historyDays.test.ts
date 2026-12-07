import { dayLabel, groupByDay } from '../historyDays';
import type { TimelineEntry } from '../../types/timeline';

const today = '2026-12-06';

const food = (id: string, at: Date): TimelineEntry => ({
  type: 'food',
  id,
  name: id,
  ingredients: [],
  quantity: null,
  notes: null,
  timestamp: at,
});

const symptom = (id: string, at: Date): TimelineEntry => ({
  type: 'symptom',
  id,
  name: id,
  location: 'Lower stomach',
  sensation: 'cramping',
  intensity: 3,
  duration: null,
  notes: null,
  timestamp: at,
});

// Local times, so the grouping matches the device's day
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);

describe('dayLabel', () => {
  test('names today and yesterday', () => {
    expect(dayLabel('2026-12-06', today)).toBe('Today');
    expect(dayLabel('2026-12-05', today)).toBe('Yesterday');
  });

  test('shows the weekday and date for older days, with the year only once it changes', () => {
    expect(dayLabel('2026-10-20', today)).toBe('Tue, Oct 20');
    expect(dayLabel('2025-12-24', today)).toBe('Wed, Dec 24, 2025');
  });

  test('yesterday works across a month boundary', () => {
    expect(dayLabel('2026-11-30', '2026-12-01')).toBe('Yesterday');
  });
});

describe('groupByDay', () => {
  test('puts the newest day first and the newest log first within a day', () => {
    const days = groupByDay(
      [
        food('breakfast', at(2026, 12, 6, 8, 10)),
        food('old dinner', at(2026, 10, 20, 19, 16)),
        symptom('bloating', at(2026, 12, 6, 14, 5)),
        food('yesterday lunch', at(2026, 12, 5, 12, 30)),
      ],
      today
    );

    expect(days.map((d) => d.day)).toEqual(['2026-12-06', '2026-12-05', '2026-10-20']);
    expect(days[0].entries.map((e) => e.id)).toEqual(['bloating', 'breakfast']);
  });

  test('titles each day with how many entries it has', () => {
    const days = groupByDay(
      [food('a', at(2026, 12, 6, 8)), food('b', at(2026, 12, 6, 9)), food('c', at(2026, 12, 5, 9))],
      today
    );
    expect(days.map((d) => d.title)).toEqual(['Today · 2 entries', 'Yesterday · 1 entry']);
  });

  test('a late-night log stays on the day it happened', () => {
    const days = groupByDay([food('late snack', at(2026, 12, 5, 23, 45))], today);
    expect(days[0].day).toBe('2026-12-05');
  });

  test('nothing logged gives no days', () => {
    expect(groupByDay([], today)).toEqual([]);
  });
});
