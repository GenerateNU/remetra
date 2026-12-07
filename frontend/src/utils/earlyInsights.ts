// Data for the early Insights state (Figma "Insights / Early, still growing", Remetra Design node 7304:1054):
// shown on the Insights tab until the user has logged enough for an analysis.
import type { FoodLogResponse } from '../api/food_log_service';
import type { SymptomLogResponse } from '../api/symptom_log_service';
import { addDays, parseDayKey, toDayKey } from './dayKey';

/** Total food + symptom logs before the Insights tab shows results instead of the early screen. */
export const MIN_LOGS_FOR_INSIGHTS = 30;
/** Most people see their first patterns after about this many days of logging (Figma copy). */
export const DAYS_TO_FIRST_PATTERNS = 14;
/** Rows in the "Symptoms by day" grid, one per week ending with the current week. */
export const HEATMAP_WEEKS = 3;

export type SymptomLevel = 'none' | 'mild' | 'moderate' | 'strong' | 'not_logged';

export interface HeatmapDay {
  day: string; // YYYY-MM-DD, local
  level: SymptomLevel;
  isFuture: boolean; // later this week; drawn empty and can't be tapped
}

/** Same 1–10 cutoffs as the rest of the app (TimelineCardHelpers intensityHex). */
export function levelForIntensity(intensity: number): Exclude<SymptomLevel, 'none' | 'not_logged'> {
  if (intensity >= 7) return 'strong';
  if (intensity >= 4) return 'moderate';
  return 'mild';
}

/** A day counts as logged when it has any food or symptom log. */
export function loggedDays(symptomLogs: SymptomLogResponse[], foodLogs: FoodLogResponse[]): Set<string> {
  const days = new Set<string>();
  for (const log of [...symptomLogs, ...foodLogs]) days.add(toDayKey(new Date(log.timestamp)));
  return days;
}

/** A logged day with no symptoms is "none"; otherwise the day's worst symptom sets the level. */
export function dayLevel(day: string, symptomLogs: SymptomLogResponse[], logged: Set<string>): SymptomLevel {
  if (!logged.has(day)) return 'not_logged';
  const intensities = symptomLogs
    .filter((log) => toDayKey(new Date(log.timestamp)) === day)
    .map((log) => log.intensity);
  return intensities.length === 0 ? 'none' : levelForIntensity(Math.max(...intensities));
}

/** Sunday-first weeks, oldest first, the last one holding today. */
export function buildHeatmapWeeks(
  symptomLogs: SymptomLogResponse[],
  foodLogs: FoodLogResponse[],
  today: Date = new Date(),
): HeatmapDay[][] {
  const todayKey = toDayKey(today);
  const logged = loggedDays(symptomLogs, foodLogs);
  const firstSunday = addDays(todayKey, -today.getDay() - 7 * (HEATMAP_WEEKS - 1));

  return Array.from({ length: HEATMAP_WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = addDays(firstSunday, week * 7 + weekday);
      const isFuture = day > todayKey;
      return { day, isFuture, level: isFuture ? 'not_logged' : dayLevel(day, symptomLogs, logged) };
    }),
  );
}

export interface UpdateSchedule {
  date: Date; // the Sunday it lands on
  isFirst: boolean; // false once the first update has already gone out
}

/**
 * Weekly updates land on Sundays (see utils/weeklyUpdate). The first is the Sunday after the first meal;
 * with no meals yet, it's the coming Sunday.
 */
export function upcomingUpdate(foodLogs: FoodLogResponse[], today: Date = new Date()): UpdateSchedule {
  const todayKey = toDayKey(today);
  const nextSunday = (day: string) => addDays(day, 7 - parseDayKey(day).getDay());
  const firstMeal = foodLogs.map((log) => toDayKey(new Date(log.timestamp))).sort()[0];
  const first = nextSunday(firstMeal ?? todayKey);
  if (first > todayKey) return { date: parseDayKey(first), isFirst: true };
  return { date: parseDayKey(nextSunday(todayKey)), isFirst: false };
}

/** A time for logging on a past day: that day at the current clock time, never later than now. */
export function timestampForDay(day: string, now: Date = new Date()): Date {
  const date = parseDayKey(day);
  date.setHours(now.getHours(), now.getMinutes(), 0, 0);
  return date > now ? now : date;
}
