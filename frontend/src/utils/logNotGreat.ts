/**
 * Saving the "Not great" sheet: one symptom log per feeling picked, in the place picked.
 *
 * Symptoms are a feeling plus a place (e.g. "Cramping — Lower stomach"). Like the main symptom
 * form, an existing symptom with the same feeling and place is reused instead of making a new one.
 */
import { symptomLogService } from '../api/symptom_log_service';
import { useBankStore } from '../store/bankStore';
import { useAuthStore } from '../store/useAuthStore';

export const NOT_GREAT_FEELINGS = ['Cramping', 'Bloating', 'Nausea', 'Headache', 'Itchy skin', 'Joint pain', 'Tired'];
export const NOT_GREAT_PLACES = ['Lower stomach', 'Upper stomach', 'Head', 'Skin', 'Joints'];
export const DEFAULT_PLACE = 'Whole Body';

export interface NotGreatDetails {
  feelings: string[];
  place: string | null;
  intensity: number; // 1 to 10
  startedAt: Date;
}

const norm = (value: string) => value.trim().toLowerCase();

async function symptomIdFor(feeling: string, place: string): Promise<string> {
  const bank = useBankStore.getState();
  if (bank.symptoms.length === 0) await bank.fetchSymptoms();
  const existing = useBankStore
    .getState()
    .symptoms.find((s) => norm(s.sensation) === norm(feeling) && norm(s.location) === norm(place));
  if (existing) return existing.id;
  const created = await useBankStore.getState().addSymptom(`${feeling} — ${place}`, place, feeling);
  if (!created) throw new Error(`Couldn't save ${feeling.toLowerCase()}.`);
  return created;
}

/** Save the details as symptom logs. Throws if any of them fails. */
export async function logNotGreat({ feelings, place, intensity, startedAt }: NotGreatDetails): Promise<number> {
  const where = place ?? DEFAULT_PLACE;
  const username = useAuthStore.getState().user.name ?? '';
  for (const feeling of feelings) {
    const symptomId = await symptomIdFor(feeling, where);
    await symptomLogService.createSymptomLog({
      symptom_id: symptomId,
      intensity,
      timestamp: startedAt.toISOString(),
      username,
    });
  }
  return feelings.length;
}

/** The time to suggest for "Started around": the answer time, rounded down to the quarter hour. */
export function suggestedStart(answeredAt: Date): Date {
  const start = new Date(answeredAt);
  start.setMinutes(Math.floor(start.getMinutes() / 15) * 15, 0, 0);
  return start;
}
