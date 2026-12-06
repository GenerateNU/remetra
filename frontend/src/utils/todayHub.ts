import type { CalendarMonthResponse } from '../api/calendar_service';
import type { TimelineEntry } from '../types/timeline';
import { addDays, parseDayKey } from './dayKey';

/** The Sunday-to-Saturday week containing `day`, as day keys. */
export function weekOf(day: string): string[] {
  const sunday = addDays(day, -parseDayKey(day).getDay());
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

/** The YYYY-MM months a set of day keys falls in, without repeats (a week can span two). */
export function monthsOf(days: string[]): string[] {
  return [...new Set(days.map((d) => d.slice(0, 7)))];
}

/**
 * What the Today so far section shows:
 * - day_one: the user has never logged anything
 * - empty: they have history, but nothing yet today
 * - calm: today has logs, none of them symptoms
 * - in_progress: today has at least one symptom logged
 */
export type HubState = 'day_one' | 'empty' | 'calm' | 'in_progress';

export function hubState(hasLoggedBefore: boolean, todayEntries: TimelineEntry[]): HubState {
  if (todayEntries.length === 0) return hasLoggedBefore ? 'empty' : 'day_one';
  return todayEntries.some((e) => e.type === 'symptom') ? 'in_progress' : 'calm';
}

/** True once any month we have says the user has logged on at least one day. */
export function hasLoggedBefore(months: (CalendarMonthResponse | undefined)[]): boolean {
  return months.some((m) => (m?.longest_streak ?? 0) > 0);
}

/** The small label beside "This week". */
export function weekLabel(loggedBefore: boolean, loggedDays: number): string {
  if (!loggedBefore) return 'Your first day';
  return `${loggedDays} of 7 days logged`;
}

/** The header greeting for a time of day: before noon morning, noon to 5 pm afternoon, otherwise evening. */
export function greeting(time: Date): 'Good morning' | 'Good afternoon' | 'Good evening' {
  const hour = time.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export type MealOfDay = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

/**
 * The meal a log time most likely was. Food logs don't store a meal type, so this goes by the clock:
 * 5 to 11 am breakfast, 11 am to 4 pm lunch, 4 to 9 pm dinner, anything else a snack.
 */
export function mealOfDay(time: Date): MealOfDay {
  const hour = time.getHours();
  if (hour >= 5 && hour < 11) return 'Breakfast';
  if (hour >= 11 && hour < 16) return 'Lunch';
  if (hour >= 16 && hour < 21) return 'Dinner';
  return 'Snack';
}
