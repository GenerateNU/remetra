import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LogHistoryScreen } from '../LogHistoryScreen';
import { foodLogService } from '../../../api/food_log_service';
import { symptomLogService } from '../../../api/symptom_log_service';
import { useBankStore } from '../../../store/bankStore';
import { useUIStore } from '../../../store/uiStore';

const mockGoBack = jest.fn();
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ goBack: mockGoBack, navigate: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../../../api/food_log_service', () => ({ foodLogService: { getMyFoodLogs: jest.fn() } }));
jest.mock('../../../api/symptom_log_service', () => ({ symptomLogService: { getMySymptomLogs: jest.fn() } }));

const getMyFoodLogs = foodLogService.getMyFoodLogs as jest.Mock;
const getMySymptomLogs = symptomLogService.getMySymptomLogs as jest.Mock;

// Today at 9 AM and yesterday at 12:30 PM, in local time
const now = new Date();
const todayAt9 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0);
const yesterdayLunch = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 30);

const foodLog = (id: string, foodId: string, at: Date) => ({
  id,
  food_id: foodId,
  quantity: '1 serving(s)',
  timestamp: at.toISOString(),
  notes: null,
  username: 'u',
  created_at: at.toISOString(),
});

beforeEach(() => {
  jest.clearAllMocks();
  useBankStore.setState({
    foods: [
      { id: 'oats', name: 'Overnight oats', ingredients: ['oats'] },
      { id: 'sandwich', name: 'Turkey sandwich', ingredients: ['turkey', 'bread'] },
    ],
    symptoms: [{ id: 'bloat', name: 'Bloating', location: 'Lower stomach', sensation: 'pressure' }],
  });
  getMyFoodLogs.mockResolvedValue([foodLog('f1', 'oats', todayAt9), foodLog('f2', 'sandwich', yesterdayLunch)]);
  getMySymptomLogs.mockResolvedValue([
    { id: 's1', symptom_id: 'bloat', intensity: 3, duration: null, timestamp: todayAt9.toISOString(), notes: null },
  ]);
});

test('lists meals and symptoms under their day, newest day first', async () => {
  render(<LogHistoryScreen />);

  expect(await screen.findByText('Today · 2 entries')).toBeTruthy();
  expect(screen.getByText('Yesterday · 1 entry')).toBeTruthy();
  expect(screen.getByText('Overnight oats')).toBeTruthy();
  expect(screen.getByText('Bloating')).toBeTruthy();
  expect(screen.getByText('Intensity 3')).toBeTruthy();
  expect(screen.getByText('Turkey sandwich')).toBeTruthy();
});

test('+ Add log on today opens the log sheet', async () => {
  render(<LogHistoryScreen />);
  fireEvent.press(await screen.findByLabelText('Add log'));

  expect(useUIStore.getState().showLogModal).toBe(true);
  expect(useUIStore.getState().initialLogType).toBe('select_type');
});

test('Back goes back to Today', async () => {
  render(<LogHistoryScreen />);
  fireEvent.press(await screen.findByLabelText('Back'));
  expect(mockGoBack).toHaveBeenCalled();
});

test('shows a note when nothing has been logged', async () => {
  getMyFoodLogs.mockResolvedValue([]);
  getMySymptomLogs.mockResolvedValue([]);
  render(<LogHistoryScreen />);

  expect(await screen.findByText(/Nothing logged yet/)).toBeTruthy();
  expect(screen.queryByLabelText('Add log')).toBeNull();
});

test('shows an error note if the logs fail to load', async () => {
  getMyFoodLogs.mockRejectedValue(new Error('offline'));
  render(<LogHistoryScreen />);

  expect(await screen.findByText(/Couldn't load your history/)).toBeTruthy();
});

test('reloads when a log is saved elsewhere in the app', async () => {
  render(<LogHistoryScreen />);
  await screen.findByText('Today · 2 entries');

  getMyFoodLogs.mockResolvedValue([foodLog('f1', 'oats', todayAt9)]);
  getMySymptomLogs.mockResolvedValue([]);
  await act(async () => useUIStore.getState().notifyLogCreated());

  expect(await screen.findByText('Today · 1 entry')).toBeTruthy();
  expect(screen.queryByText('Yesterday · 1 entry')).toBeNull();
});
