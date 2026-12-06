import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { S3Event } from "aws-lambda";
import { awsError, lambdaContext, s3Body } from "../__tests__/helpers";
import { buildSpeakerTranscript, handler, type TranscribeOutput } from "./handler";

const s3 = mockClient(S3Client);
const ddb = mockClient(DynamoDBDocumentClient);

const TRANSCRIPT: TranscribeOutput = {
  results: {
    transcripts: [{ transcript: "Xin chào. Đồng ý." }],
    items: [
      { type: "pronunciation", start_time: "0.0", alternatives: [{ content: "Xin" }] },
      { type: "pronunciation", start_time: "0.4", alternatives: [{ content: "chào" }] },
      { type: "punctuation", alternatives: [{ content: "." }] },
      { type: "pronunciation", start_time: "1.2", alternatives: [{ content: "Đồng" }] },
      { type: "pronunciation", start_time: "1.5", alternatives: [{ content: "ý" }] },
    ],
    speaker_labels: {
      segments: [
        {
          items: [
            { start_time: "0.0", speaker_label: "spk_0" },
            { start_time: "0.4", speaker_label: "spk_0" },
          ],
        },
        {
          items: [
            { start_time: "1.2", speaker_label: "spk_1" },
            { start_time: "1.5", speaker_label: "spk_1" },
          ],
        },
      ],
    },
  },
};

describe("buildSpeakerTranscript", () => {
  it("starts a new labelled paragraph at each change of speaker", () => {
    // Words are joined with a trailing space, so punctuation lands after one
    // ("chào ."). Claude tidies this up when it writes the report.
    expect(buildSpeakerTranscript(TRANSCRIPT)).toBe("[spk_0]: Xin chào .\n\n[spk_1]: Đồng ý");
  });

  it("falls back to the plain transcript without speaker labels", () => {
    expect(
      buildSpeakerTranscript({ results: { transcripts: [{ transcript: "Xin chào." }] } })
    ).toBe("Xin chào.");
  });

  it("returns an empty string for an empty result", () => {
    expect(buildSpeakerTranscript({})).toBe("");
  });
});

/** A Messages API streaming response that emits `chunks` as text deltas. */
function claudeStream(chunks: string[], stopReason = "end_turn") {
  const events = [
    ...chunks.map((text) => ({
      type: "content_block_delta",
      delta: { type: "text_delta", text },
    })),
    { type: "message_delta", delta: { stop_reason: stopReason } },
  ];
  const sse = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(sse);
  // Split mid-character to exercise multibyte decoding across chunks
  const cut = Math.floor(bytes.length / 2) + 1;
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, cut));
        controller.enqueue(bytes.slice(cut));
        controller.close();
      },
    }),
    { status: 200 }
  );
}

const s3Event = (key: string) =>
  ({ Records: [{ s3: { object: { key } } }] }) as unknown as S3Event;

const statusWrites = () =>
  ddb
    .commandCalls(UpdateCommand)
    .map((c) => c.args[0].input.ExpressionAttributeValues ?? {})
    .filter((v) => ":status" in v)
    .map((v) => v[":status"]);

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  s3.reset();
  ddb.reset();
  s3.on(HeadObjectCommand).rejects(awsError("NotFound"));
  s3.on(GetObjectCommand).resolves({ Body: s3Body(JSON.stringify(TRANSCRIPT)) });
  fetchMock = vi.fn().mockResolvedValue(
    claudeStream(["TIÊU ĐỀ: Họp chi bộ tháng 9\n", "ĐẢNG ỦY PHƯỜNG CẨM LỆ\nNGHỊ QUYẾT\n"])
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("process-transcript-worker", () => {
  it("turns a new transcript into a report, titles the row and completes it", async () => {
    await handler(s3Event("transcripts/job-1.json"), lambdaContext());

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.stream).toBe(true);
    expect(body.messages[0].content).toContain("[spk_0]: Xin chào");

    const put = s3.commandCalls(PutObjectCommand)[0].args[0].input;
    expect(put.Key).toBe("reports/job-1.txt");
    // The TIÊU ĐỀ line is split off so the report starts at ĐẢNG ỦY
    expect(put.Body).toBe("ĐẢNG ỦY PHƯỜNG CẨM LỆ\nNGHỊ QUYẾT\n");
    expect(decodeURIComponent(put.Metadata!.title)).toBe("Họp chi bộ tháng 9");

    const titleUpdate = ddb
      .commandCalls(UpdateCommand)
      .find((c) => c.args[0].input.ConditionExpression === "#autoTitle = :true");
    expect(titleUpdate?.args[0].input.ExpressionAttributeValues?.[":title"]).toBe(
      "Họp chi bộ tháng 9"
    );
    expect(statusWrites()).toEqual(["PROCESSING", "COMPLETED"]);
  });

  it("passes regenerate feedback to Claude", async () => {
    await handler({ jobId: "job-1", feedback: "Ghi rõ số đảng viên" }, lambdaContext());

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content).toContain("Ghi rõ số đảng viên");
  });

  it("skips a duplicate S3 event whose report already exists", async () => {
    s3.on(HeadObjectCommand).resolves({});

    await handler(s3Event("transcripts/job-1.json"), lambdaContext());

    expect(fetchMock).not.toHaveBeenCalled();
    expect(statusWrites()).toEqual([]);
  });

  it("ignores objects outside transcripts/", async () => {
    await handler(s3Event("transcripts/.write_access_check_file.temp"), lambdaContext());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("marks the row FAILED instead of throwing when Claude errors", async () => {
    fetchMock.mockResolvedValue(new Response("overloaded", { status: 529 }));

    await expect(handler({ jobId: "job-1" }, lambdaContext())).resolves.toBeUndefined();

    expect(statusWrites()).toEqual(["PROCESSING", "FAILED"]);
    expect(s3.commandCalls(PutObjectCommand)).toHaveLength(0);
  });
});
