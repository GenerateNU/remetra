import { fireEvent, render, screen } from '@testing-library/react-native';
import LogEntryModal from '../LogEntryModal';

jest.mock('../../navigation/hooks', () => ({ useAppNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('@react-native-community/slider', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

const open = () => render(<LogEntryModal visible onClose={jest.fn()} onLogEntry={jest.fn()} />);

// #229: check-ins happen on Today, so the log pop-up offers only a meal or a symptom
test('offers a meal or a symptom, and no check-in', () => {
  open();

  expect(screen.getByText('What would you like to log?')).toBeTruthy();
  expect(screen.getByLabelText('A meal or snack')).toBeTruthy();
  expect(screen.getByLabelText('A symptom')).toBeTruthy();
  expect(screen.queryByText("How I'm feeling")).toBeNull();
});

test('A symptom opens the symptom form', () => {
  open();
  fireEvent.press(screen.getByLabelText('A symptom'));
  expect(screen.getByText('Add a symptom')).toBeTruthy();
});
