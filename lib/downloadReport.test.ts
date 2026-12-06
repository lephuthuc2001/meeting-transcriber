import { describe, expect, it } from "vitest";
import { buildReportFileName } from "./downloadReport";

const DATE = new Date("2026-04-04T09:00:00Z");

describe("buildReportFileName", () => {
  it("strips Vietnamese diacritics so the name is plain ASCII", () => {
    expect(buildReportFileName("Họp chi bộ tháng 9 – Đảng phí", DATE)).toBe(
      "Nghi quyet - Hop chi bo thang 9 – Dang phi - 2026-04-04.doc"
    );
  });

  it("replaces characters that are illegal in file names", () => {
    expect(buildReportFileName('a/b:c*d?"e<f>g|h', DATE)).toBe(
      "Nghi quyet - a b c d e f g h - 2026-04-04.doc"
    );
  });

  it("caps the title at 80 characters", () => {
    const name = buildReportFileName("x".repeat(200), DATE);
    expect(name).toBe(`Nghi quyet - ${"x".repeat(80)} - 2026-04-04.doc`);
  });

  it("falls back to a generic name without a title", () => {
    expect(buildReportFileName(null, DATE)).toBe("Nghi quyet chi bo - 2026-04-04.doc");
    expect(buildReportFileName("  ", DATE)).toBe("Nghi quyet chi bo - 2026-04-04.doc");
  });
});
