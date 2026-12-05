import { StackActions } from '@react-navigation/native';
import { backToTabsThen, navigationRef } from '../navigationRef';

const stack = (names: string[]) => ({ index: names.length - 1, routes: names.map((name) => ({ name })) });

function setNav(names: string[] | null) {
  jest.spyOn(navigationRef, 'isReady').mockReturnValue(names !== null);
  jest.spyOn(navigationRef, 'getRootState').mockReturnValue(stack(names ?? []) as never);
  return jest.spyOn(navigationRef, 'dispatch').mockImplementation(() => {});
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('runs right away when already on the tabs', () => {
  const dispatch = setNav(['Tabs']);
  const run = jest.fn();

  backToTabsThen(run);

  expect(run).toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
});

test('goes back to the tabs first, then runs once the animation is done', () => {
  const dispatch = setNav(['Tabs', 'NotificationSettings']);
  const run = jest.fn();

  backToTabsThen(run);

  expect(dispatch).toHaveBeenCalledWith(StackActions.popTo('Tabs'));
  expect(run).not.toHaveBeenCalled();
  jest.runAllTimers();
  expect(run).toHaveBeenCalled();
});

test('runs right away before sign-in or onboarding is done', () => {
  for (const names of [null, ['Login'], ['Welcome', 'Conditions']]) {
    const dispatch = setNav(names);
    const run = jest.fn();

    backToTabsThen(run);

    expect(run).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  }
});
