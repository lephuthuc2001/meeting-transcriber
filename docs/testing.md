# Testing

| Command | What it runs | Needs AWS? |
| --- | --- | --- |
| `pnpm lint` | ESLint 9 (`eslint-config-next` + `typescript-eslint`) | no |
| `pnpm typecheck` | `tsc` for the app, then for `amplify/` | no* |
| `pnpm test` | Vitest unit tests (`lib/`, `amplify/`) | no |
| `pnpm test:e2e` | Playwright against a fake backend | no |
| `pnpm test:all` | all of the above, in that order | no* |

\* The app imports the gitignored `amplify_outputs.json`. With no sandbox, copy the stub first: `cp e2e/fixtures/amplify_outputs.json amplify_outputs.json`. CI does this.

CI (`.github/workflows/ci.yml`) runs everything on every PR and push to `main`. Amplify Hosting (`amplify.yml`) does not run tests, so a red CI never blocks a deploy.

## Unit tests (Vitest)

Colocated as `*.test.ts`. Priorities, highest first:

1. **`lib/resolutionDoc.ts`**: the parser is a contract with the worker prompt (`docs/report.md`). Every report layout that has ever shipped has a fixture in `lib/__fixtures__/reports.ts`; add one when the format changes, and never delete an old one: old reports must still export.
2. **`amplify/functions/shared/meetingJob.ts`**: the status writes every Lambda goes through.
3. **Lambda handlers**: AWS SDK clients are mocked with `aws-sdk-client-mock`; the worker's Claude call is a stubbed `fetch` returning an SSE stream. Helpers live in `amplify/functions/__tests__/helpers.ts`. Env vars the handlers read at import time are set in `vitest.config.mts`.

## End-to-end tests (Playwright)

Run on three projects: `desktop` (Chromium 1280×800), `android` (Pixel 7) and `iphone` (iPhone 13, WebKit).

`pnpm test:e2e` builds the app with `E2E=1`, which (see `next.config.ts`):

- swaps `@/amplify_outputs.json` for `e2e/fixtures/amplify_outputs.json` (fake IDs, `https://e2e-api.example.com/prod`, bucket `e2e-bucket`);
- builds into `.next-e2e/`, so the dev server's `.next/` is untouched.

Every test gets a fresh in-memory `FakeBackend` (`e2e/support/fakeBackend.ts`) that answers Cognito Identity, AppSync, S3 and the REST API through `page.route`. Any other `amazonaws.com` request is aborted and logged as `Unmocked AWS request`. If you see that, the fake is missing a route. Why the backend is faked: `docs/adr/0001-mocked-backend-for-e2e.md`.

- Seed history: `test.use({ seed: { jobs: [makeJob({ id: "j1", ... })] } })`.
- Move a job through the pipeline: `backend.setStatus(NEW_JOB_ID, { status: "COMPLETED", reportReady: true, report })`. Both the processing card and the history list poll `/status`, so drive the state, don't script per-call replies.
- Assert on what the browser sent: `backend.calls`.

`e2e/layout.spec.ts` checks layout by rule, not by pixel: no horizontal scroll, dialogs inside the viewport, no axe WCAG 2.1 A/AA violations. Full-page screenshots are attached to the HTML report (`playwright-report/`, uploaded as a CI artifact) for a human to look at; they never fail a test, because screenshots taken under WSL and in CI never match pixel-for-pixel.

### Running locally

```sh
pnpm exec playwright install chromium webkit
pnpm test:e2e --project=desktop --project=android
```

WebKit (`--project=iphone`) needs system libraries: `sudo pnpm exec playwright install-deps webkit`. Without them, rely on CI for the iPhone project.

`pnpm exec playwright test --ui` opens the interactive runner; `pnpm exec playwright show-report` opens the last report with screenshots.
