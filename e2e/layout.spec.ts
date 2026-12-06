import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import { openApp, expect, test } from "./support/fixtures";
import { makeJob } from "./support/fakeBackend";

// Layout rules checked on every viewport (desktop, Pixel 7, iPhone 13).
// Screenshots are attached to the HTML report for review; they never fail a
// test (see docs/testing.md).

test.use({
  seed: {
    jobs: [
      makeJob({
        id: "long",
        title:
          "Sinh hoạt chi bộ thường kỳ tháng 11/2026 – tổng kết công tác bầu cử, thu đảng phí và chuẩn bị đại hội chi bộ nhiệm kỳ mới",
        createdAt: "2026-11-20T02:00:00.000Z",
      }),
      makeJob({ id: "failed", title: "Họp bất thường", status: "FAILED", createdAt: "2026-11-02T02:00:00.000Z" }),
      makeJob({ id: "busy", title: "Họp chi ủy tháng 12", status: "PROCESSING", updatedAt: new Date().toISOString() }),
    ],
  },
});

async function snap(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(`${name}-${testInfo.project.name}`, {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow, "page scrolls horizontally").toBeLessThanOrEqual(0);
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary).toEqual([]);
}

test("home page fits the screen and is accessible", async ({ page }, testInfo) => {
  await openApp(page);
  await expect(page.getByText("Họp bất thường")).toBeVisible();

  await expectNoHorizontalScroll(page);
  await expectNoAxeViolations(page);
  await snap(page, testInfo, "home");
});

test("report dialog fits the screen and is accessible", async ({ page }, testInfo) => {
  await openApp(page);
  await page
    .getByRole("listitem")
    .filter({ hasText: "tổng kết công tác bầu cử" })
    .getByRole("button", { name: "Xem / sửa" })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Let the open animation finish before measuring
  await expect(dialog).toHaveAttribute("data-state", "open");
  await page.waitForTimeout(300);

  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  await expect(dialog.getByRole("button", { name: "Tải biên bản (Word)" })).toBeInViewport();

  await expectNoHorizontalScroll(page);
  await expectNoAxeViolations(page);
  await snap(page, testInfo, "report-dialog");
});

test("delete confirmation fits the screen", async ({ page }, testInfo) => {
  await openApp(page);
  await page.getByRole("listitem").filter({ hasText: "Họp bất thường" }).getByRole("button", { name: "Xóa cuộc họp" }).click();
  const dialog = page.getByRole("dialog", { name: "Xóa cuộc họp?" });
  await expect(dialog.getByRole("button", { name: "Xóa", exact: true })).toBeInViewport();

  await expectNoHorizontalScroll(page);
  await snap(page, testInfo, "delete-dialog");
});
