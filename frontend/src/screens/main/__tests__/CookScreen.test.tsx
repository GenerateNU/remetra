import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { CookScreen } from '../CookScreen';
import { SAMPLE_RECIPE } from '../../../api/__fixtures__/dinner';
import { dinnerService } from '../../../api/dinner_service';
import { useDinnerStore } from '../../../store/dinnerStore';
import { toDayKey } from '../../../utils/dayKey';
import { logRecipeAsEaten } from '../../../utils/logRecipe';

const mockNavigate = jest.fn();
let mockParams: object | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));
jest.mock('../../../api/dinner_service', () => ({
  ...jest.requireActual('../../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));
jest.mock('../../../utils/logRecipe', () => ({ logRecipeAsEaten: jest.fn() }));
jest.mock('../../../components/LogDateTimePicker', () => ({ LogDateTimePicker: () => null }));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));

const mockGet = dinnerService.getTonightsDinner as jest.Mock;
const mockLog = logRecipeAsEaten as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { tonight: true };
  useDinnerStore.getState().clearDinner();
  mockGet.mockResolvedValue({ date: toDayKey(new Date()), recipe: SAMPLE_RECIPE, reason: null });
  mockLog.mockResolvedValue(undefined);
});

test('cooks tonight’s dinner with the swaps that are on', async () => {
  useDinnerStore.getState().setSwap('Garlic', true);
  render(<CookScreen />);

  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
  expect(screen.getByText('Swap: garlic-infused oil')).toBeTruthy();
});

test('I made it logs the dinner as eaten, with swaps applied, marks it made and goes to Today', async () => {
  useDinnerStore.getState().setSwap('Garlic', true);
  render(<CookScreen />);

  fireEvent.press(await screen.findByText('I made it'));
  fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('Tabs'));
  const [logged] = mockLog.mock.calls[0];
  expect(logged.title).toBe(SAMPLE_RECIPE.title);
  expect(logged.ingredients.map((i: { name: string }) => i.name)).toContain('Garlic-infused oil');
  expect(useDinnerStore.getState().day.madeAt).not.toBeNull();
});

test('a failed save stays on Cook and leaves the dinner unmade', async () => {
  mockLog.mockRejectedValue(new Error('offline'));
  render(<CookScreen />);

  fireEvent.press(await screen.findByText('I made it'));
  fireEvent.press(screen.getByText('Save'));

  expect(await screen.findByText('Failed to save. Please try again.')).toBeTruthy();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(useDinnerStore.getState().day.madeAt).toBeNull();
});

test('with nothing to cook it says so', () => {
  mockParams = undefined;
  render(<CookScreen />);

  expect(screen.getByText('Nothing to cook right now.')).toBeTruthy();
});
