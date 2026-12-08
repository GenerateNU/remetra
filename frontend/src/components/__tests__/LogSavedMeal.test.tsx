import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LogSavedMeal, servingsError } from '../LogSavedMeal';
import { useBankStore } from '../../store/bankStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useUIStore } from '../../store/uiStore';
import { foodLogService } from '../../api/food_log_service';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../LogTimeRow', () => ({ TimeRow: () => null }));
// expo-audio has no native module under jest, so the voice sheet is a stand-in that "hears" honey and milk
jest.mock('../voice/VoiceLogSheet', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    VoiceLogSheet: ({
      visible,
      onParsed,
      onDismissed,
    }: {
      visible: boolean;
      onParsed: (meal: { name: string; ingredients: string[] }) => void;
      onDismissed: () => void;
    }) => (
      <View>
        <Text>{visible ? 'voice sheet open' : 'voice sheet closing'}</Text>
        <Pressable onPress={() => onParsed({ name: 'Oats', ingredients: ['honey', 'Milk'] })}>
          <Text>finish voice</Text>
        </Pressable>
        <Pressable onPress={onDismissed}>
          <Text>sheet gone</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock('../../api/food_log_service', () => ({ foodLogService: { createFoodLog: jest.fn() } }));

const createFoodLog = foodLogService.createFoodLog as jest.Mock;
const oats = { id: 'oats', name: 'Overnight oats', ingredients: ['oats', 'milk'] };
const at = new Date('2026-12-06T08:00:00Z');

beforeEach(() => {
  jest.clearAllMocks();
  useBankStore.setState({ foods: [oats], scannedFood: null, addFood: jest.fn(async () => 'oats-honey') });
  useAuthStore.setState({ user: { ...useAuthStore.getState().user, name: 'nicole' } });
  createFoodLog.mockResolvedValue({ id: 'fl1' });
});

function renderSheet(props: Partial<React.ComponentProps<typeof LogSavedMeal>> = {}) {
  const handlers = { onScan: jest.fn(), onClose: jest.fn(), onLogged: jest.fn() };
  render(<LogSavedMeal food={oats} initialTimestamp={at} {...handlers} {...props} />);
  return handlers;
}

describe('servingsError', () => {
  test.each(['1', '2', ' 3 ', '10'])('accepts %p', (value) => {
    expect(servingsError(value)).toBeNull();
  });

  test.each(['1.5', 'two', '1 cup', '-1', '0', '1e2'])('flags %p', (value) => {
    expect(servingsError(value)).toBe('Servings must be a whole number, like 1 or 2.');
  });

  test('asks for a value when empty', () => {
    expect(servingsError('  ')).toBe('Enter how many servings you had.');
  });
});

test('logs the servings and notes typed in', async () => {
  const { onLogged } = renderSheet();

  fireEvent.changeText(screen.getByLabelText('Servings'), '2');
  fireEvent.changeText(screen.getByLabelText('Notes'), '  ate it late  ');
  fireEvent.press(screen.getByText('Log it'));

  await waitFor(() => expect(onLogged).toHaveBeenCalled());
  expect(createFoodLog).toHaveBeenCalledWith({
    food_id: 'oats',
    quantity: '2 serving(s)',
    timestamp: at.toISOString(),
    notes: 'ate it late',
    username: 'nicole',
  });
  expect(onLogged).toHaveBeenCalledWith({
    type: 'food',
    foodId: 'oats',
    name: 'Overnight oats',
    ingredients: ['oats', 'milk'],
    servings: 2,
    timestamp: at,
    logId: 'fl1',
  });
});

test('leaves notes out when blank, and defaults to one serving', async () => {
  const versionBefore = useUIStore.getState().logVersion;
  const { onLogged } = renderSheet();

  fireEvent.press(screen.getByText('Log it'));

  await waitFor(() => expect(onLogged).toHaveBeenCalled());
  expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ quantity: '1 serving(s)', notes: undefined }));
  expect(useUIStore.getState().logVersion).toBe(versionBefore + 1);
});

test('flags servings that are not a whole number and will not log them', () => {
  renderSheet();

  fireEvent.changeText(screen.getByLabelText('Servings'), '1.5');

  expect(screen.getByText('Servings must be a whole number, like 1 or 2.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log it' }).props.accessibilityState).toEqual({ disabled: true });
  fireEvent.press(screen.getByText('Log it'));
  expect(createFoodLog).not.toHaveBeenCalled();

  fireEvent.changeText(screen.getByLabelText('Servings'), '2');
  expect(screen.queryByText('Servings must be a whole number, like 1 or 2.')).toBeNull();
});

test('a failed log says so and stays open', async () => {
  createFoodLog.mockRejectedValueOnce(new Error('network down'));
  const { onLogged } = renderSheet();

  fireEvent.press(screen.getByText('Log it'));

  expect(await screen.findByText("Couldn't log this. Try again.")).toBeTruthy();
  expect(onLogged).not.toHaveBeenCalled();
});

test('Scan hands over everything typed so far', () => {
  const { onScan } = renderSheet();

  fireEvent.changeText(screen.getByLabelText('Servings'), '3');
  fireEvent.changeText(screen.getByLabelText('Notes'), 'with berries');
  fireEvent.press(screen.getByLabelText('Scan'));

  expect(onScan).toHaveBeenCalledWith(expect.objectContaining({ servings: '3', notes: 'with berries', ingredients: ['oats', 'milk'] }));
});

test('reopening from a scan keeps the servings and notes', () => {
  renderSheet({
    initialDraft: { ingredients: ['oats', 'milk'], customExtras: [], selectedExtras: [], timestamp: at, servings: '3', notes: 'with berries' },
  });

  expect(screen.getByLabelText('Servings').props.value).toBe('3');
  expect(screen.getByLabelText('Notes').props.value).toBe('with berries');
});

test('Say it adds what was said as picked extras, skipping what is already in the meal', () => {
  renderSheet();

  fireEvent.press(screen.getByLabelText('Say it'));
  fireEvent.press(screen.getByText('finish voice'));

  expect(screen.getByRole('checkbox', { name: 'honey' }).props.accessibilityState).toEqual({ checked: true });
  expect(screen.queryByRole('checkbox', { name: 'Milk' })).toBeNull();
});

// #220/#228: pulling a Modal out while iOS is still showing it can freeze the app,
// so the voice sheet slides closed first and is only removed once it's gone
test('the voice sheet closes before it is removed', () => {
  renderSheet();

  fireEvent.press(screen.getByLabelText('Say it'));
  expect(screen.getByText('voice sheet open')).toBeTruthy();

  fireEvent.press(screen.getByText('finish voice'));
  expect(screen.getByText('voice sheet closing')).toBeTruthy();

  fireEvent.press(screen.getByText('sheet gone'));
  expect(screen.queryByText('voice sheet closing')).toBeNull();

  fireEvent.press(screen.getByLabelText('Say it'));
  expect(screen.getByText('voice sheet open')).toBeTruthy();
});

describe('name', () => {
  test('starts as the saved meal name, with no + or - added for changed ingredients', () => {
    renderSheet();

    fireEvent.press(screen.getByLabelText('Remove milk'));

    expect(screen.getByLabelText('Name').props.value).toBe('Overnight oats');
  });

  test('changed ingredients under the saved name are flagged until renamed, then saved as a new meal', async () => {
    const { onLogged } = renderSheet();

    fireEvent.press(screen.getByLabelText('Remove milk'));
    expect(screen.getByText('You already have a meal called “Overnight oats”. Give this version its own name.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log it' }).props.accessibilityState).toEqual({ disabled: true });

    fireEvent.changeText(screen.getByLabelText('Name'), 'Dairy free oats');
    expect(screen.queryByText(/Give this version its own name/)).toBeNull();
    fireEvent.press(screen.getByText('Log it'));

    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(useBankStore.getState().addFood).toHaveBeenCalledWith('Dairy free oats', ['oats']);
    expect(onLogged).toHaveBeenCalledWith(expect.objectContaining({ foodId: 'oats-honey', name: 'Dairy free oats', ingredients: ['oats'] }));
  });

  test('renaming without changing ingredients saves it as a new meal', async () => {
    const { onLogged } = renderSheet();

    fireEvent.changeText(screen.getByLabelText('Name'), '  Morning oats ');
    fireEvent.press(screen.getByText('Log it'));

    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(useBankStore.getState().addFood).toHaveBeenCalledWith('Morning oats', ['oats', 'milk']);
  });

  test('a name matching another saved meal with the same ingredients logs that meal', async () => {
    useBankStore.setState({ foods: [oats, { id: 'plain', name: 'Plain oats', ingredients: ['oats'] }] });
    const { onLogged } = renderSheet();

    fireEvent.press(screen.getByLabelText('Remove milk'));
    fireEvent.changeText(screen.getByLabelText('Name'), 'plain oats');
    fireEvent.press(screen.getByText('Log it'));

    await waitFor(() => expect(onLogged).toHaveBeenCalled());
    expect(useBankStore.getState().addFood).not.toHaveBeenCalled();
    expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ food_id: 'plain' }));
  });

  test('a blank name is flagged and cannot be logged', () => {
    renderSheet();

    fireEvent.changeText(screen.getByLabelText('Name'), '   ');

    expect(screen.getByText('Give this meal a name.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log it' }).props.accessibilityState).toEqual({ disabled: true });
  });
});
