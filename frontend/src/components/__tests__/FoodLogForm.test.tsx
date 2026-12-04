import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FoodLogForm } from '../FoodLogForm';
import { useBankStore } from '../../store/bankStore';
import { foodLogService } from '../../api/food_log_service';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../LogDateTimePicker', () => ({ LogDateTimePicker: () => null }));
jest.mock('../../api/food_log_service', () => ({ foodLogService: { createFoodLog: jest.fn() } }));

const oats = { id: 'oats', name: 'Overnight oats', ingredients: ['oats', 'milk'] };

beforeEach(() => useBankStore.setState({ foods: [oats], scannedFood: null }));

const noop = () => {};

test('starts on the search list by default', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} />);
  expect(screen.getByPlaceholderText('Search foods...')).toBeTruthy();
});

test('starts with a saved food selected, ready to log', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} initialFood={oats} />);

  expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
  expect(screen.getByText('Overnight oats')).toBeTruthy();
  expect(screen.getByText('oats, milk')).toBeTruthy();
  expect(screen.getByText('Servings')).toBeTruthy();
});

test('hands back the created log id, so the log can be undone', async () => {
  (foodLogService.createFoodLog as jest.Mock).mockResolvedValueOnce({ id: 'fl9' });
  const onSubmit = jest.fn();
  render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} initialFood={oats} />);

  const [, submit] = screen.getAllByText('Log Food'); // the heading, then the button
  fireEvent.press(submit);

  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ foodId: 'oats', logId: 'fl9' })));
});

test('Add extras asks what was added, in Notes', () => {
  jest.useFakeTimers();
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} initialFood={oats} focusNotes />);

  expect(screen.getByPlaceholderText('What did you add? e.g. extra hot sauce')).toBeTruthy();
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});
