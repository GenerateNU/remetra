import { render, screen } from '@testing-library/react-native';
import { CookbookScreen } from '../CookbookScreen';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../components/ask/useAskFonts', () => ({ useAskFonts: () => true }));

test('shows the Cookbook heading and a coming-soon placeholder', () => {
  render(<CookbookScreen />);

  expect(screen.getByText('Cookbook')).toBeTruthy();
  expect(screen.getByText('Coming soon')).toBeTruthy();
});
