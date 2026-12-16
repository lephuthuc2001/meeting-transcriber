import { type ClientSchema, a, defineData } from "@aws-amplify/backend";

const schema = a.schema({
  MeetingJob: a
    .model({
      title: a.string().required(),
      // Only on old rows: true when the system chose the title
      autoTitle: a.boolean(),
      status: a.enum([
        "UPLOADING",
        "TRANSCRIBING",
        "PROCESSING", // only on old rows: report generation was running
        "COMPLETED",
        "FAILED",
      ]),
      audioKey: a.string().required(),
      reportKey: a.string(), // only on old rows that have a report
      fileName: a.string().required(),
      errorMessage: a.string(),
      audioDurationSeconds: a.integer(),
    })
    .authorization((allow) => [allow.guest()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "iam",
  },
});
