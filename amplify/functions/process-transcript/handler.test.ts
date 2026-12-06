import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { awsError, callApi, s3Body } from "../__tests__/helpers";
import { handler } from "./handler";

const s3 = mockClient(S3Client);
const lambda = mockClient(LambdaClient);
const ddb = mockClient(DynamoDBDocumentClient);

beforeEach(() => {
  s3.reset();
  lambda.reset();
  ddb.reset();
  s3.on(GetObjectCommand).resolves({ Body: s3Body("{}") });
});

describe("process-transcript (dispatcher)", () => {
  it("rejects a request without jobId", async () => {
    const res = await callApi(handler, { body: {} });
    expect(res.statusCode).toBe(400);
  });

  it("clears the old report, marks the row PROCESSING, then invokes the worker asynchronously", async () => {
    const order: string[] = [];
    s3.on(DeleteObjectCommand).callsFake(() => order.push("delete report"));
    ddb.on(UpdateCommand).callsFake(() => order.push("set PROCESSING"));
    lambda.on(InvokeCommand).callsFake(() => order.push("invoke worker"));

    const res = await callApi(handler, {
      body: { jobId: "job-1", feedback: "Thêm phần biểu quyết" },
    });

    expect(res.statusCode).toBe(202);
    // Deleting first keeps check-status from flipping the row back to COMPLETED
    expect(order).toEqual(["delete report", "delete report", "set PROCESSING", "invoke worker"]);

    const invoke = lambda.commandCalls(InvokeCommand)[0].args[0].input;
    expect(invoke.InvocationType).toBe("Event");
    expect(JSON.parse(String(invoke.Payload))).toEqual({
      jobId: "job-1",
      feedback: "Thêm phần biểu quyết",
    });
  });

  it("fails without invoking the worker when the transcript is missing", async () => {
    s3.on(GetObjectCommand).rejects(awsError("NoSuchKey"));

    const res = await callApi(handler, { body: { jobId: "job-1" } });

    expect(res.statusCode).toBe(500);
    expect(lambda.calls()).toHaveLength(0);
  });
});
