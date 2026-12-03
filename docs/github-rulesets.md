# GitHub ruleset & security configuration guide

These settings require repository **administrator** access and are performed
in the GitHub web UI. The CI workflows in `.github/workflows/` already emit
the exact check names required below.

## 1. Ruleset for `main` (Settings → Rules → Rulesets → New ruleset)

**Branch ruleset — name: `main-protection`**

**Target branches:** include by pattern: `main`

**Branch rules:**

| Rule | Setting |
| --- | --- |
| Require a pull request before merging | ✅ On — required approvals: **1**; dismiss stale approvals on new commits: ✅ |
| Require review thread resolution | ✅ On |
| Require status checks to pass | ✅ On — required checks (must match CI job names exactly): `Mobile lint & format (ESLint / Prettier)`, `JS backend tests`, `Python lint & tests (Ruff / pytest)`, `Expo bundle check (Android)`, `Expo bundle check (iOS)` |
| Block force pushes | ✅ On |
| Restrict deletions | ✅ On |

Note: required status checks must be typed/picked from the autocomplete list
after CI has run at least once on the repo — GitHub only offers job names it
has observed. Merge the workflows first, open any PR, then configure the ruleset.

**Suggested additional (optional) settings:**

- Settings → General → Pull Requests: allow squash merges only (clean linear history).
- Settings → General → Pull Requests: enable "automatically delete head branches".

## 2. GitHub-native security (Settings)

| Feature | Where | Action |
| --- | --- | --- |
| Dependency alerts | Settings → Code security → Dependabot alerts | Enable |
| Automated security fixes | Settings → Code security → Dependabot security updates | Enable |
| Secret scanning | Settings → Code security → Secret scanning | Enable (alerts + push protection — blocks commits containing API keys) |
| Code scanning | Settings → Code security → Code scanning | Optional; default CodeQL setup. JS/Python are supported, but it consumes free minutes — the team can defer it |
| Branch protection already covers force-push/deletion | Rules (above) | — |

## 3. Credential hygiene (already in place, keep it that way)

- `.env` is git-ignored; only `.env.example` (no values) is committed.
- `ILMU_API_KEY` stays server-side in `services/askkina`; the mobile bundle
  only ever receives `EXPO_PUBLIC_HELP_URL`.
- Workflows use `permissions: contents: read` (least privilege) and never
  print environment variables.
- No secrets are referenced by any workflow, so nothing can leak into logs.
