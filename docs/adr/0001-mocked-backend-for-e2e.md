# 1. End-to-end tests run against a fake backend

Date: 2026-12-06. Status: accepted.

## Context

The UI talks to five AWS services: Cognito Identity for guest IAM credentials, AppSync for `MeetingJob` rows, S3 for audio and reports, API Gateway for `/transcribe`, `/status`, `/process`, `/cancel` and `/delete`, and through them Transcribe and Claude. A real run takes minutes, costs money per meeting, and needs AWS credentials, which CI does not have.

## Decision

Playwright runs against a production build wired to a stub `amplify_outputs.json`. Every browser request to those services is answered by an in-memory `FakeBackend` through `page.route` (`e2e/support/fakeBackend.ts`). Unknown AWS requests are aborted so gaps in the fake surface as failures.

The Lambdas are covered separately, by Vitest with mocked AWS SDK clients.

## Consequences

- E2E is fast, deterministic, free, and runs on every PR.
- The fake encodes our understanding of the backend contract. If a Lambda's response shape changes, update the fake in the same change, or the e2e tests will pass against a backend that no longer exists.
- Nothing exercises real IAM policies, S3 CORS, the S3 → worker trigger or Transcribe. If that becomes a problem, add a separate, manually triggered smoke suite against a sandbox rather than pointing this suite at AWS.
- The "Chưa kết nối với máy chủ lưu trữ…" state (no bucket in `amplify_outputs.json`) is decided at build time, so it is not covered: it would need a second build.
