import { act, render } from '@testing-library/react-native';
import { getRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import { VoiceLogSheet } from '../VoiceLogSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));

const recorder = {
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(),
  stop: jest.fn(async () => {}),
  getStatus: jest.fn(() => ({ metering: -30 })),
  isRecording: false,
  uri: null,
};

beforeEach(() => {
  jest.clearAllMocks();
  recorder.isRecording = false;
  (useAudioRecorder as jest.Mock).mockReturnValue(recorder);
  (getRecordingPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true, canAskAgain: true });
});

const sheet = (visible: boolean) => (
  <VoiceLogSheet visible={visible} onClose={jest.fn()} onTypeInstead={jest.fn()} onParsed={jest.fn()} />
);

test('starts listening when it opens with the mic allowed', async () => {
  render(sheet(true));
  await act(async () => {});
  expect(recorder.record).toHaveBeenCalled();
});

test('never starts the mic while it is closing', async () => {
  render(sheet(false));
  await act(async () => {});
  expect(recorder.record).not.toHaveBeenCalled();
});

test('turns the mic off if it is removed while recording', async () => {
  const { unmount } = render(sheet(true));
  await act(async () => {});
  recorder.isRecording = true;

  unmount();

  expect(recorder.stop).toHaveBeenCalled();
});
