import type { SymptomLogResponse } from '../api/symptom_log_service';
import type { SymptomItem } from '../types/logs';

export interface SymptomCount {
  symptomId: string;
  name: string;
  location: string;
  sensation: string;
  count: number;
  avgIntensity: number; // rounded to one decimal; 0 when there are no logs
}

/** Per-symptom log count and average severity, most logged first. Symptoms never logged are left out. */
export function symptomCounts(logs: SymptomLogResponse[], symptoms: SymptomItem[]): SymptomCount[] {
  const intensities: Record<string, number[]> = {};
  for (const log of logs) (intensities[log.symptom_id] ??= []).push(log.intensity);

  return symptoms
    .map((s) => {
      const values = intensities[s.id] ?? [];
      const avg = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;
      return {
        symptomId: s.id,
        name: s.name,
        location: s.location,
        sensation: s.sensation,
        count: values.length,
        avgIntensity: Math.round(avg * 10) / 10,
      };
    })
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);
}
