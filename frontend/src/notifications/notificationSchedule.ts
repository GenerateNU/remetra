/**
 * Keeps scheduled notifications in step with Profile → Notifications.
 *
 * Runs when the app starts, when a setting changes, and when the app comes back to the foreground
 * (the user may have just turned notifications on in the phone's Settings).
 */
import { AppState } from 'react-native';
import { useNotificationPrefsStore } from '../store/notificationPrefsStore';
import { cancelCheckIn } from './checkInNotification';
import { syncEveningReminder } from './eveningReminder';

let queue: Promise<void> = Promise.resolve();

/**
 * Cancel the pending check-in if Quick check-ins is off, and reschedule the evening reminder.
 * Runs one at a time, so quick toggling can't leave a reminder scheduled after it was turned off.
 */
export function syncNotificationSchedule(): Promise<void> {
  queue = queue
    .then(async () => {
      if (!useNotificationPrefsStore.getState().enabled.quickCheckIns) await cancelCheckIn();
      await syncEveningReminder();
    })
    .catch((e) => console.warn('Could not update scheduled notifications', e));
  return queue;
}

let started = false;

/** Call once at launch. */
export function startNotificationSync(): void {
  if (started) return;
  started = true;

  const prefs = useNotificationPrefsStore;
  // Wait for saved settings to load, so we don't schedule from the defaults first
  if (prefs.persist.hasHydrated()) syncNotificationSchedule();
  else prefs.persist.onFinishHydration(() => syncNotificationSchedule());

  prefs.subscribe((now, before) => {
    if (
      now.enabled.quickCheckIns !== before.enabled.quickCheckIns ||
      now.enabled.eveningLog !== before.enabled.eveningLog ||
      now.eveningReminder !== before.eveningReminder
    ) {
      syncNotificationSchedule();
    }
  });

  AppState.addEventListener('change', (state) => {
    if (state === 'active') syncNotificationSchedule();
  });
}
