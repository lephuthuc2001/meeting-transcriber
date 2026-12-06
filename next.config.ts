import type { NextConfig } from "next";

// Playwright builds against a fake backend (docs/testing.md). E2E=1 swaps in
// the stub outputs and builds into its own folder, so the real
// amplify_outputs.json and the dev server's .next stay untouched.
const e2e = process.env.E2E === "1";

const nextConfig: NextConfig = {
  ...(e2e && {
    distDir: ".next-e2e",
    turbopack: {
      resolveAlias: {
        "@/amplify_outputs.json": "./e2e/fixtures/amplify_outputs.json",
      },
    },
  }),
};

export default nextConfig;
