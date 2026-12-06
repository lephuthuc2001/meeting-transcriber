import { openApp, downloadName, expect, test } from "./support/fixtures";
import { makeJob } from "./support/fakeBackend";

const jobs = [
  makeJob({ id: "j1", title: "Sinh hoạt chi bộ tháng 11", createdAt: "2026-11-20T02:00:00.000Z" }),
  makeJob({ id: "j2", title: "Họp chi ủy tháng 10", createdAt: "2026-10-15T02:00:00.000Z" }),
  makeJob({ id: "j3", title: "Họp bất thường", status: "FAILED", createdAt: "2026-10-01T02:00:00.000Z" }),
];

test.use({ seed: { jobs } });

const row = (page: import("@playwright/test").Page, title: string) =>
  page.getByRole("listitem").filter({ hasText: title });

test("lists meetings newest first with their status", async ({ page }) => {
  await openApp(page);

  const titles = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /Đổi tên/ }) });
  await expect(titles).toHaveCount(3);
  await expect(titles.first()).toContainText("Sinh hoạt chi bộ tháng 11");
  await expect(row(page, "Họp bất thường").getByText("Lỗi", { exact: true })).toBeVisible();
});

test("opens a past report", async ({ page }) => {
  await openApp(page);

  await row(page, "Họp chi ủy tháng 10").getByRole("button", { name: "Xem / sửa" }).click();

  const dialog = page.getByRole("dialog", { name: "Biên bản đã sẵn sàng" });
  await expect(dialog.getByText("Họp chi ủy tháng 10")).toBeVisible();
});

test("downloads a past report as Word", async ({ page }) => {
  await openApp(page);

  const downloadPromise = page.waitForEvent("download");
  await row(page, "Sinh hoạt chi bộ tháng 11").getByRole("button", { name: "Tải biên bản (Word)" }).click();

  expect(downloadName(await downloadPromise)).toBe(
    "Nghi quyet - Sinh hoat chi bo thang 11 - 2026-11-20.doc"
  );
});

test("renames a meeting", async ({ page, backend }) => {
  await openApp(page);

  await row(page, "Họp chi ủy tháng 10").getByRole("button", { name: /Đổi tên/ }).click();
  const input = page.getByRole("textbox", { name: "Tên cuộc họp" });
  await input.fill("Họp chi ủy – tổng kết quý IV");
  await input.press("Enter");

  await expect(row(page, "Họp chi ủy – tổng kết quý IV")).toBeVisible();
  await expect.poll(() => backend.jobs.get("j2")).toMatchObject({
    title: "Họp chi ủy – tổng kết quý IV",
    autoTitle: false,
  });
});

test("deletes a meeting after confirmation", async ({ page, backend }) => {
  await openApp(page);

  await row(page, "Họp bất thường").getByRole("button", { name: "Xóa cuộc họp" }).click();
  const confirm = page.getByRole("dialog", { name: "Xóa cuộc họp?" });
  await confirm.getByRole("button", { name: "Xóa", exact: true }).click();

  await expect(page.getByText("Đã xóa cuộc họp")).toBeVisible();
  await expect(row(page, "Họp bất thường")).toHaveCount(0);
  expect(backend.jobs.has("j3")).toBe(false);
});

test("cancelling the delete keeps the meeting", async ({ page, backend }) => {
  await openApp(page);

  await row(page, "Họp bất thường").getByRole("button", { name: "Xóa cuộc họp" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();

  await expect(row(page, "Họp bất thường")).toBeVisible();
  expect(backend.jobs.has("j3")).toBe(true);
});

test("searches by title", async ({ page }) => {
  await openApp(page);

  await page.getByRole("textbox", { name: "Tìm kiếm cuộc họp" }).fill("chi ủy");

  await expect(row(page, "Họp chi ủy tháng 10")).toBeVisible();
  await expect(row(page, "Sinh hoạt chi bộ tháng 11")).toHaveCount(0);
});
