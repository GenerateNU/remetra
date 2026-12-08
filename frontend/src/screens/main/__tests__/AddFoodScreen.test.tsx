import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AddFoodScreen } from '../AddFoodScreen';
import { useBankStore } from '../../../store/bankStore';

const mockNavigate = jest.fn();
jest.mock('../../../navigation/hooks', () => ({
  useAppNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), popToTop: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: undefined }), useIsFocused: () => true }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));
jest.mock('../../../components/LogDateTimePicker', () => ({ LogDateTimePicker: () => null }));
jest.mock('../../../components/LogSavedMeal', () => ({ LogSavedMeal: () => null }));
jest.mock('../../../api/food_log_service', () => ({
  foodLogService: { getMyFoodLogs: jest.fn().mockResolvedValue([]) },
}));
// expo-audio has no native module under jest: the stand-in "hears" whatever mockHeard holds
let mockHeard = { name: 'Steak Frites', ingredients: ['beef', 'potato'] };
jest.mock('../../../components/voice/VoiceLogSheet', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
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
    }) => (
      <View>
        <Text>{visible ? 'voice sheet open' : 'voice sheet closing'}</Text>
        <Pressable onPress={() => onParsed(mockHeard)}>
          <Text>finish voice</Text>
        </Pressable>
        <Pressable onPress={onDismissed}>
          <Text>sheet gone</Text>
        </Pressable>
      </View>
    ),
  };
});

beforeEach(() => {
  mockNavigate.mockClear();
  mockHeard = { name: 'Steak Frites', ingredients: ['beef', 'potato'] };
  useBankStore.setState({ foods: [{ id: 'eggs', name: 'Eggs', ingredients: ['eggs', 'butter'] }] });
});

const sayIt = async () => {
  render(<AddFoodScreen />);
  fireEvent.press(await screen.findByLabelText('Say it'));
  expect(screen.getByText('voice sheet open')).toBeTruthy();
  fireEvent.press(screen.getByText('finish voice'));
};

it('opens what was said in Food Details once the voice sheet has closed', async () => {
  await sayIt();
  expect(mockNavigate).not.toHaveBeenCalled(); // waits for the sheet to slide away

  fireEvent.press(screen.getByText('sheet gone'));

  await waitFor(() =>
    expect(mockNavigate).toHaveBeenCalledWith(
      'FoodDetails',
      expect.objectContaining({ name: 'Steak Frites', ingredients: ['beef', 'potato'], foodId: undefined })
    )
  );
  expect(screen.queryByText(/voice sheet/)).toBeNull();
});

it('opens the saved meal when what was said has the same name', async () => {
  mockHeard = { name: 'eggs', ingredients: ['eggs'] };
  await sayIt();
  fireEvent.press(screen.getByText('sheet gone'));

  await waitFor(() =>
    expect(mockNavigate).toHaveBeenCalledWith(
      'FoodDetails',
      expect.objectContaining({ name: 'Eggs', ingredients: ['eggs', 'butter'], foodId: 'eggs' })
    )
  );
});

it('does nothing if the sheet closes without a result', async () => {
  render(<AddFoodScreen />);
  fireEvent.press(await screen.findByLabelText('Say it'));
  fireEvent.press(screen.getByText('sheet gone'));

  expect(mockNavigate).not.toHaveBeenCalled();
});
