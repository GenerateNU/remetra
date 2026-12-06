import { act, renderHook } from '@testing-library/react-native';
import { useOpenLogOnScan } from '../useOpenLogOnScan';
import { useBankStore } from '../../store/bankStore';
import { useUIStore } from '../../store/uiStore';

beforeEach(() => {
  useBankStore.setState({ scannedFood: null });
  useUIStore.setState({ showLogModal: false, initialLogType: 'select_type' });
});

test('a barcode scan opens the food log', () => {
  renderHook(() => useOpenLogOnScan());
  expect(useUIStore.getState().showLogModal).toBe(false);

  act(() => useBankStore.setState({ scannedFood: { name: 'Granola', ingredients: ['oats'] } }));

  expect(useUIStore.getState().showLogModal).toBe(true);
  expect(useUIStore.getState().initialLogType).toBe('food');
});
