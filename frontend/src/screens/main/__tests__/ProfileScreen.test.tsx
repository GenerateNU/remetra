import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ProfileScreen } from '../ProfileScreen';
import { useAuthStore } from '../../../store/useAuthStore';
import { useAiConsentStore } from '../../../store/aiConsentStore';
import { authService } from '../../../api/auth_service';

const mockNavigate = jest.fn();
const mockLogout = jest.fn();

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('../../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignUp: jest.fn(),
  clerkSignOut: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ navigate: mockNavigate }),
  useTabBarClearance: () => 0,
}));
jest.mock('../../../api/ingredient_service', () => ({
  ingredientService: {
    getLabels: jest.fn().mockResolvedValue({ avoid: ['Shellfish', 'Pork'], suspect: ['Dairy'], safe: ['Eggs', 'Fish'] }),
  },
}));
jest.mock('../../../api/food_log_service', () => ({
  foodLogService: {
    getMyFoodLogs: jest.fn().mockResolvedValue([{ timestamp: new Date().toISOString() }]),
  },
}));
jest.mock('../../../api/symptom_log_service', () => ({
  symptomLogService: { getMySymptomLogs: jest.fn().mockResolvedValue([]) },
}));
jest.mock('../../../api/algorithm_service', () => ({
  algorithmService: { getAssociations: jest.fn().mockResolvedValue([{ key_metrics: { fishers_p_value: 0.01 } }]) },
}));

beforeEach(() => {
  jest.clearAllMocks();
  useAuthStore.setState({
    user: {
      id: null,
      email: 'a@b.c',
      name: 'Nicole',
      firstName: null,
      avatarUrl: null,
      disease: ['Celiac disease', 'IBS'],
      medication: ['Levothyroxine'],
      weight: 140,
      dob: '1994-03-21',
      gender: 'Female',
      createdAt: '2026-10-07T14:00:00',
      timezone: 'America/New_York',
      aiConsentAt: null,
    },
    refreshProfile: jest.fn().mockResolvedValue(undefined),
    logout: mockLogout,
  });
});

test('shows the planted date, stats and health profile from the user’s data', async () => {
  render(<ProfileScreen />);

  expect(screen.getByText('Planted Oct 7, the day you joined')).toBeTruthy();
  expect(screen.getByText('Celiac disease, IBS')).toBeTruthy();
  expect(await screen.findByText('Shellfish, Pork')).toBeTruthy();
  expect(screen.getByText('Dairy')).toBeTruthy();
  expect(screen.getByText('Eggs, Fish')).toBeTruthy();
  await waitFor(() => expect(screen.getByLabelText('1 days logged')).toBeTruthy());
  expect(screen.getByLabelText('1 insight bloomed')).toBeTruthy();
});

test('shows medications, weight, date of birth and gender', async () => {
  render(<ProfileScreen />);
  await screen.findByText('Shellfish, Pork');
  expect(screen.getByText('Levothyroxine')).toBeTruthy();
  expect(screen.getByText('140 lbs')).toBeTruthy();
  expect(screen.getByText('Mar 21, 1994')).toBeTruthy();
  expect(screen.getByText('Female')).toBeTruthy();
});

test('each food row opens its edit screen', async () => {
  render(<ProfileScreen />);
  await screen.findByText('Shellfish, Pork');
  fireEvent.press(screen.getByLabelText('Foods you avoid. Shellfish, Pork'));
  fireEvent.press(screen.getByLabelText('Foods you suspect. Dairy'));
  fireEvent.press(screen.getByLabelText('Foods you eat. Eggs, Fish'));
  expect(mockNavigate).toHaveBeenNthCalledWith(1, 'EditFoods', { kind: 'avoid' });
  expect(mockNavigate).toHaveBeenNthCalledWith(2, 'EditFoods', { kind: 'suspect' });
  expect(mockNavigate).toHaveBeenNthCalledWith(3, 'EditFoods', { kind: 'safe' });
});

test('never shows lab results', async () => {
  render(<ProfileScreen />);
  await screen.findByText('Shellfish, Pork');
  expect(screen.queryByText(/lab/i)).toBeNull();
});

test('the bell and the Notifications row open notification settings', async () => {
  render(<ProfileScreen />);
  fireEvent.press(screen.getByLabelText('Notifications'));
  fireEvent.press(screen.getByLabelText('Notifications. Check-ins and reminders'));
  expect(mockNavigate).toHaveBeenNthCalledWith(1, 'NotificationSettings');
  expect(mockNavigate).toHaveBeenNthCalledWith(2, 'NotificationSettings');
  await screen.findByText('Shellfish, Pork');
});

test('sign out asks first, and Cancel keeps you signed in', async () => {
  render(<ProfileScreen />);
  await screen.findByText('Shellfish, Pork');

  fireEvent.press(screen.getByText('Sign out'));
  expect(screen.getByText('Sign out?')).toBeTruthy();
  fireEvent.press(screen.getByText('Cancel'));
  expect(mockLogout).not.toHaveBeenCalled();

  fireEvent.press(screen.getAllByText('Sign out')[0]);
  const buttons = screen.getAllByLabelText('Sign out');
  fireEvent.press(buttons[buttons.length - 1]);
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

test('Timezone opens the timezone editor', async () => {
  render(<ProfileScreen />);

  fireEvent.press(await screen.findByText('Timezone'));

  expect(mockNavigate).toHaveBeenCalledWith('EditTimezone');
});

test('Date of birth and Gender open their editors', async () => {
  render(<ProfileScreen />);

  fireEvent.press(await screen.findByText('Date of birth'));
  fireEvent.press(screen.getByText('Gender'));

  expect(mockNavigate).toHaveBeenCalledWith('EditDob');
  expect(mockNavigate).toHaveBeenCalledWith('EditGender');
});

describe('AI features toggle', () => {
  const withdrawAiConsent = jest.spyOn(authService, 'withdrawAiConsent');

  beforeEach(() => {
    useAiConsentStore.setState({ visible: false, turnedOff: false });
  });

  test('is off until they agree, and turning it on shows what’s shared first', async () => {
    render(<ProfileScreen />);
    const toggle = await screen.findByRole('switch', { name: 'AI features' });

    expect(toggle.props.accessibilityState.checked).toBe(false);
    fireEvent.press(toggle);

    expect(useAiConsentStore.getState().visible).toBe(true);
  });

  test('turning it off asks first, and Keep leaves it on', async () => {
    useAuthStore.setState((s) => ({ user: { ...s.user, aiConsentAt: '2026-12-20T10:00:00Z' } }));
    render(<ProfileScreen />);
    const toggle = await screen.findByRole('switch', { name: 'AI features' });
    expect(toggle.props.accessibilityState.checked).toBe(true);

    fireEvent.press(toggle);
    expect(screen.getByText('Turn off AI features?')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Keep AI features on'));

    expect(withdrawAiConsent).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user.aiConsentAt).toBe('2026-12-20T10:00:00Z');
  });

  test('Turn off withdraws consent and stops the launch prompt', async () => {
    useAuthStore.setState((s) => ({ user: { ...s.user, aiConsentAt: '2026-12-20T10:00:00Z' } }));
    withdrawAiConsent.mockResolvedValue({
      username: 'Nicole',
      email: 'a@b.c',
      disease: ['Celiac disease', 'IBS'],
      ai_consent_at: null,
      created_at: '2026-10-07T14:00:00',
    });
    render(<ProfileScreen />);

    fireEvent.press(await screen.findByRole('switch', { name: 'AI features' }));
    fireEvent.press(screen.getByLabelText('Turn off'));

    await waitFor(() => expect(useAuthStore.getState().user.aiConsentAt).toBeNull());
    expect(useAiConsentStore.getState().turnedOff).toBe(true);
  });

  test('a failed turn-off says so and keeps it on', async () => {
    useAuthStore.setState((s) => ({ user: { ...s.user, aiConsentAt: '2026-12-20T10:00:00Z' } }));
    withdrawAiConsent.mockRejectedValue(new Error('offline'));
    render(<ProfileScreen />);

    fireEvent.press(await screen.findByRole('switch', { name: 'AI features' }));
    fireEvent.press(screen.getByLabelText('Turn off'));

    expect(await screen.findByText(/Couldn’t save your choice/)).toBeTruthy();
    expect(useAuthStore.getState().user.aiConsentAt).toBe('2026-12-20T10:00:00Z');
    expect(useAiConsentStore.getState().turnedOff).toBe(false);
  });
});
