import { render, screen } from '@testing-library/react-native';
import { SymptomLogForm } from '../SymptomLogForm';

jest.mock('../../auth/clerkSession', () => ({ clerkSignIn: jest.fn(), clerkSignUp: jest.fn(), clerkSignOut: jest.fn() }));
jest.mock('@react-native-community/slider', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

// #227: there's nothing to scan for a symptom, so the form offers only Say it
test('a new symptom has no Scan tile', () => {
  render(<SymptomLogForm onSubmit={jest.fn()} onCancel={jest.fn()} />);

  expect(screen.getByText('Add a symptom')).toBeTruthy();
  expect(screen.getByLabelText('Say it')).toBeTruthy();
  expect(screen.queryByLabelText('Scan')).toBeNull();
  expect(screen.queryByText('Scan')).toBeNull();
});
