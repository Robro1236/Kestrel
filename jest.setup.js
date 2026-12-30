// Every screen reads its text through src/i18n.ts, which reads storage, so every test needs the storage mock.
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
