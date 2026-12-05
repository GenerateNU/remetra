import { timezoneLabel } from '../timezone';

test('timezoneLabel names a listed zone', () => {
  expect(timezoneLabel('America/Chicago')).toBe('Central (Chicago)');
});

test('timezoneLabel falls back to the zone name when it is not listed', () => {
  expect(timezoneLabel('Europe/Madrid')).toBe('Europe/Madrid');
});

test('timezoneLabel shows a dash when there is no timezone', () => {
  expect(timezoneLabel(null)).toBe('—');
});

test('timezoneLabel shows a dash when the timezone is missing from old persisted state', () => {
  expect(timezoneLabel(undefined)).toBe('—');
});
