## Summary

<!-- One or two sentences describing what this change does. -->

## Reason for change

<!-- Why is this change needed? Link any issue with Fixes #123. -->

## Changes made

<!-- Bullet list of the notable changes. -->

## Testing performed

<!-- How you verified the change: local commands run, manual steps, screenshots. -->

- [ ] `npm run lint` and `npm run format:check` pass in `mobile/`
- [ ] `node --test backend/backend.test.mjs` passes in `mobile/`
- [ ] `python -m ruff check askkina` and `python -m pytest askkina/tests -q` pass in `services/`
- [ ] App behavior verified on device/emulator for UI changes

## Screenshots

<!-- For UI changes only: before/after images. -->

## Breaking changes

<!-- None, or describe what breaks and the migration path. -->

## Reviewer checklist

- [ ] Code follows existing patterns; no unrelated refactoring
- [ ] No credentials, keys or `.env` values introduced
- [ ] Version numbers untouched (unless intentionally bumped per SemVer)
- [ ] Docs updated if workflow/commands changed
