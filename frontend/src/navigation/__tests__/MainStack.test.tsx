import { NavigationContainer } from '@react-navigation/native';
import { render, screen } from '@testing-library/react-native';
import { MainStack } from '../stacks/MainStack';
import { useUIStore } from '../../store/uiStore';

// Stand-ins for every screen, so the test only checks which one the stack opens on
jest.mock('../MainTabs', () => {
  const { Text } = jest.requireActual('react-native');
  return { MainTabs: () => <Text>Main tabs</Text> };
});
jest.mock('../../screens/main/TonightsDinnerScreen', () => {
  const { Text } = jest.requireActual('react-native');
  return { TonightsDinnerScreen: () => <Text>Dinner screen</Text> };
});
jest.mock('../../components/BarcodeScannerScreen', () => ({ BarcodeScannerScreen: () => null }));
jest.mock('../../screens/main/CorrelationsScreen', () => ({ CorrelationsScreen: () => null }));
jest.mock('../../screens/main/AboutScreen', () => ({ AboutScreen: () => null }));
jest.mock('../../screens/main/EditWeightScreen', () => ({ EditWeightScreen: () => null }));
jest.mock('../../screens/main/EditConditionsScreen', () => ({ EditConditionsScreen: () => null }));
jest.mock('../../screens/main/EditMedicationsScreen', () => ({ EditMedicationsScreen: () => null }));
jest.mock('../../screens/main/SymptomsOverTimeScreen', () => ({ SymptomsOverTimeScreen: () => null }));
jest.mock('../../screens/main/AskRemetraScreen', () => ({ AskRemetraScreen: () => null }));
jest.mock('../../screens/main/NotificationSettingsScreen', () => ({ NotificationSettingsScreen: () => null }));
jest.mock('../../screens/main/EditFoodsScreen', () => ({ EditFoodsScreen: () => null }));
jest.mock('../../screens/main/CookbookScreen', () => ({ CookbookScreen: () => null }));
jest.mock('../../screens/main/RecipeDetailScreen', () => ({ RecipeDetailScreen: () => null }));
jest.mock('../../screens/main/CookScreen', () => ({ CookScreen: () => null }));
jest.mock('../../screens/main/EditTimezoneScreen', () => ({ EditTimezoneScreen: () => null }));
jest.mock('../../screens/main/EditDobScreen', () => ({ EditDobScreen: () => null }));
jest.mock('../../screens/main/EditGenderScreen', () => ({ EditGenderScreen: () => null }));
jest.mock('../../screens/main/AddFoodScreen', () => ({ AddFoodScreen: () => null }));
jest.mock('../../screens/main/FoodDetailsScreen', () => ({ FoodDetailsScreen: () => null }));
jest.mock('../../screens/main/LogHistoryScreen', () => ({ LogHistoryScreen: () => null }));

const renderStack = () =>
  render(
    <NavigationContainer>
      <MainStack />
    </NavigationContainer>
  );

beforeEach(() => {
  useUIStore.setState({ openDinnerOnEnter: false });
});

test('opens on the tabs normally', async () => {
  renderStack();

  expect(await screen.findByText('Main tabs')).toBeTruthy();
  expect(screen.queryByText('Dinner screen')).toBeNull();
});

test('opens on tonight’s dinner right after onboarding, only once', async () => {
  useUIStore.setState({ openDinnerOnEnter: true });
  renderStack();

  expect(await screen.findByText('Dinner screen')).toBeTruthy();
  expect(useUIStore.getState().openDinnerOnEnter).toBe(false);
});
