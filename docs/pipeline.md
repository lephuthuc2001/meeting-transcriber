# Job pipeline

How a meeting moves from upload to transcript across the Lambdas. Each handler documents its own details; this is the cross-file picture.

1. Browser uploads audio to S3 `audio/…`, calls `POST /transcribe`.
2. `start-transcription` creates the `MeetingJob` row, then starts the Transcribe job.
3. Transcribe writes `transcripts/{jobId}.json`. Nothing is triggered by it.
4. Browser calls `GET /status`; `check-status` is the only place a meeting becomes `COMPLETED`. A stored transcript always means `COMPLETED`, whatever the row says. In-flight meetings are polled; `FAILED` ones are checked once per page load, which recovers meetings that failed only at report generation.

`process-transcript` (`POST /process`) and `process-transcript-worker` are still deployed, but nothing calls them.

## Invariants

- **Lambdas own the row's status.** Transcription finishes with no browser open and the row catches up at the next `GET /status`; the browser only displays status, renames and deletes. Status writes go through `amplify/functions/shared/meetingJob.ts`.
- **Only a definite "not found" counts as missing.** Any other AWS error in `check-status` returns a 500 and leaves the row unchanged.
- **Dispatcher and worker stay separate functions.** Generation runs for minutes, far past API Gateway's 29s limit, so `process-transcript` only dispatches the worker asynchronously and returns `202`. Merging them reintroduces the timeout that commit `6c7edaa` fixed.
- **`amplify/backend.ts` is the single wiring point**: IAM, env vars, table grants and every REST route. A new Lambda or route is registered there.
