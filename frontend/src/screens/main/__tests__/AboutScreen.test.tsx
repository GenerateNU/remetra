import { render, screen } from '@testing-library/react-native';
import { AboutScreen } from '../AboutScreen';
import appConfig from '../../../../app.json';

test('shows the app version from app.json, not a placeholder', () => {
  render(<AboutScreen />);

  expect(appConfig.expo.version).not.toBe('0.0.0');
  expect(screen.getByText(`Version ${appConfig.expo.version}`)).toBeTruthy();
});
