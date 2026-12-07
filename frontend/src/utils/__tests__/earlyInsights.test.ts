import type { FoodLogResponse } from '../../api/food_log_service';
import type { SymptomLogResponse } from '../../api/symptom_log_service';
import {
  buildHeatmapWeeks,
  dayLevel,
  levelForIntensity,
  loggedDays,
  timestampForDay,
  upcomingUpdate,
} from '../earlyInsights';

// Local-time timestamps, so day keys don't shift with the test machine's timezone
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();

function symptomLog(timestamp: string, intensity: number): SymptomLogResponse {
  return {
    id: `s-${timestamp}-${intensity}`,
    symptom_id: 'sym-1',
    intensity,
    timestamp,
    duration: null,
    notes: null,
    username: 'u',
    created_at: timestamp,
    family: null,
    route: 'model',
    safety_message: null,
  };
}

function foodLog(timestamp: string): FoodLogResponse {
  return { id: `f-${timestamp}`, food_id: 'food-1', quantity: null, timestamp, notes: null, username: 'u', created_at: timestamp };
}

describe('levelForIntensity', () => {
  it.each([
    [1, 'mild'],
    [3, 'mild'],
    [4, 'moderate'],
    [6, 'moderate'],
    [7, 'strong'],
    [10, 'strong'],
  ])('maps %i to %s', (intensity, level) => {
    expect(levelForIntensity(intensity)).toBe(level);
  });
});

describe('dayLevel', () => {
  it('is not_logged without any log, none with only food, and the worst symptom otherwise', () => {
    const symptoms = [symptomLog(at(2026, 12, 2), 2), symptomLog(at(2026, 12, 2, 18), 8)];
    const foods = [foodLog(at(2026, 12, 1))];
    const logged = loggedDays(symptoms, foods);

    expect(dayLevel('2026-11-30', symptoms, logged)).toBe('not_logged');
    expect(dayLevel('2026-12-01', symptoms, logged)).toBe('none');
    expect(dayLevel('2026-12-02', symptoms, logged)).toBe('strong');
  });
});

describe('loggedDays', () => {
  it('counts each day once across food and symptom logs', () => {
    const days = loggedDays(
      [symptomLog(at(2026, 12, 1, 9), 3), symptomLog(at(2026, 12, 1, 20), 5)],
      [foodLog(at(2026, 12, 1, 13)), foodLog(at(2026, 12, 3))],
    );
    expect([...days].sort()).toEqual(['2026-12-01', '2026-12-03']);
  });
});

describe('buildHeatmapWeeks', () => {
  // Wednesday, Dec 2 2026
  const today = new Date(2026, 11, 2, 15);

  it('builds three Sunday-first weeks ending with the current one', () => {
    const weeks = buildHeatmapWeeks([], [], today);

    expect(weeks).toHaveLength(3);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0].day).toBe('2026-11-15');
    expect(weeks[2][0].day).toBe('2026-11-29');
    expect(weeks[2][6].day).toBe('2026-12-05');
  });

  it('marks days after today as future', () => {
    const lastWeek = buildHeatmapWeeks([], [], today)[2];

    expect(lastWeek.filter((d) => d.isFuture).map((d) => d.day)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
  });

  it('fills levels from the logs', () => {
    const weeks = buildHeatmapWeeks([symptomLog(at(2026, 11, 30), 5)], [foodLog(at(2026, 12, 1))], today);
    const byDay = Object.fromEntries(weeks.flat().map((d) => [d.day, d.level]));

    expect(byDay['2026-11-29']).toBe('not_logged');
    expect(byDay['2026-11-30']).toBe('moderate');
    expect(byDay['2026-12-01']).toBe('none');
  });
});

describe('upcomingUpdate', () => {
  const wednesday = new Date(2026, 11, 2, 15);

  it('is the coming Sunday when nothing is logged yet', () => {
    const update = upcomingUpdate([], wednesday);

    expect(update).toEqual({ date: new Date(2026, 11, 6), isFirst: true });
  });

  it('is the Sunday after the first meal while that is still ahead', () => {
    const update = upcomingUpdate([foodLog(at(2026, 12, 1)), foodLog(at(2026, 11, 30))], wednesday);

    expect(update).toEqual({ date: new Date(2026, 11, 6), isFirst: true });
  });

  it('switches to the next Sunday once the first update has gone out', () => {
    const update = upcomingUpdate([foodLog(at(2026, 11, 20))], wednesday);

    expect(update).toEqual({ date: new Date(2026, 11, 6), isFirst: false });
  });

  it('counts a first meal on Sunday toward the following Sunday', () => {
    const sunday = new Date(2026, 11, 6, 10);

    expect(upcomingUpdate([foodLog(at(2026, 12, 6))], sunday)).toEqual({ date: new Date(2026, 11, 13), isFirst: true });
  });
});

describe('timestampForDay', () => {
  it('moves the current clock time onto a past day', () => {
    const now = new Date(2026, 11, 2, 15, 30);

    expect(timestampForDay('2026-11-28', now)).toEqual(new Date(2026, 10, 28, 15, 30));
  });

  it('never returns a time after now', () => {
    const now = new Date(2026, 11, 2, 15, 30, 45);

    expect(timestampForDay('2026-12-02', now).getTime()).toBeLessThanOrEqual(now.getTime());
  });
});
