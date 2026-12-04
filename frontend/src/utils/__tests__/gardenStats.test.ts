import { formatPlantedDate, gardenStats, summarizeNames } from '../gardenStats';

const now = new Date('2026-12-03T15:00:00');
const at = (daysAgo: number, hour = 12) => {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const assoc = (p: number) => ({ key_metrics: { fishers_p_value: p } });

test('counts each day once, however many logs it has', () => {
  const stats = gardenStats([at(0, 9), at(0, 18), at(1), at(1), at(20)], [], now);
  expect(stats.daysLogged).toBe(3);
});

test('this week is the last 7 days including today', () => {
  const stats = gardenStats([at(0), at(6), at(7), at(30)], [], now);
  expect(stats.thisWeek).toBe(2);
});

test('only significant associations count as insights', () => {
  expect(gardenStats([], [assoc(0.01), assoc(0.049), assoc(0.05), assoc(0.4)], now).insights).toBe(2);
});

test('no logs gives zeros', () => {
  expect(gardenStats([], [], now)).toEqual({ daysLogged: 0, thisWeek: 0, insights: 0 });
});

test('planted date reads like the design', () => {
  expect(formatPlantedDate('2026-10-07T14:00:00')).toBe('Oct 7');
  expect(formatPlantedDate(null)).toBe('');
  expect(formatPlantedDate('not a date')).toBe('');
});

test('long lists are shortened', () => {
  expect(summarizeNames(['Shellfish', 'mushrooms', 'pork'])).toBe('Shellfish, mushrooms, pork');
  expect(summarizeNames(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c +2 more');
  expect(summarizeNames([])).toBe('');
});
