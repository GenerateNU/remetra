import { fireEvent, render, screen } from '@testing-library/react-native';
import { TonightsDinnerScreen } from '../TonightsDinnerScreen';
import { ApiError } from '../../../api/client';
import { SAMPLE_RECIPE } from '../../../api/__fixtures__/dinner';
import { dinnerService } from '../../../api/dinner_service';
import { useDinnerStore } from '../../../store/dinnerStore';
import { toDayKey } from '../../../utils/dayKey';

const mockNavigation = { canGoBack: jest.fn(), goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn() };

jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => mockNavigation }));
jest.mock('../../../api/dinner_service', () => ({
  ...jest.requireActual('../../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));

const mockGet = dinnerService.getTonightsDinner as jest.Mock;
const today = toDayKey(new Date());

beforeEach(() => {
  jest.clearAllMocks();
  useDinnerStore.getState().clearDinner();
  mockNavigation.canGoBack.mockReturnValue(true);
  mockGet.mockResolvedValue({ date: today, recipe: SAMPLE_RECIPE, reason: null });
});

test('shows the recipe in full: meta, plan note, ingredients with quantities and steps', async () => {
  render(<TonightsDinnerScreen />);

  expect(screen.getByLabelText('Loading tonight’s dinner')).toBeTruthy();
  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
  expect(screen.getByText('35 min')).toBeTruthy();
  expect(screen.getByText('2 servings')).toBeTruthy();
  expect(screen.getByText('Easy')).toBeTruthy();
  expect(screen.getByText(SAMPLE_RECIPE.fit_note!)).toBeTruthy();
  expect(screen.getByText('Salmon fillets')).toBeTruthy();
  expect(screen.getByText('1, zested and juiced')).toBeTruthy();
  for (const step of SAMPLE_RECIPE.steps) expect(screen.getByText(step)).toBeTruthy();
});

test('a swap switched on in the sheet shows under its ingredient', async () => {
  render(<TonightsDinnerScreen />);
  await screen.findByText(SAMPLE_RECIPE.title);
  expect(screen.queryByText('Swap: garlic-infused oil')).toBeNull();

  // Both the Ingredients action and the action bar open the sheet
  fireEvent.press(screen.getAllByText('Swap something')[0]);
  fireEvent.press(screen.getByLabelText('Garlic → Garlic-infused oil'));
  fireEvent.press(screen.getByText('Done'));

  expect(screen.getByText('Swap: garlic-infused oil')).toBeTruthy();
});

test('Make this opens Cook for tonight’s dinner', async () => {
  render(<TonightsDinnerScreen />);

  fireEvent.press(await screen.findByText('Make this'));

  expect(mockNavigation.navigate).toHaveBeenCalledWith('Cook', { tonight: true });
});

test('Back returns to Today, or opens the tabs straight after onboarding', async () => {
  render(<TonightsDinnerScreen />);
  fireEvent.press(await screen.findByLabelText('Back'));
  expect(mockNavigation.goBack).toHaveBeenCalled();

  mockNavigation.canGoBack.mockReturnValue(false);
  fireEvent.press(screen.getByLabelText('Back'));
  expect(mockNavigation.replace).toHaveBeenCalledWith('Tabs');
});

test('when no idea fits, it says so', async () => {
  mockGet.mockResolvedValue({ date: '2026-12-07', recipe: null, reason: 'excluded' });
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('No ideas fit today')).toBeTruthy();
  fireEvent.press(screen.getByText('Review what you’ve excluded'));
  expect(mockNavigation.navigate).toHaveBeenCalledWith('EditFoods', { kind: 'avoid' });
});

test('straight after onboarding the dinner may not be ready, and Check again loads it', async () => {
  mockGet.mockResolvedValueOnce({ date: today, recipe: null, reason: 'not_ready' });
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('Tonight’s dinner is on its way')).toBeTruthy();
  fireEvent.press(screen.getByText('Check again'));

  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
});

test('a failed load offers Retry, which loads the dinner', async () => {
  mockGet.mockRejectedValueOnce(new ApiError('Server is down'));
  render(<TonightsDinnerScreen />);

  expect(await screen.findByText('Server is down')).toBeTruthy();
  fireEvent.press(screen.getByText('Retry'));

  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
});
