/**
 * Android only: saves a check-in answer tapped while the app is closed.
 *
 * Android runs this task for notification button taps even when the app isn't running. There's
 * no signed-in session here, so it only queues the answer; it's sent the next time the app opens.
 * iOS doesn't run anything for buttons that don't open the app when it's closed, so this does
 * nothing there. This file must be imported from index.ts so the task exists at startup.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { recordCheckInResponse } from './checkInNotification';

export const CHECK_IN_BACKGROUND_TASK = 'quick-check-in-background';

export async function handleBackgroundNotification(data: Notifications.NotificationTaskPayload): Promise<void> {
  if ('actionIdentifier' in data) await recordCheckInResponse(data);
}

if (Platform.OS === 'android') {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(CHECK_IN_BACKGROUND_TASK, async ({ data, error }) => {
    if (error || !data) return;
    await handleBackgroundNotification(data);
  });
}

/** Turn the task on. Safe to call on every launch; does nothing on iOS or where unsupported (Expo Go). */
export async function registerCheckInBackgroundTask(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.registerTaskAsync(CHECK_IN_BACKGROUND_TASK);
  } catch (e) {
    console.warn('Check-in background task unavailable', e);
  }
}
