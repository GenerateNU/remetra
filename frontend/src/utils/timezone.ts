/**
 * The device's IANA timezone. The backend groups logs into days on this clock, which is the same
 * clock the app uses for day keys, so a 23:30 log lands on the same date in the grid and the list.
 */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export type TimezoneChoice = { offset: string; label: string; zone: string };

/**
 * One zone per UTC offset in use (38), each standing in for its region. The nightly update runs
 * at 3 am Eastern, so a region's daylight saving shift does not matter here; `zone` is only
 * what the backend needs to find the user's local midnight. The offset is the standard time one.
 */
export const TIMEZONE_CHOICES: TimezoneChoice[] = [
  { offset: 'UTC-12:00', label: 'Baker Island', zone: 'Etc/GMT+12' },
  { offset: 'UTC-11:00', label: 'Samoa', zone: 'Pacific/Pago_Pago' },
  { offset: 'UTC-10:00', label: 'Hawaii', zone: 'Pacific/Honolulu' },
  { offset: 'UTC-09:30', label: 'Marquesas', zone: 'Pacific/Marquesas' },
  { offset: 'UTC-09:00', label: 'Alaska', zone: 'America/Anchorage' },
  { offset: 'UTC-08:00', label: 'Pacific (Los Angeles)', zone: 'America/Los_Angeles' },
  { offset: 'UTC-07:00', label: 'Mountain (Denver)', zone: 'America/Denver' },
  { offset: 'UTC-06:00', label: 'Central (Chicago)', zone: 'America/Chicago' },
  { offset: 'UTC-05:00', label: 'Eastern (New York)', zone: 'America/New_York' },
  { offset: 'UTC-04:00', label: 'Atlantic (Halifax)', zone: 'America/Halifax' },
  { offset: 'UTC-03:30', label: 'Newfoundland', zone: 'America/St_Johns' },
  { offset: 'UTC-03:00', label: 'Brasília', zone: 'America/Sao_Paulo' },
  { offset: 'UTC-02:00', label: 'South Georgia', zone: 'Atlantic/South_Georgia' },
  { offset: 'UTC-01:00', label: 'Azores', zone: 'Atlantic/Azores' },
  { offset: 'UTC+00:00', label: 'London, Lisbon', zone: 'Europe/London' },
  { offset: 'UTC+01:00', label: 'Paris, Berlin, Rome', zone: 'Europe/Paris' },
  { offset: 'UTC+02:00', label: 'Athens, Cairo, Helsinki', zone: 'Europe/Athens' },
  { offset: 'UTC+03:00', label: 'Istanbul, Moscow, Riyadh', zone: 'Europe/Istanbul' },
  { offset: 'UTC+03:30', label: 'Tehran', zone: 'Asia/Tehran' },
  { offset: 'UTC+04:00', label: 'Dubai', zone: 'Asia/Dubai' },
  { offset: 'UTC+04:30', label: 'Kabul', zone: 'Asia/Kabul' },
  { offset: 'UTC+05:00', label: 'Karachi', zone: 'Asia/Karachi' },
  { offset: 'UTC+05:30', label: 'India (Kolkata)', zone: 'Asia/Kolkata' },
  { offset: 'UTC+05:45', label: 'Kathmandu', zone: 'Asia/Kathmandu' },
  { offset: 'UTC+06:00', label: 'Dhaka', zone: 'Asia/Dhaka' },
  { offset: 'UTC+06:30', label: 'Yangon', zone: 'Asia/Yangon' },
  { offset: 'UTC+07:00', label: 'Bangkok, Jakarta', zone: 'Asia/Bangkok' },
  { offset: 'UTC+08:00', label: 'Shanghai, Singapore', zone: 'Asia/Shanghai' },
  { offset: 'UTC+08:45', label: 'Eucla', zone: 'Australia/Eucla' },
  { offset: 'UTC+09:00', label: 'Tokyo, Seoul', zone: 'Asia/Tokyo' },
  { offset: 'UTC+09:30', label: 'Darwin', zone: 'Australia/Darwin' },
  { offset: 'UTC+10:00', label: 'Sydney, Brisbane', zone: 'Australia/Sydney' },
  { offset: 'UTC+10:30', label: 'Lord Howe', zone: 'Australia/Lord_Howe' },
  { offset: 'UTC+11:00', label: 'Noumea', zone: 'Pacific/Noumea' },
  { offset: 'UTC+12:00', label: 'Auckland', zone: 'Pacific/Auckland' },
  { offset: 'UTC+12:45', label: 'Chatham', zone: 'Pacific/Chatham' },
  { offset: 'UTC+13:00', label: 'Tonga', zone: 'Pacific/Tongatapu' },
  { offset: 'UTC+14:00', label: 'Kiritimati', zone: 'Pacific/Kiritimati' },
];

export function timezoneLabel(zone: string | null | undefined): string {
  if (zone == null) return '—';
  return TIMEZONE_CHOICES.find((c) => c.zone === zone)?.label ?? zone;
}
