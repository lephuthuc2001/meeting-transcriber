import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from "aws-lambda";
import { TranscribeClient } from "@aws-sdk/client-transcribe";
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

// AWS is faked at the client boundary: one bucket, one Transcribe job and one
// MeetingJob row, all invented. An Error in place of a value is thrown.
const aws: {
  objects: Set<string> | Error;
  job:
    | { TranscriptionJobStatus: string; FailureReason?: string; CompletionTime?: Date }
    | Error;
  row: Record<string, unknown> | undefined;
  updateError?: Error;
} = { objects: new Set(), job: new Error(), row: undefined };

const awsError = (name: string, message = name) => Object.assign(new Error(message), { name });
const JOB_GONE = awsError(
  "BadRequestException",
  "The requested job couldn't be found. Check the job name and try your request again."
);
const THROTTLED = awsError("ThrottlingException");

const stub = (client: { prototype: object }, send: (input: any) => unknown) =>
  mock.method(client.prototype as any, "send", async (command: any) => send(command.input));

stub(TranscribeClient, () => {
  if (aws.job instanceof Error) throw aws.job;
  return { TranscriptionJob: aws.job };
});
stub(S3Client, ({ Key }) => {
  if (aws.objects instanceof Error) throw aws.objects;
  if (!aws.objects.has(Key)) throw awsError("NotFound");
  return {};
});
stub(DynamoDBDocumentClient, (input) => {
  if (!input.UpdateExpression) return { Item: aws.row && { ...aws.row } };
  if (aws.updateError) throw aws.updateError;
  if (!aws.row) throw awsError("ConditionalCheckFailedException");
  const [, set, remove] = input.UpdateExpression.match(/^SET (.*?)(?: REMOVE (.*))?$/);
  for (const assignment of set.split(", ")) {
    const [name, value] = assignment.split(" = ");
    aws.row[input.ExpressionAttributeNames[name]] = input.ExpressionAttributeValues[value];
  }
  for (const name of remove?.split(", ") ?? []) {
    delete aws.row[input.ExpressionAttributeNames[name]];
  }
  return {};
});

const { handler } = await import("./handler");

const TRANSCRIPT = "transcripts/job-1.json";
const OLD = "2026-01-05T02:00:00.000Z";

const meeting = (fields: Record<string, unknown>) => ({
  id: "job-1",
  title: "Cuộc họp 05/01/2026",
  createdAt: OLD,
  updatedAt: OLD,
  ...fields,
});

async function getStatus() {
  const event = { httpMethod: "GET", queryStringParameters: { jobId: "job-1" } };
  const result = (await handler(
    event as unknown as APIGatewayProxyEvent,
    {} as Context,
    () => {}
  )) as APIGatewayProxyResult;
  return { statusCode: result.statusCode, body: JSON.parse(result.body) };
}

beforeEach(() => {
  mock.method(console, "error", () => {});
  aws.objects = new Set();
  aws.job = JOB_GONE;
  aws.row = undefined;
  aws.updateError = undefined;
});

for (const status of ["TRANSCRIBING", "PROCESSING", "FAILED"]) {
  test(`a ${status} meeting whose transcript exists becomes COMPLETED without an error`, async () => {
    aws.objects = new Set([TRANSCRIPT]);
    aws.row = meeting({ status, errorMessage: "Không thể tạo biên bản. Vui lòng thử lại." });

    const { statusCode, body } = await getStatus();

    assert.equal(statusCode, 200);
    assert.deepEqual(body, { jobId: "job-1", status: "COMPLETED", transcriptReady: true });
    assert.equal(aws.row.status, "COMPLETED");
    assert.equal("errorMessage" in aws.row, false);
  });
}

test("a failed transcription marks the meeting FAILED with Transcribe's reason", async () => {
  aws.job = { TranscriptionJobStatus: "FAILED", FailureReason: "Invalid sample rate" };
  aws.row = meeting({ status: "TRANSCRIBING" });

  const { body } = await getStatus();

  assert.deepEqual(body, {
    jobId: "job-1",
    status: "FAILED",
    transcriptReady: false,
    errorMessage: "Invalid sample rate",
  });
  assert.equal(aws.row.status, "FAILED");
  assert.equal(aws.row.errorMessage, "Invalid sample rate");
});

test("a meeting whose transcription really failed stays FAILED with its reason", async () => {
  aws.job = { TranscriptionJobStatus: "FAILED", FailureReason: "Invalid sample rate" };
  aws.row = meeting({ status: "FAILED", errorMessage: "Invalid sample rate" });

  await getStatus();

  assert.deepEqual(aws.row, meeting({ status: "FAILED", errorMessage: "Invalid sample rate" }));
});

for (const TranscriptionJobStatus of ["QUEUED", "IN_PROGRESS"]) {
  test(`a ${TranscriptionJobStatus} transcription is TRANSCRIBING`, async () => {
    aws.job = { TranscriptionJobStatus };
    aws.row = meeting({ status: "TRANSCRIBING" });

    const { body } = await getStatus();

    assert.deepEqual(body, { jobId: "job-1", status: "TRANSCRIBING", transcriptReady: false });
    assert.deepEqual(aws.row, meeting({ status: "TRANSCRIBING" }));
  });
}

test("a FAILED meeting whose transcription is still running goes back to TRANSCRIBING", async () => {
  aws.job = { TranscriptionJobStatus: "IN_PROGRESS" };
  aws.row = meeting({ status: "FAILED", errorMessage: "Lỗi cũ" });

  await getStatus();

  assert.equal(aws.row.status, "TRANSCRIBING");
  assert.equal("errorMessage" in aws.row, false);
});

for (const gone of [JOB_GONE, awsError("NotFoundException")]) {
  for (const status of ["TRANSCRIBING", "PROCESSING", "FAILED"]) {
    test(`a ${status} meeting with no transcript and no job (${gone.name}) asks for a new upload`, async () => {
      aws.job = gone;
      aws.row = meeting({ status });

      const { body } = await getStatus();

      assert.equal(body.status, "FAILED");
      assert.equal(body.transcriptReady, false);
      assert.match(body.errorMessage, /tải lên lại/);
      assert.equal(aws.row.status, "FAILED");
      assert.equal(aws.row.errorMessage, body.errorMessage);
    });
  }
}

test("a failed meeting keeps its reason after Transcribe has forgotten the job", async () => {
  const row = meeting({ status: "FAILED", errorMessage: "Invalid sample rate" });
  aws.row = { ...row };

  const { body } = await getStatus();

  assert.deepEqual(body, {
    jobId: "job-1",
    status: "FAILED",
    transcriptReady: false,
    errorMessage: "Invalid sample rate",
  });
  assert.deepEqual(aws.row, row);
});

test("a transcription that has only just completed may still be storing its transcript", async () => {
  aws.job = { TranscriptionJobStatus: "COMPLETED", CompletionTime: new Date() };
  aws.row = meeting({ status: "TRANSCRIBING" });

  const { body } = await getStatus();

  assert.equal(body.status, "TRANSCRIBING");
  assert.deepEqual(aws.row, meeting({ status: "TRANSCRIBING" }));
});

test("a transcription completed long ago without a transcript asks for a new upload", async () => {
  aws.job = { TranscriptionJobStatus: "COMPLETED", CompletionTime: new Date(OLD) };
  aws.row = meeting({ status: "TRANSCRIBING" });

  const { body } = await getStatus();

  assert.equal(body.status, "FAILED");
  assert.equal(body.transcriptReady, false);
  assert.match(body.errorMessage, /tải lên lại/);
  assert.equal(aws.row.status, "FAILED");
  assert.equal(aws.row.errorMessage, body.errorMessage);
});

test("a meeting just created, whose job has not started yet, is not called missing", async () => {
  const row = meeting({ status: "TRANSCRIBING", createdAt: new Date().toISOString() });
  aws.row = { ...row };

  const { body } = await getStatus();

  assert.equal(body.status, "TRANSCRIBING");
  assert.deepEqual(aws.row, row);
});

test("a temporary Transcribe, storage or database error leaves the meeting unchanged", async (t) => {
  const row = meeting({ status: "PROCESSING" });
  const breakages: Record<string, () => void> = {
    "Transcribe throttles": () => { aws.job = THROTTLED; },
    "Transcribe rejects the request for another reason": () => {
      aws.job = awsError("BadRequestException", "Validation failed");
    },
    "S3 is unavailable": () => { aws.objects = awsError("ServiceUnavailable"); },
    "S3 denies access": () => { aws.objects = awsError("Forbidden"); },
    "the row cannot be updated": () => { aws.updateError = THROTTLED; },
  };
  for (const [name, breakAws] of Object.entries(breakages)) {
    await t.test(name, async () => {
      aws.objects = new Set();
      aws.job = JOB_GONE;
      aws.updateError = undefined;
      aws.row = { ...row };
      breakAws();

      assert.equal((await getStatus()).statusCode, 500);
      assert.deepEqual(aws.row, row);
    });
  }
});

test("a transcript counts even when Transcribe cannot be reached", async () => {
  aws.objects = new Set([TRANSCRIPT]);
  aws.job = THROTTLED;
  aws.row = meeting({ status: "TRANSCRIBING" });

  assert.equal((await getStatus()).body.status, "COMPLETED");
  assert.equal(aws.row.status, "COMPLETED");
});

test("a COMPLETED meeting is left untouched", async () => {
  aws.objects = new Set([TRANSCRIPT]);
  aws.row = meeting({ status: "COMPLETED", reportKey: "reports/job-1.txt" });

  await getStatus();

  assert.deepEqual(aws.row, meeting({ status: "COMPLETED", reportKey: "reports/job-1.txt" }));
});

test("a recovered meeting links to the report that is actually stored", async () => {
  aws.objects = new Set([TRANSCRIPT, "reports/job-1.html"]);
  aws.row = meeting({ status: "PROCESSING" });

  await getStatus();

  assert.equal(aws.row.reportKey, "reports/job-1.html");
});

// Regenerating deleted the old report first, so a failure left the key dangling.
test("a recovered meeting whose report was deleted no longer links to it", async () => {
  aws.objects = new Set([TRANSCRIPT]);
  aws.row = meeting({ status: "FAILED", reportKey: "reports/job-1.txt" });

  await getStatus();

  assert.equal("reportKey" in aws.row, false);
});

test("a deleted meeting is reported but not recreated", async () => {
  aws.objects = new Set([TRANSCRIPT]);

  assert.equal((await getStatus()).body.status, "COMPLETED");
  assert.equal(aws.row, undefined);
});
