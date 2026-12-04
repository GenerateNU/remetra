/** Numbers on the Profile "Your garden" card. */
import { addDays, toDayKey } from './dayKey';

export interface GardenStats {
  daysLogged: number;
  thisWeek: number;
  insights: number;
}

// An association only counts as a learned insight once Fisher's test says it's unlikely to be chance
export const INSIGHT_P_VALUE = 0.05;

/**
 * daysLogged: distinct days with any food or symptom log.
 * thisWeek: how many of the last 7 days (today included) have a log.
 */
export function gardenStats(
  logTimestamps: string[],
  associations: { key_metrics: { fishers_p_value: number } }[],
  now: Date = new Date()
): GardenStats {
  const days = new Set(logTimestamps.map((t) => toDayKey(new Date(t))));
  const today = toDayKey(now);
  let thisWeek = 0;
  for (let i = 0; i < 7; i++) {
    if (days.has(addDays(today, -i))) thisWeek++;
  }
  const insights = associations.filter((a) => a.key_metrics.fishers_p_value < INSIGHT_P_VALUE).length;
  return { daysLogged: days.size, thisWeek, insights };
}

/** "Oct 7" from the account's created_at, or '' if it's missing. */
export function formatPlantedDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Row detail like "Shellfish, mushrooms, pork" (first three, then "+2 more"). */
export function summarizeNames(names: string[], max = 3): string {
  if (names.length === 0) return '';
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? `${shown} +${names.length - max} more` : shown;
}

/** 0 seed, 1 sprout (one leaf), 2 two leaves, 3 three leaves, 4 full height with a bud. */
export type PlantStage = 0 | 1 | 2 | 3 | 4;

// Fewest days logged to reach each stage
export const STAGE_DAYS = [0, 1, 3, 6, 10] as const;

export function plantStage(daysLogged: number): PlantStage {
  let stage = 0;
  STAGE_DAYS.forEach((days, i) => {
    if (daysLogged >= days) stage = i;
  });
  return stage as PlantStage;
}
