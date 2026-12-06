import { openApp, AUDIO_FILE, expect, test } from "./support/fixtures";
import { NEW_JOB_ID } from "./support/fakeBackend";
import type { Page } from "@playwright/test";

// Next.js also renders an empty role="alert" route announcer
const errorAlert = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

test("shows an error when the audio upload is refused", async ({ page, backend }) => {
  backend.failUpload = true;
  await openApp(page);

  await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);

  await expect(errorAlert(page)).toBeVisible();
  expect(backend.calls.some((c) => c.path === "/transcribe")).toBe(false);
  // The drop zone is usable again
  await expect(page.getByText("Nhấn vào đây để chọn tệp ghi âm")).toBeVisible();
});

test("shows an error when transcription cannot start", async ({ page, backend }) => {
  backend.failTranscribe = true;
  await openApp(page);

  await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);

  await expect(errorAlert(page)).toHaveText("Không thể bắt đầu chuyển đổi. Vui lòng thử lại.");
});

for (const [name, errorMessage] of [
  ["transcription fails", "Chuyển đổi giọng nói thất bại."],
  ["report generation times out", "Quá thời gian tạo biên bản. Vui lòng thử lại."],
]) {
  test(`marks the meeting as failed and offers a retry when ${name}`, async ({ page, backend }) => {
    backend.setStatus(NEW_JOB_ID, { status: "FAILED", errorMessage });
    await openApp(page);

    await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);

    const row = page.getByRole("listitem").filter({ hasText: "Cuộc họp" });
    await expect(row.getByText("Lỗi", { exact: true })).toBeVisible();
    await row.getByRole("button", { name: "Tạo lại biên bản" }).click();
    await expect.poll(() => backend.calls.some((c) => c.path === "/process")).toBe(true);
  });
}
