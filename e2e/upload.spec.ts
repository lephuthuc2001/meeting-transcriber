import { openApp, AUDIO_FILE, downloadName, expect, test } from "./support/fixtures";
import { NEW_JOB_ID, REPORT_TEXT } from "./support/fakeBackend";

test("upload → transcribe → generate → download the Word report", async ({ page, backend }) => {
  await openApp(page);

  await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);

  await expect(page.getByText("Đang chuyển đổi giọng nói thành văn bản...")).toBeVisible();
  const transcribe = backend.calls.find((c) => c.path === "/transcribe");
  expect(transcribe?.body).toMatchObject({ fileName: "hop-chi-bo.m4a", autoTitle: true });

  // Transcript ready, report still being written
  backend.setStatus(NEW_JOB_ID, { status: "COMPLETED" });
  await expect(page.getByText("Đang tạo biên bản cuộc họp...")).toBeVisible();

  backend.setStatus(NEW_JOB_ID, {
    status: "COMPLETED",
    reportReady: true,
    report: REPORT_TEXT,
    title: "Sinh hoạt chi bộ tháng 4/2026",
  });
  const dialog = page.getByRole("dialog", { name: "Biên bản đã sẵn sàng" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Sinh hoạt chi bộ tháng 4/2026")).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Tải biên bản (Word)" }).click();
  const download = await downloadPromise;

  expect(downloadName(download)).toMatch(
    /^Nghi quyet - Sinh hoat chi bo thang 4 2026 - \d{4}-\d{2}-\d{2}\.doc$/
  );
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  const doc = Buffer.concat(chunks).toString("utf8");
  expect(doc).toContain("CHI BỘ KHU DÂN CƯ SỐ 3");
  expect(doc).toContain("Lãnh đạo thực hiện nhiệm vụ tháng 5/2026");
  await expect(dialog.getByRole("status")).toContainText("Đã tải xong");

  // Closing the dialog leaves the finished meeting in the history
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const history = page.getByRole("listitem").filter({ hasText: "Sinh hoạt chi bộ tháng 4/2026" });
  await expect(history.getByText("Hoàn tất")).toBeVisible();
  expect(backend.jobs.get(NEW_JOB_ID)?.status).toBe("COMPLETED");
});

test("cancel a meeting while it is being transcribed", async ({ page, backend }) => {
  await openApp(page);
  await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);
  await expect(page.getByText("Đang chuyển đổi giọng nói thành văn bản...")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Hủy", exact: true }).click();

  await expect(page.getByText("Đang chuyển đổi giọng nói thành văn bản...")).toBeHidden();
  expect(backend.calls.some((c) => c.method === "POST" && c.path === "/cancel")).toBe(true);
  await expect(page.getByText("Chưa có cuộc họp nào")).toBeVisible();
});

test("keeps processing when the user declines to cancel", async ({ page, backend }) => {
  await openApp(page);
  await page.locator('input[type="file"]').setInputFiles(AUDIO_FILE);

  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Hủy", exact: true }).click();

  await expect(page.getByText("Đang chuyển đổi giọng nói thành văn bản...")).toBeVisible();
  expect(backend.calls.some((c) => c.path === "/cancel")).toBe(false);
});
