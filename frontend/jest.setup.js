if (typeof global.structuredClone === 'undefined') {
  global.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}
global.__ExpoImportMetaRegistry = { register: () => {} };
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
// Native module isn't linked under Jest; use the library's official mock.
jest.mock("react-native-keyboard-controller", () =>
  require("react-native-keyboard-controller/jest")
);
