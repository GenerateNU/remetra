/**
 * Check-in answers waiting to be saved.
 *
 * Answers from the notification are written here first and sent to the backend when the user is
 * signed in and online. That covers answers that arrive while the app can't reach the server
 * (offline, signed-out, or Android's background task, which runs without a session), and it
 * stops the same answer being saved twice when the OS reports it again on the next launch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CheckInChoice, CheckInSaveError, checkInService } from '../api/check_in_service';

const PENDING_KEY = 'check-ins:pending';
const SEEN_KEY = 'check-ins:seen';
const MAX_SEEN = 50;

export interface PendingCheckIn {
  key: string; // identifies one answer to one notification
  choice: CheckInChoice;
  checkedInAt: string; // ISO
  foodLogId: string | null;
}

async function readList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

/** Queue an answer. Returns false if this exact answer was already queued or saved. */
export async function enqueueCheckIn(entry: PendingCheckIn): Promise<boolean> {
  const seen = await readList<string>(SEEN_KEY);
  if (seen.includes(entry.key)) return false;
  const pending = await readList<PendingCheckIn>(PENDING_KEY);
  await AsyncStorage.multiSet([
    [PENDING_KEY, JSON.stringify([...pending, entry])],
    [SEEN_KEY, JSON.stringify([...seen, entry.key].slice(-MAX_SEEN))],
  ]);
  return true;
}

let flushing: Promise<number> | null = null;

/**
 * Send queued answers. Keeps an answer for later if the server couldn't be reached; drops it if
 * the server rejected it for good. Returns how many were saved.
 */
export function flushPendingCheckIns(): Promise<number> {
  flushing ??= (async () => {
    try {
      const pending = await readList<PendingCheckIn>(PENDING_KEY);
      const keep: PendingCheckIn[] = [];
      let saved = 0;
      for (const entry of pending) {
        const result = await save(entry);
        if (result === 'saved') saved += 1;
        if (result === 'retry') keep.push(entry);
      }
      // Answers queued while this ran are added after `pending`, so keep those too
      const latest = await readList<PendingCheckIn>(PENDING_KEY);
      const added = latest.filter((e) => !pending.some((p) => p.key === e.key));
      await AsyncStorage.setItem(PENDING_KEY, JSON.stringify([...keep, ...added]));
      return saved;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

async function save(entry: PendingCheckIn, withMeal = true): Promise<'saved' | 'retry' | 'dropped'> {
  try {
    await checkInService.createCheckIn({
      choice: entry.choice,
      checked_in_at: entry.checkedInAt,
      food_log_id: withMeal ? entry.foodLogId : null,
      source: 'notification',
    });
    return 'saved';
  } catch (e) {
    const status = e instanceof CheckInSaveError ? e.status : undefined;
    // The meal was deleted since: keep the answer, just without the link
    if (status === 404 && withMeal && entry.foodLogId) return save(entry, false);
    // No answer from the server, signed out, or a server error: try again later
    if (status === undefined || status === 401 || status >= 500) return 'retry';
    return 'dropped';
  }
}
