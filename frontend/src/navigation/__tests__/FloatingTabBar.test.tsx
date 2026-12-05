import { fireEvent, render, screen } from '@testing-library/react-native';
import { FloatingTabBar, barShapePath } from '../FloatingTabBar';
import { useUIStore } from '../../store/uiStore';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));

const ROUTES = ['History', 'Cookbook', 'Analysis', 'Profile'].map((name) => ({ key: `${name}-key`, name, params: undefined }));

function renderBar(index = 0, defaultPrevented = false) {
  const navigation = {
    emit: jest.fn(() => ({ defaultPrevented })),
    navigate: jest.fn(),
  };
  const props = {
    state: { index, routes: ROUTES, key: 'tabs', routeNames: ROUTES.map((r) => r.name), type: 'tab', stale: false },
    navigation,
    descriptors: {},
    insets: { top: 0, bottom: 34, left: 0, right: 0 },
  } as any;
  render(<FloatingTabBar {...props} />);
  return navigation;
}

beforeEach(() => useUIStore.setState({ showLogModal: false }));

describe('FloatingTabBar', () => {
  it('shows Today, Cookbook, Insights and Profile in order, with the Log button in the middle', () => {
    renderBar();

    const labels = screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel);
    expect(labels).toEqual(['Today', 'Cookbook', 'Insights', 'Profile']);
    expect(screen.getByTestId('tab-log-button')).toBeTruthy();
  });

  it('marks only the active tab with a dot', () => {
    renderBar(2);

    expect(screen.getByTestId('tab-Analysis-dot')).toBeTruthy();
    expect(screen.queryByTestId('tab-History-dot')).toBeNull();
    expect(screen.getByTestId('tab-Analysis').props.accessibilityState).toEqual({ selected: true });
  });

  it('navigates to an inactive tab after emitting tabPress', () => {
    const navigation = renderBar(0);

    fireEvent.press(screen.getByTestId('tab-Cookbook'));

    expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'Cookbook-key', canPreventDefault: true });
    expect(navigation.navigate).toHaveBeenCalledWith('Cookbook', undefined);
  });

  it('does not navigate when pressing the active tab', () => {
    const navigation = renderBar(0);
    fireEvent.press(screen.getByTestId('tab-History'));
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('respects a prevented tabPress', () => {
    const navigation = renderBar(0, true);
    fireEvent.press(screen.getByTestId('tab-Profile'));
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('opens the log modal at the type picker from the + button', () => {
    renderBar();

    fireEvent.press(screen.getByTestId('tab-log-button'));

    const { showLogModal, initialLogType } = useUIStore.getState();
    expect(showLogModal).toBe(true);
    expect(initialLogType).toBe('select_type');
  });
});

describe('barShapePath', () => {
  it('matches the Figma path at the design width (361)', () => {
    const path = barShapePath(361);

    // Figma's cradle starts at x 126.5 and bottoms out at the centre, 44pt down
    expect(path).toContain('H126.500');
    expect(path).toContain('180.500 44.0077');
    expect(path).toContain('H329 A32 32 0 0 1 329 64');
  });

  it('keeps the cradle centred on wider screens', () => {
    expect(barShapePath(398)).toContain('199.000 44.0077');
  });
});
