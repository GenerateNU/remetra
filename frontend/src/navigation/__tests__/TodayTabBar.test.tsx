import { fireEvent, render, screen } from '@testing-library/react-native';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { TodayTabBar } from '../TodayTabBar';
import { useUIStore } from '../../store/uiStore';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const routes = ['Today', 'Cookbook', 'History', 'Analysis', 'Profile'].map((name) => ({ key: `${name}-key`, name, params: undefined }));

function renderBar(index: number) {
  const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() };
  const props = { state: { index, routes }, navigation } as unknown as BottomTabBarProps;
  render(<TodayTabBar {...props} />);
  return navigation;
}

beforeEach(() => useUIStore.setState({ showLogModal: false, initialLogType: 'food' }));

test('shows Today, Cookbook, Log, Insights and Profile with the + between Log and Insights', () => {
  renderBar(0);
  const labels = screen.getAllByRole(/tab|button/).map((el) => el.props.accessibilityLabel);
  expect(labels).toEqual(['Today', 'Cookbook', 'Log', 'Add a log', 'Insights', 'Profile']);
  expect(screen.getByLabelText('Today').props.accessibilityState).toEqual({ selected: true });
});

test.each([0, 1, 2, 3, 4])('the + opens the log modal from tab %i', (index) => {
  renderBar(index);

  fireEvent.press(screen.getByLabelText('Add a log'));

  expect(useUIStore.getState().showLogModal).toBe(true);
  expect(useUIStore.getState().initialLogType).toBe('select_type');
});

test('pressing another tab navigates to it', () => {
  const navigation = renderBar(0);

  fireEvent.press(screen.getByLabelText('Insights'));

  expect(navigation.navigate).toHaveBeenCalledWith('Analysis', undefined);
});

test('floats over the screens and reports its height, so they can pad for it', () => {
  const onHeightChange = jest.fn();
  const navigation = { emit: jest.fn(), navigate: jest.fn() };
  const props = { state: { index: 0, routes }, navigation } as unknown as BottomTabBarProps;
  render(
    <BottomTabBarHeightCallbackContext.Provider value={onHeightChange}>
      <TodayTabBar {...props} />
    </BottomTabBarHeightCallbackContext.Provider>
  );

  const bar = screen.toJSON() as { props: { style: object; onLayout: (e: object) => void } };
  expect(bar.props.style).toEqual(expect.objectContaining({ position: 'absolute', bottom: 0 }));
  bar.props.onLayout({ nativeEvent: { layout: { height: 120 } } });
  expect(onHeightChange).toHaveBeenCalledWith(120);
});
