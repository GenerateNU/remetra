import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { msUntilMidnight, useToday } from '../useToday';

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('msUntilMidnight counts to the next local midnight', () => {
  expect(msUntilMidnight(new Date(2026, 11, 4, 23, 59, 0))).toBe(60_000);
  expect(msUntilMidnight(new Date(2026, 11, 4, 0, 0, 0))).toBe(24 * 60 * 60 * 1000);
});

test('rolls over to the next day at midnight', () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 4, 23, 59, 0) });
  const { result } = renderHook(() => useToday());
  expect(result.current).toBe('2026-12-04');

  act(() => jest.advanceTimersByTime(2 * 60 * 1000));

  expect(result.current).toBe('2026-12-05');
});

test('rechecks the day when the app comes back to the foreground', () => {
  let onChange: (status: AppStateStatus) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    onChange = listener as typeof onChange;
    return { remove: jest.fn() } as never;
  });
  // Fake timers so the midnight timeout can't fire; only the foreground event moves the day on
  jest.useFakeTimers({ now: new Date(2026, 11, 4, 22, 0, 0) });
  const { result } = renderHook(() => useToday());
  expect(result.current).toBe('2026-12-04');

  jest.setSystemTime(new Date(2026, 11, 5, 8, 0, 0));
  act(() => onChange('active'));

  expect(result.current).toBe('2026-12-05');
});
