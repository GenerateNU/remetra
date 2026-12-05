import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import { PermissionNotice } from '../../screens/main/NotificationSettingsScreen';
import { DEFAULT_NOTIFICATION_PREFS, useNotificationPrefsStore } from '../../store/notificationPrefsStore';
import { useUIStore } from '../../store/uiStore';
import { CHECK_IN_NOTIFICATION_ID } from '../checkInNotification';
import { EVENING_REMINDER_ID, syncEveningReminder } from '../eveningReminder';
import { startNotificationSync, syncNotificationSchedule } from '../notificationSchedule';
import { handleCheckInResponse, whenActive } from '../useCheckInResponses';

// The first render loads the icon library; give CI room
jest.setTimeout(20000);

jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval', DATE: 'date', DAILY: 'daily' },
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));
jest.mock('@clerk/expo', () => ({ useAuth: () => ({ isSignedIn: true }) }));

// React Native's test mock doesn't track the app state; set it directly
const setAppState = (state: string) =>
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true, writable: true });

const mocked = Notifications as jest.Mocked<typeof Notifications>;
const prefs = useNotificationPrefsStore;

const setPrefs = (enabled: Partial<typeof DEFAULT_NOTIFICATION_PREFS.enabled>, hour = 20, minute = 0) =>
  prefs.setState({
    enabled: { ...DEFAULT_NOTIFICATION_PREFS.enabled, ...enabled },
    eveningReminder: { hour, minute },
  });

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  setPrefs({});
  mocked.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted' } as never);
});

describe('syncEveningReminder', () => {
  it('schedules a daily reminder at the chosen time, replacing the old one', async () => {
    setPrefs({}, 21, 30);

    await expect(syncEveningReminder()).resolves.toBe('scheduled');

    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith(EVENING_REMINDER_ID);
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: EVENING_REMINDER_ID,
      content: {
        title: 'Finish today’s log',
        body: 'Take a minute to add anything you ate or felt today.',
        data: { kind: 'evening-log' },
      },
      trigger: { type: 'daily', hour: 21, minute: 30 },
    });
  });

  it('only cancels when it is turned off or not allowed', async () => {
    setPrefs({ eveningLog: false });
    await expect(syncEveningReminder()).resolves.toBe('turned-off');

    setPrefs({});
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied' } as never);
    await expect(syncEveningReminder()).resolves.toBe('no-permission');

    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('syncNotificationSchedule', () => {
  it('cancels the pending check-in when Quick check-ins is off', async () => {
    setPrefs({ quickCheckIns: false });
    await syncNotificationSchedule();
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith(CHECK_IN_NOTIFICATION_ID);
  });

  it('leaves the pending check-in alone when Quick check-ins is on', async () => {
    await syncNotificationSchedule();
    expect(mocked.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith(CHECK_IN_NOTIFICATION_ID);
  });

  it('keeps going after a failure', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mocked.cancelScheduledNotificationAsync.mockRejectedValueOnce(new Error('boom'));
    await syncNotificationSchedule();
    await syncNotificationSchedule();
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it('follows the settings: the toggle and the time reschedule, other changes do not', async () => {
    startNotificationSync();
    await syncNotificationSchedule(); // let the launch sync finish
    jest.clearAllMocks();

    prefs.getState().setEveningReminder(19, 15);
    await syncNotificationSchedule();
    expect(mocked.scheduleNotificationAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ trigger: { type: 'daily', hour: 19, minute: 15 } })
    );

    jest.clearAllMocks();
    prefs.getState().setEnabled('eveningLog', false);
    prefs.getState().setEnabled('weeklyUpdate', false);
    await syncNotificationSchedule();
    // One sync for the evening toggle and the one awaited above; weekly update didn't add one
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe('tapping the evening reminder', () => {
  const tap = (date: number) =>
    ({
      actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
      notification: { date, request: { identifier: EVENING_REMINDER_ID, content: { data: { kind: 'evening-log' } } } },
    }) as unknown as Notifications.NotificationResponse;

  it('opens the log sheet once per tap', async () => {
    setAppState('active');
    useUIStore.setState({ showLogModal: false });

    await handleCheckInResponse(tap(1), 'launched by notification', false);
    expect(useUIStore.getState().showLogModal).toBe(true);

    useUIStore.getState().closeLogModal();
    await handleCheckInResponse(tap(1), 'launched by notification', true); // reported again after sign-in
    expect(useUIStore.getState().showLogModal).toBe(false);

    await handleCheckInResponse(tap(2), 'background', true); // the next evening
    expect(useUIStore.getState().showLogModal).toBe(true);
  });
});

describe('whenActive', () => {
  it('waits for the app to be fully open before running', () => {
    const listeners: ((state: string) => void)[] = [];
    const remove = jest.fn();
    setAppState('background');
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove };
    });
    const run = jest.fn();

    whenActive(run);
    listeners[0]('inactive');
    expect(run).not.toHaveBeenCalled();
    listeners[0]('active');

    expect(run).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalled();
  });
});

describe('PermissionNotice', () => {
  it('says nothing when notifications are allowed', () => {
    render(<PermissionNotice permission="granted" onAsk={jest.fn()} />);
    expect(screen.toJSON()).toBeNull();
  });

  it('offers to turn them on if never asked', () => {
    const onAsk = jest.fn();
    render(<PermissionNotice permission="undetermined" onAsk={onAsk} />);

    fireEvent.press(screen.getByLabelText('Turn on notifications'));

    expect(onAsk).toHaveBeenCalled();
  });

  it('links to Settings once they have been turned off', () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    render(<PermissionNotice permission="denied" onAsk={jest.fn()} />);

    expect(screen.getByText('Notifications are off for Remetra')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Open Settings'));

    expect(openSettings).toHaveBeenCalled();
  });
});
