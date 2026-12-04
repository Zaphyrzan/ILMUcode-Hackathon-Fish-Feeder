// ESLint flat config for the Expo app. `eslint-config-expo/flat` ships a
// ready flat-config array; we just exclude generated/native folders.
module.exports = [
  ...require('eslint-config-expo/flat'),
  {
    ignores: ['android/**', 'ios/**', 'node_modules/**', '.expo/**'],
  },
  {
    files: ['**/*.js'],
    rules: {
      // The operator app sets a busy flag synchronously in its mount effect
      // behind a lock (established business logic). Keep the React compiler
      // diagnostics visible as warnings rather than restructuring the app.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    // Node-only scripts (help server + its tests) run outside the JS bundle.
    files: ['*.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        process: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        Response: 'readonly',
      },
    },
  },
  {
    // The ESP32 protocol module has a Node-side base64 fallback (used when
    // btoa is unavailable in test contexts). Buffer only runs there.
    files: ['esp32Protocol.js'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
      },
    },
  },
];
