import { TIMEZONE_CHOICES, timezoneLabel } from '../timezone';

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

describe('TIMEZONE_CHOICES', () => {
  it('has one choice per UTC offset in use', () => {
    expect(TIMEZONE_CHOICES).toHaveLength(38);
    expect(new Set(TIMEZONE_CHOICES.map((c) => c.offset)).size).toBe(38);
    expect(new Set(TIMEZONE_CHOICES.map((c) => c.zone)).size).toBe(38);
  });

  it('names real zones only', () => {
    TIMEZONE_CHOICES.forEach(({ zone }) =>
      expect(() => new Intl.DateTimeFormat('en', { timeZone: zone })).not.toThrow()
    );
  });

  it("gives each zone its offset in January, so the label matches the zone's standard time", () => {
    const jan = new Date('2026-01-15T12:00:00Z');
    const jul = new Date('2026-07-15T12:00:00Z');
    const offsetOf = (zone: string, at: Date) => {
      const parts = new Intl.DateTimeFormat('en', {
        timeZone: zone,
        timeZoneName: 'longOffset',
      }).formatToParts(at);
      const name = parts.find((p) => p.type === 'timeZoneName')!.value;
      return name === 'GMT' ? 'UTC+00:00' : name.replace('GMT', 'UTC');
    };
    TIMEZONE_CHOICES.forEach(({ zone, offset }) => {
      // Standard time is the earlier of the two clocks (southern zones shift in January).
      const standard = [offsetOf(zone, jan), offsetOf(zone, jul)];
      expect(standard).toContain(offset);
    });
  });
});
