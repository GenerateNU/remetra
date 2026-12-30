import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ErrorBoundary } from '../ErrorBoundary';

let shouldCrash = true;

function Flaky() {
  if (shouldCrash) {
    throw new Error('boom');
  }
  return <Text>Today</Text>;
}

beforeEach(() => {
  shouldCrash = true;
  // React reports the caught error to the console; keep the test output clean
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('a crash while rendering shows the try-again screen instead of closing the app', () => {
  render(
    <ErrorBoundary>
      <Flaky />
    </ErrorBoundary>,
  );

  expect(screen.getByText('Something went wrong')).toBeTruthy();
  expect(screen.queryByText('Today')).toBeNull();
  expect(console.error).toHaveBeenCalledWith('App crashed while rendering', expect.any(Error), expect.anything());
});

test('Try again renders the app again', () => {
  render(
    <ErrorBoundary>
      <Flaky />
    </ErrorBoundary>,
  );

  shouldCrash = false;
  fireEvent.press(screen.getByText('Try again'));

  expect(screen.getByText('Today')).toBeTruthy();
  expect(screen.queryByText('Something went wrong')).toBeNull();
});
