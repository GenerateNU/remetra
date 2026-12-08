import { fireEvent, render, screen } from '@testing-library/react-native';
import { NotificationSettingsScreen, formatReminderTime } from '../NotificationSettingsScreen';
import { DEFAULT_NOTIFICATION_PREFS, useNotificationPrefsStore } from '../../../store/notificationPrefsStore';

const mockGoBack = jest.fn();

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ goBack: mockGoBack }) }));

beforeEach(() => {
  jest.clearAllMocks();
  useNotificationPrefsStore.setState(DEFAULT_NOTIFICATION_PREFS);
});

const checked = (label: string) => screen.getByRole('switch', { name: label }).props.accessibilityState.checked;

test('starts with the design’s defaults', () => {
  render(<NotificationSettingsScreen />);
  expect(checked('Quick check-ins')).toBe(true);
  expect(checked('Evening log reminder')).toBe(true);
  expect(checked('Weekly update')).toBe(true);
  expect(checked('Messages from Remetra')).toBe(false);
  expect(screen.getByText('Evening reminder at 8:00 PM')).toBeTruthy();
});

test('toggling saves the preference', () => {
  render(<NotificationSettingsScreen />);
  fireEvent.press(screen.getByRole('switch', { name: 'Messages from Remetra' }));
  expect(useNotificationPrefsStore.getState().enabled.messages).toBe(true);
  expect(checked('Messages from Remetra')).toBe(true);
});

test('the reminder time hides when the evening reminder is off', () => {
  render(<NotificationSettingsScreen />);
  fireEvent.press(screen.getByRole('switch', { name: 'Evening log reminder' }));
  expect(screen.queryByText(/Evening reminder at/)).toBeNull();
});

test('back returns to Profile', () => {
  render(<NotificationSettingsScreen />);
  fireEvent.press(screen.getByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalled();
});

test('reminder times read like a clock', () => {
  expect(formatReminderTime(20, 0)).toBe('8:00 PM');
  expect(formatReminderTime(7, 5)).toBe('7:05 AM');
});
