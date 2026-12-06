import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import {
  DynamoDBDocumentClient,
  PutCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { awsError } from "../__tests__/helpers";
import {
  applyAutoTitle,
  createMeetingJob,
  setMeetingJobStatus,
} from "./meetingJob";

const ddb = mockClient(DynamoDBDocumentClient);

beforeEach(() => ddb.reset());

const lastUpdate = () => ddb.commandCalls(UpdateCommand)[0].args[0].input;

describe("createMeetingJob", () => {
  it("writes a TRANSCRIBING row with the fields AppSync would add", async () => {
    await createMeetingJob({
      id: "job-1",
      title: "Họp chi bộ",
      autoTitle: true,
      audioKey: "audio/a.m4a",
      fileName: "a.m4a",
    });

    const input = ddb.commandCalls(PutCommand)[0].args[0].input;
    expect(input.TableName).toBe("MeetingJob-test");
    expect(input.ConditionExpression).toBe("attribute_not_exists(id)");
    expect(input.Item).toMatchObject({
      __typename: "MeetingJob",
      id: "job-1",
      status: "TRANSCRIBING",
      autoTitle: true,
    });
    expect(input.Item?.createdAt).toBe(input.Item?.updatedAt);
  });
});

describe("setMeetingJobStatus", () => {
  it("clears a stale error message when none is given", async () => {
    await setMeetingJobStatus("job-1", "PROCESSING");

    const input = lastUpdate();
    expect(input.UpdateExpression).toBe(
      "SET #status = :status, #updatedAt = :updatedAt REMOVE #errorMessage"
    );
    expect(input.ExpressionAttributeValues).toMatchObject({ ":status": "PROCESSING" });
    expect(input.ConditionExpression).toBe("attribute_exists(id)");
  });

  it("records the report key on completion", async () => {
    await setMeetingJobStatus("job-1", "COMPLETED", { reportKey: "reports/job-1.txt" });

    const input = lastUpdate();
    expect(input.UpdateExpression).toContain("#reportKey = :reportKey");
    expect(input.ExpressionAttributeValues).toMatchObject({
      ":reportKey": "reports/job-1.txt",
    });
  });

  it("records the error message on failure", async () => {
    await setMeetingJobStatus("job-1", "FAILED", { errorMessage: "Lỗi" });

    const input = lastUpdate();
    expect(input.UpdateExpression).toContain("#errorMessage = :errorMessage");
    expect(input.UpdateExpression).not.toContain("REMOVE");
    expect(input.ExpressionAttributeValues).toMatchObject({ ":errorMessage": "Lỗi" });
  });

  it("does not resurrect a row the user deleted", async () => {
    ddb.on(UpdateCommand).rejects(awsError("ConditionalCheckFailedException"));

    await expect(setMeetingJobStatus("gone", "COMPLETED")).resolves.toBeUndefined();
  });

  it("rethrows other DynamoDB errors", async () => {
    ddb.on(UpdateCommand).rejects(awsError("ProvisionedThroughputExceededException"));

    await expect(setMeetingJobStatus("job-1", "COMPLETED")).rejects.toThrow(
      "ProvisionedThroughputExceededException"
    );
  });
});

describe("applyAutoTitle", () => {
  it("only replaces a placeholder title", async () => {
    await applyAutoTitle("job-1", "Sinh hoạt chi bộ tháng 9");

    const input = lastUpdate();
    expect(input.ConditionExpression).toBe("#autoTitle = :true");
    expect(input.ExpressionAttributeValues).toMatchObject({
      ":title": "Sinh hoạt chi bộ tháng 9",
    });
  });

  it("is a no-op once the user has named the meeting", async () => {
    ddb.on(UpdateCommand).rejects(awsError("ConditionalCheckFailedException"));

    await expect(applyAutoTitle("job-1", "AI title")).resolves.toBeUndefined();
  });
});
