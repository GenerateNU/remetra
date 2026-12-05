import * as Notifications from 'expo-notifications';
import {
  CHECK_IN_CATEGORY,
  CHECK_IN_NOTIFICATION_ID,
  cancelCheckIn,
  readCheckInResponse,
  registerCheckInCategory,
  scheduleCheckIn,
} from '../checkInNotification';
import { EVENING_REMINDER_ID } from '../eveningReminder';
import { askForNotificationPermission, configureNotifications, getNotificationPermission } from '../notificationSetup';

jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval', DATE: 'date', DAILY: 'daily' },
  setNotificationCategoryAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
}));

const mocked = Notifications as jest.Mocked<typeof Notifications>;

afterEach(() => jest.clearAllMocks());

function response(actionIdentifier: string, data: Record<string, unknown>) {
  return {
    actionIdentifier,
    notification: { request: { content: { data } } },
  } as unknown as Notifications.NotificationResponse;
}

describe('registerCheckInCategory', () => {
  it('registers the three answers; only "Not great" opens the app', async () => {
    await registerCheckInCategory();

    expect(mocked.setNotificationCategoryAsync).toHaveBeenCalledWith(CHECK_IN_CATEGORY, [
      { identifier: 'good', buttonTitle: 'I feel good', options: { opensAppToForeground: false } },
      { identifier: 'okay', buttonTitle: 'Okay', options: { opensAppToForeground: false } },
      { identifier: 'not_great', buttonTitle: 'Not great', options: { opensAppToForeground: true } },
    ]);
  });
});

describe('scheduleCheckIn', () => {
  it('replaces any pending check-in and schedules at the given time', async () => {
    const at = new Date('2026-12-05T18:00:00Z');

    await scheduleCheckIn({ body: "It's been an hour since your oatmeal.", foodLogId: 'meal-1', at });

    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith(CHECK_IN_NOTIFICATION_ID);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: CHECK_IN_NOTIFICATION_ID,
      content: {
        title: 'How are you feeling right now?',
        body: "It's been an hour since your oatmeal.",
        categoryIdentifier: CHECK_IN_CATEGORY,
        data: { kind: 'quick-check-in', foodLogId: 'meal-1' },
      },
      trigger: { type: 'date', date: at },
    });
  });

  it('can schedule a number of seconds from now', async () => {
    await scheduleCheckIn({ body: 'Test', inSeconds: 10 });

    expect(mocked.scheduleNotificationAsync.mock.calls[0][0].trigger).toEqual({ type: 'timeInterval', seconds: 10 });
  });

  it('cancels', async () => {
    await cancelCheckIn();
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith(CHECK_IN_NOTIFICATION_ID);
  });
});

describe('readCheckInResponse', () => {
  const data = { kind: 'quick-check-in', foodLogId: 'meal-1' };

  it('reads which answer was picked', () => {
    expect(readCheckInResponse(response('okay', data))).toEqual({ answer: 'okay', foodLogId: 'meal-1' });
  });

  it('treats a tap on the notification itself as opened', () => {
    const tap = response(Notifications.DEFAULT_ACTION_IDENTIFIER, data);
    expect(readCheckInResponse(tap)?.answer).toBe('opened');
  });

  it('ignores other notifications', () => {
    expect(readCheckInResponse(response('okay', { kind: 'something-else' }))).toBeNull();
  });
});

describe('notification setup', () => {
  it('shows banners while the app is open and registers the category once', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, status: 'undetermined' } as never);
    await configureNotifications();
    await configureNotifications();

    expect(mocked.setNotificationHandler).toHaveBeenCalledTimes(1);
    expect(mocked.setNotificationCategoryAsync).toHaveBeenCalledTimes(1);
    const handler = mocked.setNotificationHandler.mock.calls[0][0]!;
    await expect(handler.handleNotification({} as Notifications.Notification)).resolves.toMatchObject({
      shouldShowBanner: true,
    });
  });

  it.each([
    [{ granted: true, status: 'granted' }, 'granted'],
    [{ granted: false, status: 'denied' }, 'denied'],
    [{ granted: false, status: 'undetermined' }, 'undetermined'],
  ])('reads permission %o as %s', async (current, expected) => {
    mocked.getPermissionsAsync.mockResolvedValue(current as never);
    await expect(getNotificationPermission()).resolves.toBe(expected);
  });

  it('asks only if the user has never answered', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied' } as never);
    await expect(askForNotificationPermission()).resolves.toBe('denied');

    mocked.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' } as never);
    await expect(askForNotificationPermission()).resolves.toBe('granted');

    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('schedules the evening reminder as soon as permission is granted', async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'undetermined' } as never);
    mocked.requestPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' } as never);
    mocked.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' } as never);

    await expect(askForNotificationPermission()).resolves.toBe('granted');

    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ identifier: EVENING_REMINDER_ID })
    );
  });

  it('reports a "no" to the prompt as denied', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, status: 'undetermined' } as never);
    mocked.requestPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied' } as never);

    await expect(askForNotificationPermission()).resolves.toBe('denied');
  });
});
