# IKAN feeder help

Shared Expo entry point for Android and iOS. The English and Bahasa Melayu FAQ ships inside the app. Ask ILMU uses an optional HTTPS endpoint to match a question to a guide. The model receives the question and topic titles. The app displays the corresponding bundled answer. This service has no device-control interface.

## Run the prototype

Use Node 24.3 or newer in the 24.x line. From the repository root run `npm ci` and `npm run mobile`, then open the project on a compatible Android Expo Go client. The FAQ works without a service. For a fully offline cold start independent of Metro, install a standalone release build.

## Enable online help

Run the service from the repository root with `npm run askkina` (or `node services/askkina/help-server.mjs`) with a fresh server-side `ILMU_API_KEY`. The default listener is 127.0.0.1:8787. Place it behind an HTTPS reverse proxy for mobile access. Configure the app's public `EXPO_PUBLIC_HELP_URL` as the resulting full HTTPS URL ending in /help before starting Metro or bundling a release.

The single-instance prototype reserves up to 30 provider requests per UTC day. Set `HELP_DAILY_LIMIT` to change this and point `HELP_USAGE_DB` at a persistent writable volume across deployments. The shared limit bounds calls, not ringgit. Anyone with access to the endpoint can consume that allowance. Restrict a pilot endpoint to testers or apply per-user limits before a public launch. For multiple replicas, move quota accounting into a shared store. Check provider-side spend controls for a monetary budget.

Run `npm run test:askkina` from the repository root for the offline proxy tests. Device verification should cover opening each FAQ without connectivity, switching languages, and asking a paraphrased question over HTTPS. Test BLE permissions and identity on each platform when adding feeder control. Use the firmware's stable hub ID for shared records.
