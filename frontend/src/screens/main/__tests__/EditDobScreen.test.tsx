import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EditDobScreen, parseDob, toIsoDate } from '../EditDobScreen';
import { authService } from '../../../api/auth_service';
import { useAuthStore } from '../../../store/useAuthStore';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
}));
jest.mock('../../../api/auth_service', () => ({
  authService: { updateProfile: jest.fn() },
}));
// The store imports the Clerk session module, whose real client keeps jest alive after the run.
jest.mock('../../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignOut: jest.fn(),
}));

// A plain stand-in for the native picker: exposes `value` and lets a test call `onChange`
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

const setSaved = (dob: string | null) => useAuthStore.setState({ user: { ...useAuthStore.getState().user, dob } });

const pick = (date: Date) =>
  fireEvent(screen.getByTestId('dob-picker'), 'onChange', { type: 'set', nativeEvent: {} }, date);

describe('parseDob / toIsoDate', () => {
  it('round-trips a date without shifting the day', () => {
    expect(toIsoDate(parseDob('1994-03-21')!)).toBe('1994-03-21');
  });

  it('returns null for missing or malformed dates', () => {
    expect(parseDob(null)).toBeNull();
    expect(parseDob('not-a-date')).toBeNull();
  });
});

describe('EditDobScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    setSaved(null);
  });

  it('starts on the saved date', () => {
    setSaved('1994-03-21');
    render(<EditDobScreen />);

    expect(toIsoDate(screen.getByTestId('dob-picker').props.value)).toBe('1994-03-21');
  });

  it('saves the picked date as YYYY-MM-DD and goes back', async () => {
    const me = { username: 'u', dob: '1990-07-04' };
    (authService.updateProfile as jest.Mock).mockResolvedValue(me);
    const setUserFromMe = jest.spyOn(useAuthStore.getState(), 'setUserFromMe');
    render(<EditDobScreen />);

    pick(new Date(1990, 6, 4));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(authService.updateProfile).toHaveBeenCalledWith({ dob: '1990-07-04' });
    expect(setUserFromMe).toHaveBeenCalledWith(me);
  });

  it('shows an alert and stays when saving fails', async () => {
    (authService.updateProfile as jest.Mock).mockRejectedValue(new Error('nope'));
    render(<EditDobScreen />);

    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
