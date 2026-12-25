import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type * as Notifications from 'expo-notifications';
import { CheckInSaveError, checkInService } from '../../api/check_in_service';
import { foodLogService, FoodLogResponse } from '../../api/food_log_service';
import { useNotGreatSheetStore } from '../../store/notGreatSheetStore';
import { useNotificationPrefsStore } from '../../store/notificationPrefsStore';
import { handleBackgroundNotification } from '../backgroundTask';
import { recordCheckInResponse, scheduleCheckIn } from '../checkInNotification';
import { scheduleMealFollowUp, startMealFollowUps } from '../mealFollowUp';
import { enqueueCheckIn, flushPendingCheckIns, saveInAppCheckIn } from '../pendingCheckIns';
import { handleCheckInResponse, useCheckInResponseLog, useCheckInResponses } from '../useCheckInResponses';

jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval', DATE: 'date' },
  getPermissionsAsync: jest.fn(),
  registerTaskAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getLastNotificationResponseAsync: jest.fn().mockResolvedValue(null),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
let mockSignedIn = true;
jest.mock('@clerk/expo', () => ({ useAuth: () => ({ isSignedIn: mockSignedIn }) }));
jest.mock('../checkInNotification', () => ({
  ...jest.requireActual('../checkInNotification'),
  scheduleCheckIn: jest.fn(),
}));
jest.mock('../../api/check_in_service', () => ({
  ...jest.requireActual('../../api/check_in_service'),
  checkInService: { createCheckIn: jest.fn(), getMealFollowUp: jest.fn() },
}));
jest.mock('../../api/client', () => ({
  ApiError: class ApiError extends Error {
    status?: number;
    constructor(message: string, status?: number) {
      super(message);
      this.status = status;
    }
  },
  apiClient: { post: jest.fn() },
}));

/* eslint-disable @typescript-eslint/no-require-imports -- reach the mocks set up above */
const NotificationsMock = require('expo-notifications') as {
  getPermissionsAsync: jest.Mock;
  cancelScheduledNotificationAsync: jest.Mock;
};
const { apiClient } = require('../../api/client') as { apiClient: { post: jest.Mock } };
/* eslint-enable @typescript-eslint/no-require-imports */
const createCheckIn = checkInService.createCheckIn as jest.Mock;
const getMealFollowUp = checkInService.getMealFollowUp as jest.Mock;

function response(actionIdentifier: string, date = 1000, foodLogId: string | null = 'meal-1') {
  return {
    actionIdentifier,
    notification: {
      date,
      request: { identifier: 'quick-check-in', content: { data: { kind: 'quick-check-in', foodLogId } } },
    },
  } as unknown as Notifications.NotificationResponse;
}

// React Native's jest setup doesn't give AppState a real current state
const setAppState = (state: AppStateStatus) =>
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true, writable: true });

const pending = async () => JSON.parse((await AsyncStorage.getItem('check-ins:pending')) ?? '[]');

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  useNotGreatSheetStore.setState({ request: null });
  useCheckInResponseLog.setState({ received: [] });
  createCheckIn.mockResolvedValue({});
  mockSignedIn = true;
  setAppState('active');
});

describe('recording answers', () => {
  it('queues each answer once, even if the OS reports it again', async () => {
    const at = new Date('2026-12-05T18:00:00Z');

    const first = await recordCheckInResponse(response('okay'), at);
    const again = await recordCheckInResponse(response('okay'), at);

    expect(first).toEqual({ answer: 'okay', foodLogId: 'meal-1', isNew: true });
    expect(again?.isNew).toBe(false);
    expect(await pending()).toEqual([
      { key: 'quick-check-in:1000:okay', choice: 'okay', checkedInAt: at.toISOString(), foodLogId: 'meal-1' },
    ]);
  });

  it('does not queue a plain tap on the notification', async () => {
    expect((await recordCheckInResponse(response('expo.modules.notifications.actions.DEFAULT')))?.answer).toBe(
      'opened'
    );
    expect(await pending()).toEqual([]);
  });
});

describe('flushPendingCheckIns', () => {
  const entry = (key: string, foodLogId: string | null = 'meal-1') => ({
    key,
    choice: 'good' as const,
    checkedInAt: '2026-12-05T18:00:00.000Z',
    foodLogId,
  });

  it('saves queued answers as notification check-ins and clears them', async () => {
    await enqueueCheckIn(entry('a'));

    await expect(flushPendingCheckIns()).resolves.toBe(1);

    expect(createCheckIn).toHaveBeenCalledWith({
      choice: 'good',
      checked_in_at: '2026-12-05T18:00:00.000Z',
      food_log_id: 'meal-1',
      source: 'notification',
    });
    expect(await pending()).toEqual([]);
  });

  it("saves Today's check-in card as an in-app check-in", async () => {
    await saveInAppCheckIn('okay', new Date('2026-12-05T18:30:00.000Z'));

    expect(createCheckIn).toHaveBeenCalledWith({
      choice: 'okay',
      checked_in_at: '2026-12-05T18:30:00.000Z',
      food_log_id: null,
      source: 'in_app',
    });
    expect(await pending()).toEqual([]);
  });

  it("keeps Today's check-in to retry when the server can't be reached", async () => {
    createCheckIn.mockRejectedValueOnce(new CheckInSaveError('offline'));

    await saveInAppCheckIn('good', new Date('2026-12-05T19:00:00.000Z'));

    expect(await pending()).toEqual([
      expect.objectContaining({ choice: 'good', source: 'in_app', checkedInAt: '2026-12-05T19:00:00.000Z' }),
    ]);
  });

  it('keeps answers the server could not take yet, and drops ones it rejected', async () => {
    await enqueueCheckIn(entry('offline'));
    await enqueueCheckIn(entry('server-error'));
    await enqueueCheckIn(entry('bad'));
    createCheckIn
      .mockRejectedValueOnce(new CheckInSaveError('offline'))
      .mockRejectedValueOnce(new CheckInSaveError('oops', 500))
      .mockRejectedValueOnce(new CheckInSaveError('nope', 422));

    await expect(flushPendingCheckIns()).resolves.toBe(0);

    expect((await pending()).map((e: { key: string }) => e.key)).toEqual(['offline', 'server-error']);
  });

  it('keeps an answer queued while a flush is sending, without bringing back sent ones', async () => {
    await enqueueCheckIn(entry('a'));
    // Hold the next queue write open so it overlaps the flush
    let releaseWrite!: () => void;
    const multiSet = AsyncStorage.multiSet.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'multiSet').mockImplementationOnce(async (pairs) => {
      await new Promise<void>((resolve) => (releaseWrite = resolve));
      return multiSet(pairs);
    });

    const flush = flushPendingCheckIns();
    const queued = enqueueCheckIn(entry('b'));
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
    releaseWrite();

    await expect(flush).resolves.toBe(1);
    await queued;
    expect(createCheckIn).toHaveBeenCalledTimes(1);
    expect((await pending()).map((e: { key: string }) => e.key)).toEqual(['b']);
  });

  it('still saves the answer if its meal was deleted', async () => {
    await enqueueCheckIn(entry('a'));
    createCheckIn.mockRejectedValueOnce(new CheckInSaveError('Food log not found', 404));

    await expect(flushPendingCheckIns()).resolves.toBe(1);

    expect(createCheckIn).toHaveBeenLastCalledWith(expect.objectContaining({ food_log_id: null }));
  });
});

describe('handleCheckInResponse', () => {
  it('saves the answer and logs it for the test panel', async () => {
    await handleCheckInResponse(response('good'), 'background', true);

    expect(createCheckIn).toHaveBeenCalledWith(expect.objectContaining({ choice: 'good' }));
    expect(useCheckInResponseLog.getState().received[0]).toMatchObject({ answer: 'good', appState: 'background' });
    expect(useNotGreatSheetStore.getState().request).toBeNull();
  });

  it('opens the Not great sheet for that meal', async () => {
    await handleCheckInResponse(response('not_great'), 'active', true);

    expect(useNotGreatSheetStore.getState().request?.foodLogId).toBe('meal-1');
    expect(createCheckIn).toHaveBeenCalledWith(expect.objectContaining({ choice: 'not_great' }));
  });

  it('opens the Not great sheet only once the app is back in the foreground', async () => {
    setAppState('background');
    let onChange!: (state: AppStateStatus) => void;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementationOnce((_type, listener) => {
      onChange = listener;
      return { remove };
    });

    await handleCheckInResponse(response('not_great'), 'background', true);
    expect(useNotGreatSheetStore.getState().request).toBeNull();

    onChange('active');
    expect(useNotGreatSheetStore.getState().request?.foodLogId).toBe('meal-1');
    expect(remove).toHaveBeenCalled();
  });

  it('waits to save until signed in, and ignores repeats', async () => {
    await handleCheckInResponse(response('okay'), 'active', false);
    expect(createCheckIn).not.toHaveBeenCalled();
    expect(await pending()).toHaveLength(1);

    await handleCheckInResponse(response('not_great', 5), 'active', true);
    useNotGreatSheetStore.setState({ request: null });
    await handleCheckInResponse(response('not_great', 5), 'launched by notification', true);
    expect(useNotGreatSheetStore.getState().request).toBeNull(); // the repeat doesn't reopen it
  });

  it('ignores notifications that are not check-ins', async () => {
    const other = { actionIdentifier: 'x', notification: { request: { content: { data: {} } } } };
    await handleCheckInResponse(other as unknown as Notifications.NotificationResponse, 'active', true);
    expect(useCheckInResponseLog.getState().received).toEqual([]);
  });
});

describe('Android background task', () => {
  it('queues answers and ignores plain deliveries', async () => {
    await handleBackgroundNotification(response('good') as Notifications.NotificationTaskPayload);
    await handleBackgroundNotification({ notification: null, data: {} });

    expect(await pending()).toHaveLength(1);
    expect(createCheckIn).not.toHaveBeenCalled(); // no session in the background; sent on next open
  });
});

describe('meal follow-ups', () => {
  const log = { id: 'meal-1' } as FoodLogResponse;
  const followUp = {
    should_schedule: true,
    fire_at: '2026-12-05T19:00:00Z',
    title: 'How are you feeling right now?',
    body: "It's been an hour since your oatmeal.",
    data: { log_type: 'symptom', food_log_id: 'meal-1' },
  };

  beforeEach(() => {
    useNotificationPrefsStore.setState((s) => ({ enabled: { ...s.enabled, quickCheckIns: true } }));
    NotificationsMock.getPermissionsAsync.mockResolvedValue({ granted: true });
    getMealFollowUp.mockResolvedValue(followUp);
  });

  it('schedules the check-in when the backend says to', async () => {
    await expect(scheduleMealFollowUp(log)).resolves.toBe('scheduled');
    expect(scheduleCheckIn).toHaveBeenCalledWith({
      body: "It's been an hour since your oatmeal.",
      foodLogId: 'meal-1',
      at: new Date('2026-12-05T19:00:00Z'),
    });
  });

  it('respects the Quick check-ins setting, permission, and the backend', async () => {
    useNotificationPrefsStore.setState((s) => ({ enabled: { ...s.enabled, quickCheckIns: false } }));
    await expect(scheduleMealFollowUp(log)).resolves.toBe('turned-off');

    useNotificationPrefsStore.setState((s) => ({ enabled: { ...s.enabled, quickCheckIns: true } }));
    NotificationsMock.getPermissionsAsync.mockResolvedValue({ granted: false });
    await expect(scheduleMealFollowUp(log)).resolves.toBe('no-permission');

    NotificationsMock.getPermissionsAsync.mockResolvedValue({ granted: true });
    getMealFollowUp.mockResolvedValue({ ...followUp, should_schedule: false });
    await expect(scheduleMealFollowUp(log)).resolves.toBe('too-late');

    expect(scheduleCheckIn).not.toHaveBeenCalled();
  });

  it('runs whenever a meal is logged', async () => {
    startMealFollowUps();
    startMealFollowUps(); // only listens once
    apiClient.post.mockResolvedValue({ data: log });

    await foodLogService.createFoodLog({ food_id: 'f', timestamp: 'now', username: 'me' });
    await new Promise<void>((resolve) => setImmediate(() => resolve()));

    expect(getMealFollowUp).toHaveBeenCalledTimes(1);
    expect(getMealFollowUp).toHaveBeenCalledWith('meal-1');
  });
});

describe('signing out', () => {
  const entry = { key: 'a', choice: 'good' as const, checkedInAt: '2026-12-05T18:00:00.000Z', foodLogId: 'meal-1' };

  it('cancels the scheduled check-in and forgets answers not sent yet', async () => {
    createCheckIn.mockRejectedValue(new CheckInSaveError('offline'));
    const { rerender } = renderHook(() => useCheckInResponses());
    await enqueueCheckIn(entry);
    NotificationsMock.cancelScheduledNotificationAsync.mockClear();

    mockSignedIn = false;
    rerender({});

    await waitFor(async () => expect(await pending()).toEqual([]));
    expect(NotificationsMock.cancelScheduledNotificationAsync).toHaveBeenCalledWith('quick-check-in');
  });

  it('keeps answers queued before anyone signed in', async () => {
    mockSignedIn = false;
    await enqueueCheckIn(entry);

    renderHook(() => useCheckInResponses());
    await new Promise<void>((resolve) => setImmediate(() => resolve()));

    expect((await pending()).map((e: { key: string }) => e.key)).toEqual(['a']);
    expect(NotificationsMock.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  });
});
