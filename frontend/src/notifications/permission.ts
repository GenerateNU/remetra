/**
 * Notification permission.
 *
 * iOS shows the system prompt only once, so we ask at a moment that explains itself: the first
 * time a meal is logged (that's when a check-in would be scheduled), or when the user turns a
 * reminder on in Profile → Notifications. After that, a denied permission can only be changed in the
 * phone's Settings.
 */
import * as Notifications from 'expo-notifications';
import { syncNotificationSchedule } from './notificationSchedule';

export type PermissionState = 'granted' | 'denied' | 'undetermined';

function toState(permission: Notifications.NotificationPermissionsStatus): PermissionState {
  if (permission.granted) return 'granted';
  return permission.status === 'undetermined' ? 'undetermined' : 'denied';
}

export async function getNotificationPermission(): Promise<PermissionState> {
  return toState(await Notifications.getPermissionsAsync());
}

/**
 * Show the system prompt if the user hasn't answered it yet. Never asks again after a "no".
 * When permission is newly granted, schedules the reminders that were waiting on it.
 */
export async function askForNotificationPermission(): Promise<PermissionState> {
  const current = toState(await Notifications.getPermissionsAsync());
  if (current !== 'undetermined') return current;
  const asked = toState(await Notifications.requestPermissionsAsync());
  if (asked === 'granted') await syncNotificationSchedule();
  return asked;
}
