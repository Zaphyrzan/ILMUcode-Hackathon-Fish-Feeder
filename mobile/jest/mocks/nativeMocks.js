// Native/platform mocks for component tests. Loaded by jest.setup.js.
//
// Everything OperatorApp/FeederHelp/BluetoothCheck touch that needs a real
// device is replaced here: SQLite (in-memory fake), BLE, sharing, crypto.
// react-native itself is transformed by jest-expo and mostly works; only the
// pieces that misbehave headless (Alert, BackHandler, Dimensions) are stubbed.

jest.mock('expo-sqlite', () => {
  // Minimal in-memory SQLite driver with the async surface backend/index.js
  // and demoHub use. Behavior is delegated to a real fake table store.
  const { createSqliteFake } = require('./sqliteFake');
  const fake = createSqliteFake();
  return {
    openDatabaseAsync: jest.fn(async () => fake.database()),
    openDatabaseSync: jest.fn(() => fake.database()),
  };
});

jest.mock('expo-crypto', () => ({
  randomUUID: () => 'test-uuid-' + (global.__uuidSeq = (global.__uuidSeq || 0) + 1),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: jest.fn(async () => {}),
}));

jest.mock('expo-file-system', () => ({
  File: class {
    constructor(uri) {
      this.uri = uri;
      this.text = '';
    }
    write(text) {
      this.text = text;
    }
    read() {
      return this.text;
    }
  },
  Paths: { cache: '/tmp', document: '/tmp' },
}));

jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

// react-native-safe-area-context reads native insets that don't exist in the
// test environment; pass-through components keep the layout semantics.
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const passthrough = (props) => <View {...props} />;
  return {
    SafeAreaProvider: passthrough,
    SafeAreaView: passthrough,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

jest.mock('../../esp32ble.js', () => ({
  ensureManager: jest.fn(async () => null),
  requestBlePermissions: jest.fn(async () => false),
  connectHub: jest.fn(),
  reconnect: jest.fn(),
}));

// jest-expo's react-native preset already provides a mockable Alert; tests
// spy on Alert.alert directly instead of replacing the module.
