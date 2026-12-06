import { afterEach, describe, expect, it, vi } from "vitest";
import { buildResolutionDoc, parseReport } from "./resolutionDoc";
import {
  APPENDIX_REPORT,
  CURRENT_REPORT,
  HEADERLESS_REPORT,
} from "./__fixtures__/reports";

describe("parseReport", () => {
  it("splits a current-format report into header, title, body, recipients and signature", () => {
    const p = parseReport(CURRENT_REPORT);

    expect(p).toMatchObject({
      dangUy: "ĐẢNG ỦY PHƯỜNG CẨM LỆ",
      chiBo: "CHI BỘ KHU DÂN CƯ SỐ 3",
      soNq: "Số 05-NQ/CB",
      diaDanhNgay: "Cẩm Lệ, ngày 04 tháng 4 năm 2026",
      title: "Lãnh đạo thực hiện nhiệm vụ tháng 5/2026",
      noiNhan: ["- Đảng ủy phường,", "- Đảng viên chi bộ,", "- Lưu Chi bộ."],
      signature: ["T/M CHI ỦY", "BÍ THƯ", "Nguyễn Văn Bình"],
      appendix: [],
    });
    expect(p.body.find((l) => l.trim())).toMatch(/^Ngày 04\/4\/2026/);
    expect(p.body.at(-1)).toBe("1. Tổ chức kỷ niệm ngày 19/5.");
  });

  it("treats a header-less report as all body", () => {
    const p = parseReport(HEADERLESS_REPORT);

    expect(p.dangUy).toBe("");
    expect(p.title).toBe("");
    expect(p.body[0]).toBe("I. ĐÁNH GIÁ KẾT QUẢ");
    expect(p.body.at(-1)).toBe("1. Công tác bầu cử");
  });

  it("puts a PHỤ LỤC section in the appendix, not the signature", () => {
    const p = parseReport(APPENDIX_REPORT);

    expect(p.signature).toEqual(["T/M CHI ỦY", "BÍ THƯ", "Lê Văn C"]);
    expect(p.appendix[0]).toBe("PHỤ LỤC: Ý KIẾN PHÁT BIỂU");
    expect(p.appendix).toContain('Đồng chí B: "Tôi cũng đồng ý."');
  });

  it("returns lines after Nơi nhận to the body when no signature follows", () => {
    const p = parseReport("I. ĐÁNH GIÁ\nNơi nhận:\n- Lưu Chi bộ.\nĐoạn kết.");

    expect(p.noiNhan).toEqual(["- Lưu Chi bộ."]);
    expect(p.body).toContain("Đoạn kết.");
  });

  it("does not take a Roman-numeral section as the title", () => {
    const p = parseReport("NGHỊ QUYẾT\n\nI. ĐÁNH GIÁ\n1. Nội dung");

    expect(p.title).toBe("");
    expect(p.body[0]).toBe("I. ĐÁNH GIÁ");
  });
});

describe("buildResolutionDoc", () => {
  afterEach(() => vi.useRealTimers());

  it("renders the header, title and signer from the report", () => {
    const html = buildResolutionDoc(CURRENT_REPORT);

    expect(html).toContain("CHI BỘ KHU DÂN CƯ SỐ 3");
    expect(html).toContain("Số 05-NQ/CB");
    expect(html).toContain("Lãnh đạo thực hiện nhiệm vụ tháng 5/2026");
    expect(html).toContain("Nguyễn Văn Bình");
    expect(html).toContain("Times New Roman");
  });

  it("renders the pipe rows as one bordered table and drops the Markdown separator", () => {
    const html = buildResolutionDoc(CURRENT_REPORT);

    const table = html.match(/<table border=1[\s\S]*?<\/table>/)?.[0] ?? "";
    expect(table.match(/<tr>/g)).toHaveLength(3);
    expect(table).toContain("<b>Họ và tên</b>");
    expect(table).not.toContain("---");
  });

  it("escapes HTML in report text", () => {
    const html = buildResolutionDoc(CURRENT_REPORT);

    expect(html).toContain("Trần Thị &lt;B&gt; &amp; C");
    expect(html).not.toContain("<B>");
  });

  it("uppercases Roman sections, bolds numbered ones and italicises lettered items", () => {
    const html = buildResolutionDoc(CURRENT_REPORT);

    expect(html).toMatch(/<b><span[^>]*>I\. ĐÁNH GIÁ KẾT QUẢ THỰC HIỆN NHIỆM VỤ THÁNG 4<\/span><\/b>/);
    expect(html).toMatch(/<b><span[^>]*>1\. Về công tác chính trị, tư tưởng<\/span><\/b>/);
    expect(html).toMatch(/<i><span[^>]*>a\) Công tác tuyên truyền<\/span><\/i>/);
  });

  it("fills placeholders for a header-less report, dated today", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6));

    const html = buildResolutionDoc(HEADERLESS_REPORT);

    expect(html).toContain("ĐẢNG ỦY PHƯỜNG CẨM LỆ");
    expect(html).toContain("CHI BỘ ……………………");
    expect(html).toContain("Cẩm Lệ, ngày 6 tháng 12 năm 2026");
    expect(html).toContain("Lãnh đạo thực hiện nhiệm vụ tháng ……");
    expect(html).toContain("- Lưu Chi bộ.");
    expect(html).toContain("Chi bộ tặng quà cho đảng viên khó khăn.");
  });

  it("starts the PHỤ LỤC appendix on a new page", () => {
    const html = buildResolutionDoc(APPENDIX_REPORT);

    const pageBreak = html.indexOf("page-break-before:always");
    expect(pageBreak).toBeGreaterThan(-1);
    expect(html.indexOf("PHỤ LỤC: Ý KIẾN PHÁT BIỂU")).toBeGreaterThan(pageBreak);
  });

  it("adds no page break when there is no appendix", () => {
    expect(buildResolutionDoc(CURRENT_REPORT)).not.toContain("page-break-before");
  });
});
