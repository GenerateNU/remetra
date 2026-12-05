/** App-wide notification setup: how notifications show while the app is open, and permission. */
import * as Notifications from 'expo-notifications';
import { registerCheckInBackgroundTask } from './backgroundTask';
import { registerCheckInCategory } from './checkInNotification';
import { startMealFollowUps } from './mealFollowUp';

let configured = false;

/** Call once at launch. Shows notifications as banners even when the app is open. */
export async function configureNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  startMealFollowUps();
  await registerCheckInCategory();
  await registerCheckInBackgroundTask();
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

/** Ask for permission if we haven't yet. iOS only lets us ask once, so call this at a deliberate moment. */
export async function ensureNotificationPermission(): Promise<PermissionState> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'denied';
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : asked.canAskAgain ? 'undetermined' : 'denied';
}
