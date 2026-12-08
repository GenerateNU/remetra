/**
 * After a meal is logged, schedule the lock-screen check-in for an hour later.
 *
 * The backend decides when (and whether) to ask; the app only schedules it if Quick check-ins is
 * on and notifications are allowed. The first meal logged is when we ask for permission, since
 * that's the moment a check-in would be scheduled.
 */
import { checkInService } from '../api/check_in_service';
import { FoodLogResponse, onFoodLogged } from '../api/food_log_service';
import { useNotificationPrefsStore } from '../store/notificationPrefsStore';
import { scheduleCheckIn } from './checkInNotification';
import { askForNotificationPermission } from './permission';

export type FollowUpResult = 'scheduled' | 'turned-off' | 'no-permission' | 'too-late';

export async function scheduleMealFollowUp(log: FoodLogResponse): Promise<FollowUpResult> {
  if (!useNotificationPrefsStore.getState().enabled.quickCheckIns) return 'turned-off';
  if ((await askForNotificationPermission()) !== 'granted') return 'no-permission';
  const followUp = await checkInService.getMealFollowUp(log.id);
  if (!followUp.should_schedule) return 'too-late';
  await scheduleCheckIn({ body: followUp.body, foodLogId: log.id, at: new Date(followUp.fire_at) });
  return 'scheduled';
}

let stop: (() => void) | null = null;

/** Start scheduling check-ins for new meals. Safe to call more than once. */
export function startMealFollowUps(): void {
  stop ??= onFoodLogged((log) => {
    scheduleMealFollowUp(log).catch((e) => console.warn('Could not schedule the meal check-in', e));
  });
}
