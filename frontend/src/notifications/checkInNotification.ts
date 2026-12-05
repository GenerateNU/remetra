/**
 * The lock-screen Quick check-in: "How are you feeling right now?" with three answers.
 *
 * iOS shows the answers when the notification is long-pressed; Android shows them under it.
 * "I feel good" and "Okay" answer without opening the app. "Not great" opens it so the user can
 * log what's wrong.
 */
import * as Notifications from 'expo-notifications';
import type { CheckInChoice } from '../api/check_in_service';
import { enqueueCheckIn } from './pendingCheckIns';

export type { CheckInChoice };

export const CHECK_IN_CATEGORY = 'quick-check-in';

// One pending check-in at a time: scheduling again replaces it, so two meals close together
// don't stack two notifications.
export const CHECK_IN_NOTIFICATION_ID = 'quick-check-in';

export const CHECK_IN_ACTIONS: { choice: CheckInChoice; title: string; opensApp: boolean }[] = [
  { choice: 'good', title: 'I feel good', opensApp: false },
  { choice: 'okay', title: 'Okay', opensApp: false },
  { choice: 'not_great', title: 'Not great', opensApp: true },
];

export const CHECK_IN_TITLE = 'How are you feeling right now?';

export interface CheckInData {
  kind: 'quick-check-in';
  foodLogId: string | null;
}

/** Register the three answer buttons with the OS. Safe to call on every launch. */
export async function registerCheckInCategory(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(
    CHECK_IN_CATEGORY,
    CHECK_IN_ACTIONS.map(({ choice, title, opensApp }) => ({
      identifier: choice,
      buttonTitle: title,
      options: { opensAppToForeground: opensApp },
    }))
  );
}

interface ScheduleCheckInOptions {
  body: string;
  foodLogId?: string | null;
  at?: Date; // when to show it
  inSeconds?: number; // or how long from now (used by the test button)
}

/** Schedule the check-in, replacing any pending one. */
export async function scheduleCheckIn({ body, foodLogId = null, at, inSeconds }: ScheduleCheckInOptions): Promise<void> {
  const trigger: Notifications.NotificationTriggerInput =
    inSeconds !== undefined
      ? { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, inSeconds) }
      : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at ?? new Date() };
  const data: CheckInData = { kind: 'quick-check-in', foodLogId };

  await Notifications.cancelScheduledNotificationAsync(CHECK_IN_NOTIFICATION_ID);
  await Notifications.scheduleNotificationAsync({
    identifier: CHECK_IN_NOTIFICATION_ID,
    content: { title: CHECK_IN_TITLE, body, categoryIdentifier: CHECK_IN_CATEGORY, data: { ...data } },
    trigger,
  });
}

export async function cancelCheckIn(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(CHECK_IN_NOTIFICATION_ID);
}

/**
 * Which answer a notification response carries: one of the three choices, 'opened' if the user
 * tapped the notification itself, or null if it isn't a check-in.
 */
export function readCheckInResponse(
  response: Notifications.NotificationResponse
): { answer: CheckInChoice | 'opened'; foodLogId: string | null } | null {
  const data = response.notification.request.content.data as Partial<CheckInData> | undefined;
  if (data?.kind !== 'quick-check-in') return null;
  const action = CHECK_IN_ACTIONS.find((a) => a.choice === response.actionIdentifier);
  return { answer: action ? action.choice : 'opened', foodLogId: data.foodLogId ?? null };
}

/** A key for one answer to one delivered notification, so the same answer is never saved twice. */
export function checkInResponseKey(response: Notifications.NotificationResponse): string {
  const { request, date } = response.notification;
  return `${request.identifier}:${date}:${response.actionIdentifier}`;
}

/**
 * Queue the answer in a notification response for saving. Returns what was answered and whether
 * it's new (false if this answer was already handled, e.g. reported again after a relaunch).
 */
export async function recordCheckInResponse(
  response: Notifications.NotificationResponse,
  now: Date = new Date()
): Promise<{ answer: CheckInChoice | 'opened'; foodLogId: string | null; isNew: boolean } | null> {
  const read = readCheckInResponse(response);
  if (!read) return null;
  if (read.answer === 'opened') return { ...read, isNew: false };
  const isNew = await enqueueCheckIn({
    key: checkInResponseKey(response),
    choice: read.answer,
    checkedInAt: now.toISOString(),
    foodLogId: read.foodLogId,
  });
  return { ...read, isNew };
}
