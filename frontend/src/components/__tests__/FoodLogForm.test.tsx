import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { FoodLogForm } from '../FoodLogForm';
import { useBankStore } from '../../store/bankStore';
import { foodLogService } from '../../api/food_log_service';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('../LogDateTimePicker', () => ({ LogDateTimePicker: () => null }));
// expo-audio has no native module under jest, so the voice sheet is a stand-in that "hears" steak frites.
// It shows whether it's open, and "sheet gone" stands in for the Modal finishing its slide-out.
const mockVoiceSheetMounts = jest.fn();
jest.mock('../voice/VoiceLogSheet', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
  const { useEffect } = require('react');
  const { Pressable, Text, View } = require('react-native');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    VoiceLogSheet: ({
      visible,
      onParsed,
      onDismissed,
    }: {
      visible: boolean;
      onParsed: (meal: { name: string; ingredients: string[] }) => void;
      onDismissed: () => void;
    }) => {
      useEffect(() => mockVoiceSheetMounts(), []);
      return (
        <View>
          <Text>{visible ? 'voice sheet open' : 'voice sheet closing'}</Text>
          <Pressable onPress={() => onParsed({ name: 'Steak Frites', ingredients: ['beef', 'potato'] })}>
            <Text>finish voice</Text>
          </Pressable>
          <Pressable onPress={onDismissed}>
            <Text>sheet gone</Text>
          </Pressable>
        </View>
      );
    },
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
  fireEvent.press(screen.getByText('sheet gone'));

  expect(screen.queryByText('finish voice')).toBeNull();
  expect(screen.getByDisplayValue('Steak Frites')).toBeTruthy();
  expect(screen.getByText('beef')).toBeTruthy();
  expect(screen.getByText('potato')).toBeTruthy();
  expect(screen.getByPlaceholderText('Add Ingredients...')).toBeTruthy();
});

// #220/#228: removing a Modal iOS is still showing can freeze the app, so the sheet closes first
test('the voice sheet closes before it is removed', () => {
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} />);

  fireEvent.press(screen.getByLabelText('Say it'));
  expect(screen.getByText('voice sheet open')).toBeTruthy();

  fireEvent.press(screen.getByText('finish voice'));
  expect(screen.getByText('voice sheet closing')).toBeTruthy(); // still mounted, sliding away
  expect(screen.getByDisplayValue('Steak Frites')).toBeTruthy(); // the form fills in right away

  fireEvent.press(screen.getByText('sheet gone'));
  expect(screen.queryByText(/voice sheet/)).toBeNull();
});

test('each time the voice sheet opens, it starts fresh', () => {
  mockVoiceSheetMounts.mockClear();
  render(<FoodLogForm onSubmit={noop} onBack={noop} onCloseModal={noop} />);

  fireEvent.press(screen.getByLabelText('Say it'));
  fireEvent.press(screen.getByText('finish voice'));
  fireEvent.press(screen.getByText('sheet gone'));
  // Back to search and say it again
  fireEvent.press(screen.getByText('Back'));
  fireEvent.press(screen.getByLabelText('Say it'));

  expect(mockVoiceSheetMounts).toHaveBeenCalledTimes(2);
});

describe('logging a new meal', () => {
  const createFoodLog = foodLogService.createFoodLog as jest.Mock;
  const logButton = () => screen.getAllByText(/^(Log Food|Logging…)$/).slice(-1)[0];
  const sayAndLog = () => {
    fireEvent.press(screen.getByLabelText('Say it'));
    fireEvent.press(screen.getByText('finish voice')); // hears "Steak Frites"
    fireEvent.press(screen.getByText('sheet gone'));
    fireEvent.press(logButton());
  };

  beforeEach(() => createFoodLog.mockReset());

  it('logs the saved meal when one has the same name, instead of saving it again', async () => {
    const steak = { id: 'steak', name: 'steak frites', ingredients: ['beef', 'potato', 'butter'] };
    const addFood = jest.fn();
    useBankStore.setState({ foods: [oats, steak], addFood });
    createFoodLog.mockResolvedValueOnce({ id: 'fl1' });
    const onSubmit = jest.fn();
    render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} />);

    sayAndLog();

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ foodId: 'steak', name: 'steak frites', ingredients: ['beef', 'potato', 'butter'] })
      )
    );
    expect(addFood).not.toHaveBeenCalled();
    expect(createFoodLog).toHaveBeenCalledWith(expect.objectContaining({ food_id: 'steak' }));
  });

  it('saves a meal with a new name, then logs it', async () => {
    const addFood = jest.fn().mockResolvedValue('new-id');
    useBankStore.setState({ addFood });
    createFoodLog.mockResolvedValueOnce({ id: 'fl2' });
    const onSubmit = jest.fn();
    render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} />);

    sayAndLog();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ foodId: 'new-id' })));
    expect(addFood).toHaveBeenCalledWith('Steak Frites', ['beef', 'potato']);
  });

  it('says so when the meal could not be saved, instead of doing nothing', async () => {
    useBankStore.setState({ addFood: jest.fn().mockResolvedValue(null) });
    const onSubmit = jest.fn();
    render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} />);

    sayAndLog();

    expect(await screen.findByText('Couldn’t save that meal. Please try again.')).toBeTruthy();
    expect(createFoodLog).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('says so when the log could not be created', async () => {
    useBankStore.setState({ addFood: jest.fn().mockResolvedValue('new-id') });
    createFoodLog.mockRejectedValueOnce(new Error('offline'));
    const onSubmit = jest.fn();
    render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} />);

    sayAndLog();

    expect(await screen.findByText('Couldn’t log that meal. Please try again.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(logButton()).toBeTruthy(); // can try again
  });

  it('logs once when Log Food is tapped twice', async () => {
    let finish!: (log: { id: string }) => void;
    createFoodLog.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const onSubmit = jest.fn();
    render(<FoodLogForm onSubmit={onSubmit} onBack={noop} onCloseModal={noop} initialFood={oats} />);

    fireEvent.press(logButton());
    await screen.findByText('Logging…');
    fireEvent.press(logButton());
    finish({ id: 'fl3' });

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(createFoodLog).toHaveBeenCalledTimes(1);
  });
});
