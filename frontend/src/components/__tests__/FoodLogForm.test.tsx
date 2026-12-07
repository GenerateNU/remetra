import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FoodLogForm } from '../FoodLogForm';
import { useBankStore } from '../../store/bankStore';
import { foodLogService } from '../../api/food_log_service';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../LogDateTimePicker', () => ({ LogDateTimePicker: () => null }));
// expo-audio has no native module under jest, so the voice sheet is a stand-in that "hears" steak frites
jest.mock('../voice/VoiceLogSheet', () => {
  const { Pressable, Text } = require('react-native');
  return {
    VoiceLogSheet: ({ onParsed }: { onParsed: (meal: { name: string; ingredients: string[] }) => void }) => (
      <Pressable onPress={() => onParsed({ name: 'Steak Frites', ingredients: ['beef', 'potato'] })}>
        <Text>finish voice</Text>
      </Pressable>
    ),
  };
});
jest.mock('../../api/food_log_service', () => ({ foodLogService: { createFoodLog: jest.fn() } }));

const oats = { id: 'oats', name: 'Overnight oats', ingredients: ['oats', 'milk'] };

beforeEach(() => useBankStore.setState({ foods: [oats], scannedFood: null }));

const noop = () => {};

test('starts on the search list by default', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} />);
  expect(screen.getByPlaceholderText('Search foods or dishes')).toBeTruthy();
});

test('starts with a saved food selected, ready to log', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} initialFood={oats} />);

  expect(screen.queryByPlaceholderText('Search foods or dishes')).toBeNull();
  expect(screen.getByText('Overnight oats')).toBeTruthy();
  expect(screen.getByText('oats, milk')).toBeTruthy();
  expect(screen.getByText('Servings')).toBeTruthy();
});

test('hands back the created log id, so the log can be undone', async () => {
  (foodLogService.createFoodLog as jest.Mock).mockResolvedValueOnce({ id: 'fl9' });
  const onSubmit = jest.fn();
  render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} initialFood={oats} />);

  const submit = screen.getAllByText('Log Food').slice(-1)[0]; // the button, which comes last
  fireEvent.press(submit);

  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ foodId: 'oats', logId: 'fl9' })));
});


test('a voice result opens the new-meal form prefilled, with ingredients still editable', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} />);

  fireEvent.press(screen.getByLabelText('Say it'));
  fireEvent.press(screen.getByText('finish voice'));

  expect(screen.queryByText('finish voice')).toBeNull();
  expect(screen.getByDisplayValue('Steak Frites')).toBeTruthy();
  expect(screen.getByText('beef')).toBeTruthy();
  expect(screen.getByText('potato')).toBeTruthy();
  expect(screen.getByPlaceholderText('Add Ingredients...')).toBeTruthy();
});
