/** App-wide notification setup: how notifications show while the app is open, and what's scheduled. */
import * as Notifications from 'expo-notifications';
import { registerCheckInBackgroundTask } from './backgroundTask';
import { registerCheckInCategory } from './checkInNotification';
import { startMealFollowUps } from './mealFollowUp';
import { startNotificationSync } from './notificationSchedule';

export { askForNotificationPermission, getNotificationPermission, type PermissionState } from './permission';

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
  startNotificationSync();
  await registerCheckInCategory();
  await registerCheckInBackgroundTask();
}
