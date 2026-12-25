import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BarcodeScannerScreen } from '../BarcodeScannerScreen';
import { useBankStore } from '../../store/bankStore';

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
  useRoute: () => ({ params: { returnTo: 'log' } }),
}));
// The camera is a button that "sees" a barcode, while scanning is switched on
jest.mock('expo-camera', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories can't use imports */
  const { Pressable, Text } = require('react-native');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    useCameraPermissions: () => [{ granted: true }, jest.fn()],
    CameraView: ({ onBarcodeScanned }: { onBarcodeScanned?: (r: { data: string }) => void }) => (
      <Pressable onPress={() => onBarcodeScanned?.({ data: '0123456789012' })}>
        <Text>{onBarcodeScanned ? 'camera on' : 'camera paused'}</Text>
      </Pressable>
    ),
  };
});

const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const found = { ok: true, json: async () => ({ product: { product_name: 'Rye bread', ingredients: [] } }) };
const notFound = { ok: true, json: async () => ({ status: 0 }) };

async function scan() {
  await act(async () => {
    fireEvent.press(screen.getByText(/camera on/));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  useBankStore.setState({ scannedFood: null });
});

test('a product it finds goes back to the log form', async () => {
  fetchMock.mockResolvedValue(found);
  render(<BarcodeScannerScreen />);

  await scan();

  expect(useBankStore.getState().scannedFood).toEqual({ name: 'Rye bread', ingredients: [], returnTo: 'log' });
  expect(mockGoBack).toHaveBeenCalled();
});

test('a product it can’t find says so and stops scanning, instead of looking it up again and again', async () => {
  fetchMock.mockResolvedValue(notFound);
  render(<BarcodeScannerScreen />);

  await scan();

  expect(screen.getByText('We couldn’t find this product')).toBeTruthy();
  expect(screen.getByText('camera paused')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(mockGoBack).not.toHaveBeenCalled();
});

test('Enter it manually goes back to the form, and Scan another starts scanning again', async () => {
  fetchMock.mockResolvedValue(notFound);
  render(<BarcodeScannerScreen />);
  await scan();

  fireEvent.press(screen.getByText('Scan another'));
  expect(screen.getByText(/camera on/)).toBeTruthy();
  expect(screen.queryByText('We couldn’t find this product')).toBeNull();

  await scan();
  fireEvent.press(screen.getByText('Enter it manually'));
  expect(mockGoBack).toHaveBeenCalled();
});

test('a failed lookup asks to try again', async () => {
  fetchMock.mockRejectedValue(new Error('offline'));
  render(<BarcodeScannerScreen />);

  await scan();

  expect(screen.getByText('Couldn’t look that up')).toBeTruthy();
  fireEvent.press(screen.getByText('Try again'));
  expect(screen.getByText(/camera on/)).toBeTruthy();
});
