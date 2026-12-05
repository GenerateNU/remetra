/**
 * The evening log reminder: one notification a day, at the time set in Profile → Notifications.
 * Tapping it opens the log sheet so the user can finish today's log.
 */
import * as Notifications from 'expo-notifications';
import { useNotificationPrefsStore } from '../store/notificationPrefsStore';

export const EVENING_REMINDER_ID = 'evening-log-reminder';
export const EVENING_REMINDER_TITLE = 'Finish today’s log';
export const EVENING_REMINDER_BODY = 'Take a minute to add anything you ate or felt today.';

export type EveningReminderResult = 'scheduled' | 'turned-off' | 'no-permission';

/** Make the scheduled reminder match the settings: cancel it, then schedule it again if it's on. */
export async function syncEveningReminder(): Promise<EveningReminderResult> {
  await Notifications.cancelScheduledNotificationAsync(EVENING_REMINDER_ID);
  const { enabled, eveningReminder } = useNotificationPrefsStore.getState();
  if (!enabled.eveningLog) return 'turned-off';
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return 'no-permission';
  await Notifications.scheduleNotificationAsync({
    identifier: EVENING_REMINDER_ID,
    content: { title: EVENING_REMINDER_TITLE, body: EVENING_REMINDER_BODY, data: { kind: 'evening-log' } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: eveningReminder.hour,
      minute: eveningReminder.minute,
    },
  });
  return 'scheduled';
}

export function isEveningReminderResponse(response: Notifications.NotificationResponse): boolean {
  const data = response.notification.request.content.data as { kind?: string } | undefined;
  return data?.kind === 'evening-log';
}
