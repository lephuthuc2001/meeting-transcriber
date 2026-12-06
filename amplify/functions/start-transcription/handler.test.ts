import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import {
  StartTranscriptionJobCommand,
  TranscribeClient,
} from "@aws-sdk/client-transcribe";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { awsError, callApi } from "../__tests__/helpers";
import { handler } from "./handler";

const transcribe = mockClient(TranscribeClient);
const ddb = mockClient(DynamoDBDocumentClient);

beforeEach(() => {
  transcribe.reset();
  ddb.reset();
});

const start = (body: Record<string, unknown>) => callApi(handler, { body });
const VALID = {
  s3Key: "audio/123-hop.m4a",
  title: "Cuộc họp 06/12",
  autoTitle: true,
  fileName: "hop.m4a",
  audioDurationSeconds: 61.6,
};

describe("start-transcription", () => {
  it("rejects a request missing required fields", async () => {
    const res = await start({ s3Key: "audio/x.m4a" });
    expect(res.statusCode).toBe(400);
    expect(ddb.calls()).toHaveLength(0);
  });

  it("creates the history row, then starts a vi-VN job with speaker labels", async () => {
    const res = await start(VALID);

    expect(res.statusCode).toBe(200);
    const { jobId } = res.body;

    const row = ddb.commandCalls(PutCommand)[0].args[0].input.Item;
    expect(row).toMatchObject({
      id: jobId,
      title: "Cuộc họp 06/12",
      autoTitle: true,
      audioDurationSeconds: 62,
    });

    const job = transcribe.commandCalls(StartTranscriptionJobCommand)[0].args[0].input;
    expect(job).toMatchObject({
      TranscriptionJobName: jobId,
      LanguageCode: "vi-VN",
      MediaFormat: "m4a",
      Media: { MediaFileUri: "s3://test-bucket/audio/123-hop.m4a" },
      OutputKey: `transcripts/${jobId}.json`,
      Settings: { ShowSpeakerLabels: true },
    });
  });

  it.each([
    ["a.mp3", "mp3"],
    ["a.WAV", "wav"],
    ["a.flac", "flac"],
    ["a.mp4", "mp4"],
    ["noext", "mp4"],
  ])("maps %s to media format %s", async (fileName, format) => {
    await start({ ...VALID, fileName });
    expect(
      transcribe.commandCalls(StartTranscriptionJobCommand)[0].args[0].input.MediaFormat
    ).toBe(format);
  });

  it("only sets autoTitle for an explicit true", async () => {
    await start({ ...VALID, autoTitle: "yes" });
    expect(ddb.commandCalls(PutCommand)[0].args[0].input.Item?.autoTitle).toBe(false);
  });

  it("removes the row again if Transcribe refuses the job", async () => {
    transcribe.on(StartTranscriptionJobCommand).rejects(awsError("LimitExceededException"));

    const res = await start(VALID);

    expect(res.statusCode).toBe(500);
    expect(ddb.commandCalls(DeleteCommand)).toHaveLength(1);
  });
});
