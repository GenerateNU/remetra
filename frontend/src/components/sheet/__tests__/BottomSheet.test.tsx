import { act, render, screen } from '@testing-library/react-native';
import { Modal, Text } from 'react-native';
import { BottomSheet } from '../SheetKit';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function Sheet({ visible, onDismissed }: { visible: boolean; onDismissed: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={jest.fn()} onDismissed={onDismissed}>
      <Text>inside</Text>
    </BottomSheet>
  );
}

const modal = () => screen.UNSAFE_getByType(Modal);

test('reports that it has closed once the Modal finishes dismissing', () => {
  const onDismissed = jest.fn();
  const { rerender } = render(<Sheet visible onDismissed={onDismissed} />);

  rerender(<Sheet visible={false} onDismissed={onDismissed} />);
  expect(onDismissed).not.toHaveBeenCalled(); // still sliding away

  act(() => modal().props.onDismiss());
  act(() => jest.runAllTimers()); // the fallback doesn't report it twice

  expect(onDismissed).toHaveBeenCalledTimes(1);
});

test('falls back to a timer if the Modal never reports onDismiss', () => {
  const onDismissed = jest.fn();
  const { rerender } = render(<Sheet visible onDismissed={onDismissed} />);

  rerender(<Sheet visible={false} onDismissed={onDismissed} />);
  act(() => jest.runAllTimers());

  expect(onDismissed).toHaveBeenCalledTimes(1);
});

test('reports each close, but not one it never had', () => {
  const onDismissed = jest.fn();
  const { rerender } = render(<Sheet visible={false} onDismissed={onDismissed} />);
  act(() => jest.runAllTimers());
  expect(onDismissed).not.toHaveBeenCalled(); // mounted hidden

  rerender(<Sheet visible onDismissed={onDismissed} />);
  rerender(<Sheet visible={false} onDismissed={onDismissed} />);
  act(() => jest.runAllTimers());
  rerender(<Sheet visible onDismissed={onDismissed} />);
  rerender(<Sheet visible={false} onDismissed={onDismissed} />);
  act(() => jest.runAllTimers());

  expect(onDismissed).toHaveBeenCalledTimes(2);
});
