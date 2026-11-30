import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { TonightsDinnerScreen } from '../TonightsDinnerScreen';
import { ApiError } from '../../../api/client';
import { dinnerService, SAMPLE_DINNER } from '../../../api/dinner_service';
import { useBankStore } from '../../../store/bankStore';

const mockNavigation = { canGoBack: jest.fn(), goBack: jest.fn(), replace: jest.fn() };

jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => mockNavigation,
}));
jest.mock('../../../api/dinner_service', () => ({
  ...jest.requireActual('../../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories can't use imports
  require('react-native-safe-area-context/jest/mock').default
);
jest.mock('../../../auth/clerkSession', () => ({
  clerkSignIn: jest.fn(),
  clerkSignUp: jest.fn(),
  clerkSignOut: jest.fn(),
}));

const mockGetDinner = dinnerService.getTonightsDinner as jest.Mock;
const ingredientLine = SAMPLE_DINNER.ingredients.map((i) => i.name).join(', ');

beforeEach(() => {
  jest.clearAllMocks();
  mockNavigation.canGoBack.mockReturnValue(true);
  mockGetDinner.mockResolvedValue(SAMPLE_DINNER);
  useBankStore.setState({ scannedFood: null });
});

test('shows a spinner, then tonight’s recipe and its ingredients', async () => {
  render(<TonightsDinnerScreen />);

  expect(screen.getByLabelText('Loading tonight’s dinner')).toBeTruthy();
  expect(await screen.findByText(SAMPLE_DINNER.recipe.title)).toBeTruthy();
  expect(screen.getByText(ingredientLine)).toBeTruthy();
});

test('Make this opens the recipe', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  render(<TonightsDinnerScreen />);

  fireEvent.press(await screen.findByText('Make this'));

  expect(openURL).toHaveBeenCalledWith(SAMPLE_DINNER.recipe.source_url);
});

test('Log what I ate pre-fills the food log with the dinner and goes back', async () => {
  render(<TonightsDinnerScreen />);

  fireEvent.press(await screen.findByText('Log what I ate'));

  expect(useBankStore.getState().scannedFood).toEqual({
    name: SAMPLE_DINNER.recipe.title,
    ingredients: SAMPLE_DINNER.ingredients.map((i) => i.name),
  });
  expect(mockNavigation.goBack).toHaveBeenCalled();
});

test('Not tonight and Back return to where the user came from', async () => {
  render(<TonightsDinnerScreen />);

  fireEvent.press(await screen.findByText('Not tonight'));
  fireEvent.press(screen.getByLabelText('Back'));

  expect(mockNavigation.goBack).toHaveBeenCalledTimes(2);
  expect(mockNavigation.replace).not.toHaveBeenCalled();
});

test('coming straight from onboarding, leaving opens the main tabs', async () => {
  mockNavigation.canGoBack.mockReturnValue(false);
  render(<TonightsDinnerScreen />);

  fireEvent.press(await screen.findByText('Log what I ate'));

  expect(mockNavigation.replace).toHaveBeenCalledWith('Tabs');
  expect(mockNavigation.goBack).not.toHaveBeenCalled();
});

test('shows the no-dinner state, and Check again loads it once it exists', async () => {
  mockGetDinner.mockResolvedValueOnce(null);
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('No dinner yet')).toBeTruthy();
  expect(screen.queryByText('Make this')).toBeNull();

  fireEvent.press(screen.getByText('Check again'));

  expect(await screen.findByText(SAMPLE_DINNER.recipe.title)).toBeTruthy();
});

test('shows the backend error with Try again, and Try again recovers', async () => {
  mockGetDinner.mockRejectedValueOnce(new ApiError('Failed to load tonight’s dinner'));
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('Failed to load tonight’s dinner')).toBeTruthy();

  fireEvent.press(screen.getByText('Try again'));

  expect(await screen.findByText(SAMPLE_DINNER.recipe.title)).toBeTruthy();
  expect(screen.queryByText('Try again')).toBeNull();
});

test('falls back to a generic message for unexpected errors', async () => {
  mockGetDinner.mockRejectedValueOnce(new Error('boom'));
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('Could not load tonight’s dinner. Please try again.')).toBeTruthy();
});
