/**
 * Check-in answers waiting to be saved.
 *
 * Answers from the notification, and from Today's check-in card, are written here first and sent
 * to the backend when the user is signed in and online. That covers answers that arrive while the app can't reach the server
 * (offline, signed-out, or Android's background task, which runs without a session), and it
 * stops the same answer being saved twice when the OS reports it again on the next launch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CheckInChoice, CheckInSaveError, CheckInSource, checkInService } from '../api/check_in_service';

const PENDING_KEY = 'check-ins:pending';
const SEEN_KEY = 'check-ins:seen';
const MAX_SEEN = 50;

export interface PendingCheckIn {
  key: string; // identifies one answer to one notification
  choice: CheckInChoice;
  checkedInAt: string; // ISO
  foodLogId: string | null;
  source?: CheckInSource; // notification when missing (answers queued before this field existed)
}

async function readList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

// Every read-then-write of the stored lists runs one at a time, so an answer queued while a flush
// is sending can't be lost or bring back answers that were already sent.
let storage: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = storage.then(task, task);
  storage = run.catch(() => undefined);
  return run;
}

/** Queue an answer. Returns false if this exact answer was already queued or saved. */
export function enqueueCheckIn(entry: PendingCheckIn): Promise<boolean> {
  return oneAtATime(async () => {
    const seen = await readList<string>(SEEN_KEY);
    if (seen.includes(entry.key)) return false;
    const pending = await readList<PendingCheckIn>(PENDING_KEY);
    await AsyncStorage.multiSet([
      [PENDING_KEY, JSON.stringify([...pending, entry])],
      [SEEN_KEY, JSON.stringify([...seen, entry.key].slice(-MAX_SEEN))],
    ]);
    return true;
  });
}

/** Save a pick from Today's check-in card. Queued first, so it isn't lost if the server can't be reached. */
export async function saveInAppCheckIn(choice: CheckInChoice, at: Date): Promise<void> {
  const checkedInAt = at.toISOString();
  await enqueueCheckIn({ key: `in_app:${checkedInAt}`, choice, checkedInAt, foodLogId: null, source: 'in_app' });
  await flushPendingCheckIns();
}

/** Forget answers not sent yet, e.g. on sign-out, so they can't be saved to the next account. */
export function clearPendingCheckIns(): Promise<void> {
  return oneAtATime(() => AsyncStorage.removeItem(PENDING_KEY));
}

let flushing: Promise<number> | null = null;

/**
 * Send queued answers. Keeps an answer for later if the server couldn't be reached; drops it if
 * the server rejected it for good. Returns how many were saved.
 */
export function flushPendingCheckIns(): Promise<number> {
  flushing ??= (async () => {
    try {
      const pending = await oneAtATime(() => readList<PendingCheckIn>(PENDING_KEY));
      const done = new Set<string>();
      let saved = 0;
      for (const entry of pending) {
        const result = await save(entry);
        if (result === 'saved') saved += 1;
        if (result !== 'retry') done.add(entry.key);
      }
      // Remove only what this flush finished: answers queued meanwhile stay in the list
      await oneAtATime(async () => {
        const latest = await readList<PendingCheckIn>(PENDING_KEY);
        await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(latest.filter((e) => !done.has(e.key))));
      });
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
      source: entry.source ?? 'notification',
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
