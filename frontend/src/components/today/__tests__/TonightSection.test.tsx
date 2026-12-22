import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ApiError } from '../../../api/client';
import { SAMPLE_RECIPE } from '../../../api/__fixtures__/dinner';
import { dinnerService } from '../../../api/dinner_service';
import { useAiConsentStore } from '../../../store/aiConsentStore';
import { useDinnerStore } from '../../../store/dinnerStore';
import { toDayKey } from '../../../utils/dayKey';
import { TonightSection } from '../TonightSection';

const mockNavigate = jest.fn();
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../../../api/dinner_service', () => ({
  ...jest.requireActual('../../../api/dinner_service'),
  dinnerService: { getTonightsDinner: jest.fn() },
}));

const mockGet = dinnerService.getTonightsDinner as jest.Mock;
const today = toDayKey(new Date());

beforeEach(() => {
  jest.clearAllMocks();
  useDinnerStore.getState().clearDinner();
  mockGet.mockResolvedValue({ date: today, recipe: SAMPLE_RECIPE, reason: null });
});

test('shows the dinner card under Need an idea for tonight?', async () => {
  render(<TonightSection />);

  expect(screen.getByLabelText('Loading tonight’s dinner')).toBeTruthy();
  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
  expect(screen.getByText('Need an idea for tonight?')).toBeTruthy();
  expect(screen.getByText('35 min')).toBeTruthy();
  expect(screen.getByText('2 servings')).toBeTruthy();
  expect(screen.getByText(SAMPLE_RECIPE.ingredients.map((i) => i.name).join(', '))).toBeTruthy();
});

test('the card opens Meal details, Make this opens Cook, and Cookbook opens the Cookbook tab', async () => {
  render(<TonightSection />);

  fireEvent.press(await screen.findByLabelText(`Tonight’s dinner: ${SAMPLE_RECIPE.title}`));
  expect(mockNavigate).toHaveBeenLastCalledWith('TonightsDinner');

  fireEvent.press(screen.getByText('Make this'));
  expect(mockNavigate).toHaveBeenLastCalledWith('Cook', { tonight: true });

  fireEvent.press(screen.getByText('Cookbook'));
  expect(mockNavigate).toHaveBeenLastCalledWith('Cookbook');
});

test('Swap something opens the swap sheet, and its toggles switch swaps on and off', async () => {
  render(<TonightSection />);

  fireEvent.press(await screen.findByText('Swap something'));
  expect(screen.getByText('Common kitchen swaps. Use whichever suits you.')).toBeTruthy();

  const garlic = screen.getByLabelText('Garlic → Garlic-infused oil');
  expect(garlic.props.accessibilityState).toMatchObject({ checked: false });
  fireEvent.press(garlic);

  expect(useDinnerStore.getState().day.swapsOn).toEqual(['Garlic']);
  expect(screen.getByLabelText('Garlic → Garlic-infused oil').props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByText('Same flavor, cooked into the oil')).toBeTruthy();
});

test('Not tonight swaps the card for the message, and Show the ideas again brings it back', async () => {
  render(<TonightSection />);

  fireEvent.press(await screen.findByText('Not tonight'));

  expect(screen.getByText('No problem. Eat whatever you like and add it to tonight’s log.')).toBeTruthy();
  expect(screen.getByText('Tonight’s dinner')).toBeTruthy();
  expect(screen.queryByText('Make this')).toBeNull();

  fireEvent.press(screen.getByText('Show the ideas again'));
  expect(screen.getByText('Make this')).toBeTruthy();
});

test('once made, the dinner shows with the time and its swaps', async () => {
  render(<TonightSection />);
  await screen.findByText(SAMPLE_RECIPE.title);

  act(() => {
    useDinnerStore.getState().setSwap('Garlic', true);
    useDinnerStore.getState().markMade(new Date(2026, 11, 7, 19, 16));
  });

  expect(screen.getByText(/Made at 7:16\sPM, with one swap/)).toBeTruthy();
  expect(screen.queryByText('Make this')).toBeNull();
});

test('when no idea fits, it says so and links to the exclusions', async () => {
  mockGet.mockResolvedValue({ date: '2026-12-07', recipe: null, reason: 'excluded' });
  render(<TonightSection />);

  expect(await screen.findByText('No ideas fit today')).toBeTruthy();
  fireEvent.press(screen.getByText('Review what you’ve excluded'));

  expect(mockNavigate).toHaveBeenCalledWith('EditFoods', { kind: 'avoid' });
});

test('while the dinner is being written, it says so and Check again loads it', async () => {
  mockGet.mockResolvedValueOnce({ date: today, recipe: null, reason: 'not_ready' });
  render(<TonightSection />);

  expect(await screen.findByText('Tonight’s dinner is on its way')).toBeTruthy();
  expect(screen.queryByText('No ideas fit today')).toBeNull();
  fireEvent.press(screen.getByText('Check again'));

  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
});

test('without AI consent, it asks for it instead of waiting for a dinner', async () => {
  jest.useFakeTimers();
  useAiConsentStore.setState({ visible: false });
  mockGet.mockResolvedValue({ date: today, recipe: null, reason: 'no_ai_consent' });
  render(<TonightSection />);

  expect(await screen.findByText('Dinner ideas use AI')).toBeTruthy();
  expect(screen.queryByText('Tonight’s dinner is on its way')).toBeNull();
  fireEvent.press(screen.getByText('Turn on AI features'));
  expect(useAiConsentStore.getState().visible).toBe(true);

  act(() => jest.advanceTimersByTime(10 * 60 * 1000));
  expect(mockGet).toHaveBeenCalledTimes(1); // no rechecks while it waits on consent
  jest.useRealTimers();
});

test('a failed load says so, and Try again loads it', async () => {
  mockGet.mockRejectedValueOnce(new ApiError('Server is down'));
  render(<TonightSection />);

  expect(await screen.findByText('Server is down')).toBeTruthy();
  fireEvent.press(screen.getByText('Try again'));

  expect(await screen.findByText(SAMPLE_RECIPE.title)).toBeTruthy();
});
