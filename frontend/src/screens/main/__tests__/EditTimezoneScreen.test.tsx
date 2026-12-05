import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EditTimezoneScreen } from '../EditTimezoneScreen';
import { authService } from '../../../api/auth_service';
import { useAuthStore } from '../../../store/useAuthStore';
import { deviceTimeZone, TIMEZONE_CHOICES } from '../../../utils/timezone';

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
  clerkSignUp: jest.fn(),
  clerkSignOut: jest.fn(),
}));
jest.mock('../../../utils/timezone', () => ({
  ...jest.requireActual('../../../utils/timezone'),
  deviceTimeZone: jest.fn(),
}));

const setSaved = (timezone: string | null) =>
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, timezone } });

describe('EditTimezoneScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (deviceTimeZone as jest.Mock).mockReturnValue('America/Chicago');
    setSaved(null);
  });

  it('lists every offset and preselects the saved one', () => {
    setSaved('America/Chicago');
    render(<EditTimezoneScreen />);

    expect(screen.getAllByRole('radio')).toHaveLength(TIMEZONE_CHOICES.length);
    expect(screen.queryByText(/This device/)).toBeNull();
    expect(screen.getByRole('radio', { name: /^Central \(Chicago\)/, selected: true })).toBeTruthy();
  });

  it("shows this device's zone when it is not in the list", () => {
    (deviceTimeZone as jest.Mock).mockReturnValue('Europe/Berlin');
    render(<EditTimezoneScreen />);

    expect(
      screen.getByRole('radio', { name: 'This device: Europe/Berlin', selected: true })
    ).toBeTruthy();
  });

  it('shows a saved zone outside the list as its own selected row', () => {
    setSaved('Europe/Madrid');
    render(<EditTimezoneScreen />);

    expect(screen.getByRole('radio', { name: 'Europe/Madrid', selected: true })).toBeTruthy();
  });

  it('offers the device zone alongside a saved zone from the list', () => {
    setSaved('America/New_York');
    (deviceTimeZone as jest.Mock).mockReturnValue('Europe/Berlin');
    render(<EditTimezoneScreen />);

    expect(
      screen.getByRole('radio', { name: 'This device: Europe/Berlin', selected: false })
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Eastern \(New York\)/, selected: true })).toBeTruthy();
  });

  it('shows a saved zone outside the list and the device zone together, saved first', () => {
    setSaved('Europe/Madrid');
    (deviceTimeZone as jest.Mock).mockReturnValue('Europe/Berlin');
    render(<EditTimezoneScreen />);

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(TIMEZONE_CHOICES.length + 2);
    expect(screen.getByRole('radio', { name: 'Europe/Madrid', selected: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'This device: Europe/Berlin' })).toBeTruthy();
  });

  it('shows the UTC offset under each label', () => {
    render(<EditTimezoneScreen />);

    expect(screen.getByText('UTC-05:00')).toBeTruthy();
    expect(screen.getByText('Eastern (New York)')).toBeTruthy();
  });

  it('saves the chosen zone and goes back', async () => {
    const me = { email: 'a@b.c', username: 'a', timezone: 'America/Los_Angeles' };
    (authService.updateProfile as jest.Mock).mockResolvedValue(me);
    const setUserFromMe = jest.fn();
    useAuthStore.setState({ setUserFromMe });
    render(<EditTimezoneScreen />);

    fireEvent.press(screen.getByRole('radio', { name: /^Pacific \(Los Angeles\)/ }));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(authService.updateProfile).toHaveBeenCalledWith({ timezone: 'America/Los_Angeles' });
    expect(setUserFromMe).toHaveBeenCalledWith(me);
  });

  it('alerts when saving fails', async () => {
    (authService.updateProfile as jest.Mock).mockRejectedValue(new Error('boom'));
    render(<EditTimezoneScreen />);

    fireEvent.press(screen.getByRole('radio', { name: /^Pacific \(Los Angeles\)/ }));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Error', expect.any(String)));
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
