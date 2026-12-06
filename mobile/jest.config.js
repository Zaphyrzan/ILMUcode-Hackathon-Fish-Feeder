// Component/UI test setup for the React Native app.
//
// Uses the jest-expo preset (handles the React Native transform + mocks the
// native module registry). Everything heavy that OperatorApp pulls in is
// stubbed via jest.setup.js so tests run fully offline with a fake backend.
const preset = require('jest-expo/jest-preset');

// The preset transforms "\\.[jt]sx?$" — local .mjs modules (askKina,
// scheduleTime, farmAnswer, backend/*) must go through the same babel
// transform since Jest loads modules via require.
const widened = {};
for (const [pattern, value] of Object.entries(preset.transform)) {
  widened[pattern === '\\.[jt]sx?$' ? '\\.[cm]?[jt]sx?$' : pattern] = value;
}

module.exports = {
  preset: 'jest-expo',
  rootDir: '.',
  testMatch: ['**/*.test.jsx'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  transform: widened,
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg))',
  ],
  moduleNameMapper: {
    '^./demoHub$': '<rootDir>/jest/mocks/demoHubMock.js',
  },
};
