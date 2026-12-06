import { test as base, expect } from "@playwright/test";
import { FakeBackend, type FakeJob } from "./fakeBackend";

export { expect };

/**
 * Every test gets a fresh fake backend, installed before the page loads.
 * Seed the meeting history with `test.use({ seed: { jobs: [...] } })`.
 */
export const test = base.extend<{ backend: FakeBackend; seed: { jobs: FakeJob[] } }>({
  seed: [{ jobs: [] }, { option: true }],
  backend: [async ({ page, seed }, use) => {
    const backend = await new FakeBackend(seed.jobs).install(page);
    await use(backend);
  }, { auto: true }],
});

/** A tiny file with an accepted extension; the browser can't decode it, so duration is 0. */
export const AUDIO_FILE = {
  name: "hop-chi-bo.m4a",
  mimeType: "audio/mp4",
  buffer: Buffer.from("not really audio"),
};
