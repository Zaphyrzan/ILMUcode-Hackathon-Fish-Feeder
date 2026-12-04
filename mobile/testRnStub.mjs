// Minimal react-native stub for Node-run tests.
export const Platform = {
  OS: 'android',
  Version: 33,
  select: (options) => options.android,
};
export const PermissionsAndroid = {
  RESULTS: { GRANTED: 'granted' },
  requestMultiple: async () => ({
    'android.permission.BLUETOOTH_SCAN': 'granted',
    'android.permission.BLUETOOTH_CONNECT': 'granted',
  }),
};
