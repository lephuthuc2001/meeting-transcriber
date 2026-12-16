import type { APIGatewayProxyHandler } from "aws-lambda";
import {
  TranscribeClient,
  GetTranscriptionJobCommand,
  type TranscriptionJob,
} from "@aws-sdk/client-transcribe";
import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";
import {
  getMeetingJob,
  setMeetingJobStatus,
  type JobStatus,
  type MeetingJobRow,
} from "../shared/meetingJob";

const transcribeClient = new TranscribeClient();
const s3Client = new S3Client();
const BUCKET_NAME = process.env.BUCKET_NAME!;
// start-transcription creates the row just before the Transcribe job, so a
// missing job means nothing until the row is older than this.
const JOB_START_GRACE_MS = 60_000;
// A job may complete between the transcript lookup and the job lookup, so a
// missing transcript means nothing until the job has been complete this long.
const TRANSCRIPT_GRACE_MS = 60_000;
const UPLOAD_AGAIN_MESSAGE =
  "Không tìm thấy bản ghi của cuộc họp này. Vui lòng tải lên lại tệp ghi âm.";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
};

async function objectExists(key: string): Promise<boolean> {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
    return true;
  } catch (err: any) {
    if (err?.name === "NotFound" || err?.name === "NoSuchKey") return false;
    throw err;
  }
}

/** The Transcribe job, or undefined only when Transcribe says it doesn't exist. */
async function getTranscriptionJob(
  jobId: string
): Promise<TranscriptionJob | undefined> {
  try {
    const response = await transcribeClient.send(
      new GetTranscriptionJobCommand({ TranscriptionJobName: jobId })
    );
    return response.TranscriptionJob ?? {};
  } catch (err: any) {
    // Transcribe reports a missing job as a BadRequestException, which it also
    // uses for other invalid requests; only the message tells them apart.
    const missing =
      err?.name === "NotFoundException" ||
      (err?.name === "BadRequestException" &&
        /(couldn't|could not) be found/i.test(err.message));
    if (missing) return undefined;
    throw err;
  }
}

interface Outcome {
  status: JobStatus;
  errorMessage?: string;
}

/** Where a meeting without a stored transcript stands. */
async function getUnfinishedOutcome(
  jobId: string,
  row: MeetingJobRow | undefined
): Promise<Outcome> {
  const job = await getTranscriptionJob(jobId);

  if (job?.TranscriptionJobStatus === "FAILED") {
    return {
      status: "FAILED",
      errorMessage: job.FailureReason || "Chuyển đổi giọng nói thất bại.",
    };
  }

  if (!job) {
    // Transcribe forgets old jobs; the row still knows why the meeting failed.
    if (row?.status === "FAILED" && row.errorMessage) {
      return { status: "FAILED", errorMessage: row.errorMessage };
    }
    const justCreated =
      !!row?.createdAt && Date.now() - Date.parse(row.createdAt) < JOB_START_GRACE_MS;
    if (!justCreated) return { status: "FAILED", errorMessage: UPLOAD_AGAIN_MESSAGE };
  }

  if (job?.TranscriptionJobStatus === "COMPLETED") {
    const justCompleted =
      !!job.CompletionTime &&
      Date.now() - job.CompletionTime.getTime() < TRANSCRIPT_GRACE_MS;
    if (!justCompleted) return { status: "FAILED", errorMessage: UPLOAD_AGAIN_MESSAGE };
  }

  return { status: "TRANSCRIBING" };
}

async function findReportKey(jobId: string): Promise<string | null> {
  for (const key of [`reports/${jobId}.txt`, `reports/${jobId}.html`]) {
    if (await objectExists(key)) return key;
  }
  return null;
}

export const handler: APIGatewayProxyHandler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: "",
    };
  }

  try {
    const jobId = event.queryStringParameters?.jobId;

    if (!jobId) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "Missing required parameter: jobId" }),
      };
    }

    // An AWS error below that isn't a definite "not found" is thrown, so it
    // ends in a 500 with the row unchanged.
    const row = await getMeetingJob(jobId);
    const transcriptReady = await objectExists(`transcripts/${jobId}.json`);
    const { status, errorMessage }: Outcome = transcriptReady
      ? { status: "COMPLETED" }
      : await getUnfinishedOutcome(jobId, row);

    if (
      row &&
      (row.status !== status || (row.errorMessage ?? undefined) !== errorMessage)
    ) {
      await setMeetingJobStatus(jobId, status, {
        errorMessage,
        // An interrupted generation may have stored a report without linking
        // it, or deleted the one still linked.
        ...(transcriptReady && { reportKey: await findReportKey(jobId) }),
      });
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ jobId, status, transcriptReady, errorMessage }),
    };
  } catch (error) {
    console.error("Error checking status:", error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Failed to check transcription status",
        details: error instanceof Error ? error.message : String(error),
      }),
    };
  }
};
