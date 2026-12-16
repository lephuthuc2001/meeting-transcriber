# Job pipeline

How a meeting moves from upload to transcript across the Lambdas. Each handler documents its own details; this is the cross-file picture.

1. Browser uploads audio to S3 `audio/…`, calls `POST /transcribe`.
2. `start-transcription` creates the `MeetingJob` row, then starts the Transcribe job.
3. Transcribe writes `transcripts/{jobId}.json`. Nothing is triggered by it.
4. Browser calls `GET /status`; `check-status` is the only place a meeting becomes `COMPLETED`. A stored transcript always means `COMPLETED`, whatever the row says. In-flight meetings are polled; `FAILED` ones are checked once per page load, which recovers meetings that failed only at report generation.

The browser renders the stored JSON as text with `lib/transcript.ts` each time a transcript is opened, so viewing, copying and downloading always match. The JSON is never modified.

New meetings never use `PROCESSING`, `reportKey` or `autoTitle`; they stay in the schema so that rows from before the app became speech to text only can still be read. Their reports stay in `reports/` (see `docs/report.md`).

`check-status` allows two 60-second grace periods before calling something missing: a new row whose Transcribe job does not exist yet, and a completed job whose transcript is not found yet. Both stay `TRANSCRIBING` meanwhile; afterwards the meeting is `FAILED` and asks for a new upload. A row that is already `FAILED` with a reason keeps it once Transcribe has forgotten the job.

When a row changes to `COMPLETED`, `check-status` also repairs its `reportKey`: it links the report actually stored in `reports/`, or removes the key if there is none.

## Invariants

- **Lambdas own the row's status.** Transcription finishes with no browser open and the row catches up at the next `GET /status`; the browser only displays status, renames and deletes. Status writes go through `amplify/functions/shared/meetingJob.ts`.
- **Only a definite "not found" counts as missing.** Any other AWS error in `check-status` returns a 500 and leaves the row unchanged.
- **`amplify/backend.ts` is the single wiring point**: IAM, env vars, table grants and every REST route. A new Lambda or route is registered there.
