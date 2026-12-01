/**
 * The device's IANA timezone. The backend groups logs into days on this clock, which is the same
 * clock the app uses for day keys, so a 23:30 log lands on the same date in the grid and the list.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export const TIMEZONE_CHOICES: { label: string; zone: string }[] = [
  { label: 'Eastern', zone: 'America/New_York' },
  { label: 'Central', zone: 'America/Chicago' },
  { label: 'Mountain', zone: 'America/Denver' },
  { label: 'Arizona', zone: 'America/Phoenix' },
  { label: 'Pacific', zone: 'America/Los_Angeles' },
  { label: 'Alaska', zone: 'America/Anchorage' },
  { label: 'Hawaii', zone: 'Pacific/Honolulu' },
];

export function timezoneLabel(zone: string | null | undefined): string {
  if (zone == null) return '—';
  return TIMEZONE_CHOICES.find((c) => c.zone === zone)?.label ?? zone;
}
