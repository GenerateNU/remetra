import { timezoneLabel } from '../timezone';

test('timezoneLabel names a listed zone', () => {
  expect(timezoneLabel('America/Chicago')).toBe('Central');
});

test('timezoneLabel falls back to the zone name when it is not listed', () => {
  expect(timezoneLabel('Europe/Paris')).toBe('Europe/Paris');
});

test('timezoneLabel shows a dash when there is no timezone', () => {
  expect(timezoneLabel(null)).toBe('—');
});
