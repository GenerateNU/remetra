import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NotificationSettingsScreen, formatReminderTime } from '../NotificationSettingsScreen';
import { DEFAULT_NOTIFICATION_PREFS, useNotificationPrefsStore } from '../../../store/notificationPrefsStore';
import { askForNotificationPermission, getNotificationPermission } from '../../../notifications/notificationSetup';

const mockGoBack = jest.fn();

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ goBack: mockGoBack }) }));
jest.mock('../../../notifications/notificationSetup', () => ({
  getNotificationPermission: jest.fn(),
  askForNotificationPermission: jest.fn(),
}));

const getPermission = getNotificationPermission as jest.Mock;
const askPermission = askForNotificationPermission as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  useNotificationPrefsStore.setState(DEFAULT_NOTIFICATION_PREFS);
  getPermission.mockResolvedValue('granted');
  askPermission.mockResolvedValue('granted');
});

// Renders, then lets the permission check finish
async function renderScreen() {
  render(<NotificationSettingsScreen />);
  await act(async () => {});
}

const checked = (label: string) => screen.getByRole('switch', { name: label }).props.accessibilityState.checked;

test('starts with the design’s defaults', async () => {
  await renderScreen();
  expect(checked('Quick check-ins')).toBe(true);
  expect(checked('Evening log reminder')).toBe(true);
  expect(checked('Weekly update')).toBe(true);
  expect(checked('Messages from Remetra')).toBe(false);
  expect(screen.getByText('Evening reminder at 8:00 PM')).toBeTruthy();
});

test('toggling saves the preference', async () => {
  await renderScreen();
  fireEvent.press(screen.getByRole('switch', { name: 'Messages from Remetra' }));
  expect(useNotificationPrefsStore.getState().enabled.messages).toBe(true);
  expect(checked('Messages from Remetra')).toBe(true);
});

test('the reminder time hides when the evening reminder is off', async () => {
  await renderScreen();
  fireEvent.press(screen.getByRole('switch', { name: 'Evening log reminder' }));
  expect(screen.queryByText(/Evening reminder at/)).toBeNull();
});

test('back returns to Profile', async () => {
  await renderScreen();
  fireEvent.press(screen.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalled();
});

test('reminder times read like a clock', () => {
  expect(formatReminderTime(20, 0)).toBe('8:00 PM');
  expect(formatReminderTime(7, 5)).toBe('7:05 AM');
});

test('no notice when notifications are allowed', async () => {
  await renderScreen();
  expect(screen.queryByText(/Notifications are/)).toBeNull();
  expect(screen.queryByLabelText('Turn on notifications')).toBeNull();
});

test('turning a reminder on asks for permission if never asked', async () => {
  getPermission.mockResolvedValue('undetermined');
  useNotificationPrefsStore.setState({ enabled: { ...DEFAULT_NOTIFICATION_PREFS.enabled, eveningLog: false } });
  await renderScreen();
  expect(screen.getByText('Notifications aren’t on yet')).toBeTruthy();

  fireEvent.press(screen.getByRole('switch', { name: 'Weekly update' })); // turning off doesn't ask
  expect(askPermission).not.toHaveBeenCalled();

  await act(async () => fireEvent.press(screen.getByRole('switch', { name: 'Evening log reminder' })));
  expect(askPermission).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Notifications aren’t on yet')).toBeNull();
});
