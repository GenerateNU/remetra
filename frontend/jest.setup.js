/* global jest */
if (typeof global.structuredClone === 'undefined') {
  global.structuredClone = (obj) => JSON.parse(JSON.stringify(obj));
}
global.__ExpoImportMetaRegistry = { register: () => {} };
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
// The Google font packages ship ESM only, and tests don't need real fonts
jest.mock("expo-font", () => ({ ...jest.requireActual("expo-font"), useFonts: () => [true, null] }));
jest.mock("@expo-google-fonts/prata", () => ({ Prata_400Regular: "Prata_400Regular" }));
jest.mock("@expo-google-fonts/figtree", () => ({
  Figtree_400Regular: "Figtree_400Regular",
  Figtree_600SemiBold: "Figtree_600SemiBold",
}));
