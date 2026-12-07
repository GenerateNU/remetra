import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { EditFoodsScreen, FoodListKind } from '../EditFoodsScreen';
import { ingredientService } from '../../../api/ingredient_service';
import { useAuthStore } from '../../../store/useAuthStore';

const mockGoBack = jest.fn();
let mockKind: FoodListKind = 'suspect';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: { kind: mockKind } }) }));
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../navigation/hooks', () => ({ useAppNavigation: () => ({ goBack: mockGoBack }) }));
jest.mock('../../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../../../api/ingredient_service', () => ({
  ingredientService: { getLabels: jest.fn(), replaceLabels: jest.fn() },
}));

const getLabels = ingredientService.getLabels as jest.Mock;
const replaceLabels = ingredientService.replaceLabels as jest.Mock;
const saved = { avoid: ['Shellfish'], suspect: ['Dairy'], safe: ['Eggs', 'Fish'] };

beforeEach(() => {
  jest.clearAllMocks();
  mockKind = 'suspect';
  getLabels.mockResolvedValue(saved);
  replaceLabels.mockResolvedValue(undefined);
  useAuthStore.setState((state) => ({ user: { ...state.user, disease: [] } }));
});

test('starts with the saved groups selected', async () => {
  render(<EditFoodsScreen />);
  expect(await screen.findByText('Foods you suspect')).toBeTruthy();
  await screen.findByText('Save');
  expect(screen.getByRole('button', { name: 'Dairy' }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('button', { name: 'Coffee' }).props.accessibilityState.selected).toBe(false);
});

test('saving sends the edited list and keeps the other two as they were', async () => {
  render(<EditFoodsScreen />);
  fireEvent.press(await screen.findByRole('button', { name: 'Coffee' }));
  fireEvent.press(screen.getByRole('button', { name: 'Dairy' }));
  fireEvent.press(screen.getByText('Save'));

  await waitFor(() =>
    expect(replaceLabels).toHaveBeenCalledWith({ avoid: ['Shellfish'], suspect: ['Coffee'], safe: ['Eggs', 'Fish'] })
  );
  expect(mockGoBack).toHaveBeenCalled();
});

test('a failed save shows an error and stays on the screen', async () => {
  replaceLabels.mockRejectedValueOnce(new Error('down'));
  render(<EditFoodsScreen />);
  fireEvent.press(await screen.findByText('Save'));

  expect(await screen.findByText('Couldn’t save your changes. Please try again.')).toBeTruthy();
  expect(mockGoBack).not.toHaveBeenCalled();
});

test('if loading fails, it says so and offers no Save', async () => {
  getLabels.mockRejectedValueOnce(new Error('down'));
  render(<EditFoodsScreen />);
  expect(await screen.findByText('Couldn’t load your foods. Go back and try again.')).toBeTruthy();
  expect(screen.queryByText('Save')).toBeNull();
});

test('with celiac disease, gluten stays avoided', async () => {
  mockKind = 'avoid';
  useAuthStore.setState((state) => ({ user: { ...state.user, disease: ['Celiac disease'] } }));
  render(<EditFoodsScreen />);

  expect(await screen.findByText('Gluten stays off your plan because you have celiac disease.')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Gluten' }));
  expect(screen.getByRole('button', { name: 'Gluten' }).props.accessibilityState.selected).toBe(true);

  fireEvent.press(screen.getByText('Save'));
  await waitFor(() =>
    expect(replaceLabels).toHaveBeenCalledWith(expect.objectContaining({ avoid: ['Shellfish', 'Gluten'] }))
  );
});

test('a saved group that isn’t a usual chip still shows, so saving keeps it', async () => {
  mockKind = 'safe';
  getLabels.mockResolvedValue({ ...saved, safe: ['Eggs', 'Citrus'] });
  render(<EditFoodsScreen />);
  expect((await screen.findByRole('button', { name: 'Citrus' })).props.accessibilityState.selected).toBe(true);
});
