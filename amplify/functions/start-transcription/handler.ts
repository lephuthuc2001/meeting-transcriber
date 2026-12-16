import type { APIGatewayProxyHandler } from "aws-lambda";
import { randomUUID } from "crypto";
import {
  TranscribeClient,
  StartTranscriptionJobCommand,
} from "@aws-sdk/client-transcribe";
import { AUDIO_FORMATS, getAudioFormat } from "../../../lib/audioFormats";
import { createMeetingJob, deleteMeetingJob } from "../shared/meetingJob";

const transcribeClient = new TranscribeClient();
const BUCKET_NAME = process.env.BUCKET_NAME!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};

export const handler: APIGatewayProxyHandler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers: CORS_HEADERS, body: "" };
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const { s3Key, title, fileName, audioDurationSeconds } = body;

    if (!s3Key || !title || !fileName) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Missing required fields: s3Key, title, fileName",
        }),
      };
    }

    // Transcribe reads s3Key, so that is the name that decides the format.
    const mediaFormat = getAudioFormat(s3Key);
    if (!mediaFormat || !getAudioFormat(fileName)) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Unsupported audio format. Supported: ${AUDIO_FORMATS.join(", ")}`,
        }),
      };
    }

    const jobId = randomUUID();

    // Row first, so the history entry exists even if the browser goes away
    // the moment this request returns.
    await createMeetingJob({
      id: jobId,
      title,
      audioKey: s3Key,
      fileName,
      ...(Number.isFinite(audioDurationSeconds) && {
        audioDurationSeconds: Math.round(audioDurationSeconds),
      }),
    });

    try {
      await transcribeClient.send(
        new StartTranscriptionJobCommand({
          TranscriptionJobName: jobId,
          LanguageCode: "vi-VN",
          MediaFormat: mediaFormat,
          Media: {
            MediaFileUri: `s3://${BUCKET_NAME}/${s3Key}`,
          },
          OutputBucketName: BUCKET_NAME,
          OutputKey: `transcripts/${jobId}.json`,
          Settings: {
            ShowSpeakerLabels: true,
            MaxSpeakerLabels: 30,
          },
        })
      );
    } catch (err) {
      await deleteMeetingJob(jobId).catch(() => {});
      throw err;
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ jobId, status: "TRANSCRIBING" }),
    };
  } catch (error) {
    console.error("Error starting transcription:", error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Failed to start transcription",
        details: error instanceof Error ? error.message : String(error),
      }),
    };
  }
};
