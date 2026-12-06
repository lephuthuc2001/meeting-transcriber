import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import {
  GetTranscriptionJobCommand,
  TranscribeClient,
} from "@aws-sdk/client-transcribe";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import type { MeetingJobRow } from "../shared/meetingJob";
import { awsError, callApi, s3Body } from "../__tests__/helpers";
import { handler } from "./handler";

const transcribe = mockClient(TranscribeClient);
const s3 = mockClient(S3Client);
const ddb = mockClient(DynamoDBDocumentClient);

const NOW = new Date("2026-12-06T10:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();

function given({
  transcribeStatus,
  failureReason,
  row,
  report,
  reportTitle,
}: {
  transcribeStatus?: "IN_PROGRESS" | "COMPLETED" | "FAILED";
  failureReason?: string;
  row?: MeetingJobRow;
  report?: string;
  reportTitle?: string;
}) {
  if (transcribeStatus) {
    transcribe.on(GetTranscriptionJobCommand).resolves({
      TranscriptionJob: {
        TranscriptionJobStatus: transcribeStatus,
        FailureReason: failureReason,
      },
    });
  } else {
    // Transcribe deletes jobs after 90 days
    transcribe.on(GetTranscriptionJobCommand).rejects(awsError("BadRequestException"));
  }
  ddb.on(GetCommand).resolves({ Item: row });
  s3.on(GetObjectCommand).rejects(awsError("NoSuchKey"));
  if (report) {
    s3.on(GetObjectCommand, { Key: "reports/job-1.txt" }).resolves({
      Body: s3Body(report),
      Metadata: reportTitle ? { title: encodeURIComponent(reportTitle) } : {},
    });
  }
}

const status = () => callApi(handler, { httpMethod: "GET", query: { jobId: "job-1" } });
const statusWrites = () =>
  ddb
    .commandCalls(UpdateCommand)
    .map((c) => c.args[0].input.ExpressionAttributeValues?.[":status"]);

beforeEach(() => {
  transcribe.reset();
  s3.reset();
  ddb.reset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("check-status", () => {
  it("rejects a request without jobId", async () => {
    const res = await callApi(handler, { httpMethod: "GET" });
    expect(res.statusCode).toBe(400);
  });

  it("reports a running transcription without touching the row", async () => {
    given({ transcribeStatus: "IN_PROGRESS", row: { id: "job-1", status: "TRANSCRIBING" } });

    const res = await status();

    expect(res.body).toMatchObject({ status: "IN_PROGRESS", reportReady: false });
    expect(statusWrites()).toEqual([]);
  });

  it("marks the row FAILED when Transcribe failed", async () => {
    given({
      transcribeStatus: "FAILED",
      failureReason: "Unsupported media",
      row: { id: "job-1", status: "TRANSCRIBING" },
    });

    const res = await status();

    expect(res.body).toMatchObject({ status: "FAILED", errorMessage: "Unsupported media" });
    expect(statusWrites()).toEqual(["FAILED"]);
  });

  it("returns the report and completes a row whose tab was closed", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "PROCESSING", updatedAt: minutesAgo(30), autoTitle: true },
      report: "NGHỊ QUYẾT",
      reportTitle: "Họp tháng 9",
    });

    const res = await status();

    expect(res.body).toMatchObject({
      status: "COMPLETED",
      reportReady: true,
      report: "NGHỊ QUYẾT",
      title: "Họp tháng 9",
    });
    expect(statusWrites()).toEqual(["COMPLETED", undefined]);
  });

  it("leaves a fresh PROCESSING row alone while a regenerate is in flight", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "PROCESSING", updatedAt: minutesAgo(2) },
      report: "old report",
    });

    await status();

    expect(statusWrites()).toEqual([]);
  });

  it("never returns the AI title for a meeting the user named", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "COMPLETED", autoTitle: false },
      report: "NGHỊ QUYẾT",
      reportTitle: "AI title",
    });

    const res = await status();

    expect(res.body.title).toBeUndefined();
  });

  it("still finds the report after Transcribe has expired the job", async () => {
    given({ row: { id: "job-1", status: "COMPLETED" }, report: "NGHỊ QUYẾT" });

    const res = await status();

    expect(res.body).toMatchObject({ status: "COMPLETED", reportReady: true });
  });

  it("keeps reporting PROCESSING while the worker is within its timeout", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "PROCESSING", updatedAt: minutesAgo(5) },
    });

    const res = await status();

    expect(res.body).toMatchObject({ status: "PROCESSING", reportReady: false });
  });

  it("fails a PROCESSING row once the worker must have been killed", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "PROCESSING", updatedAt: minutesAgo(21) },
    });

    const res = await status();

    expect(res.body).toMatchObject({
      status: "FAILED",
      errorMessage: "Quá thời gian tạo biên bản. Vui lòng thử lại.",
    });
    expect(statusWrites()).toEqual(["FAILED"]);
  });

  it("surfaces the worker's recorded failure", async () => {
    given({
      transcribeStatus: "COMPLETED",
      row: { id: "job-1", status: "FAILED", errorMessage: "Không thể tạo biên bản." },
    });

    const res = await status();

    expect(res.body).toMatchObject({ status: "FAILED", errorMessage: "Không thể tạo biên bản." });
  });
});
