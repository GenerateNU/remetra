if (typeof global.structuredClone === 'undefined') {
  global.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}
global.__ExpoImportMetaRegistry = { register: () => {} };
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
// expo-audio has no native module under Jest. Screens that can open the voice sheet only need it to import.
jest.mock("expo-audio", () => ({
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true, status: "undetermined" })),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true, status: "denied" })),
  setAudioModeAsync: jest.fn(async () => {}),
  useAudioRecorder: jest.fn(() => ({ prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn(), uri: null })),
  RecordingPresets: { HIGH_QUALITY: {} },
}));
// Native module isn't linked under Jest; use the library's official mock.
jest.mock("react-native-keyboard-controller", () =>
  require("react-native-keyboard-controller/jest")
);
