import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["lib/**/*.test.ts", "amplify/**/*.test.ts"],
    environment: "node",
    // Lambdas read these at import time
    env: {
      MEETING_JOB_TABLE_NAME: "MeetingJob-test",
      BUCKET_NAME: "test-bucket",
      ANTHROPIC_API_KEY: "test-key",
    },
    restoreMocks: true,
  },
});
