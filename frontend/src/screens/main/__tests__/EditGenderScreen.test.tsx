import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EditGenderScreen, GENDER_OPTIONS } from '../EditGenderScreen';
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

const setSaved = (gender: string | null) =>
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, gender } });

describe('EditGenderScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    setSaved(null);
  });

  it('lists every option and preselects the saved one', () => {
    setSaved('Woman');
    render(<EditGenderScreen />);

    expect(screen.getAllByRole('radio')).toHaveLength(GENDER_OPTIONS.length);
    expect(screen.getByRole('radio', { name: 'Woman', selected: true })).toBeTruthy();
  });

  it('keeps a saved value outside the list as its own selected row', () => {
    setSaved('Agender');
    render(<EditGenderScreen />);

    expect(screen.getAllByRole('radio')).toHaveLength(GENDER_OPTIONS.length + 1);
    expect(screen.getByRole('radio', { name: 'Agender', selected: true })).toBeTruthy();
  });

  it('does not save until something is chosen', () => {
    render(<EditGenderScreen />);

    fireEvent.press(screen.getByText('Save'));

    expect(authService.updateProfile).not.toHaveBeenCalled();
  });

  it('saves the chosen option and goes back', async () => {
    const me = { username: 'u', gender: 'Non-binary' };
    (authService.updateProfile as jest.Mock).mockResolvedValue(me);
    render(<EditGenderScreen />);

    fireEvent.press(screen.getByRole('radio', { name: 'Non-binary' }));
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(mockGoBack).toHaveBeenCalled());
    expect(authService.updateProfile).toHaveBeenCalledWith({ gender: 'Non-binary' });
  });

  it('shows an alert and stays when saving fails', async () => {
    (authService.updateProfile as jest.Mock).mockRejectedValue(new Error('nope'));
    setSaved('Man');
    render(<EditGenderScreen />);

    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
