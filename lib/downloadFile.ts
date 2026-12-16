// "Họp chi bộ tháng 9" -> "Hop chi bo thang 9": plain ASCII survives every
// OS/browser download path and is easy to spot in the Downloads folder.
export const toAsciiFileName = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

/** Saves the text as a UTF-8 file with a byte order mark, so every editor shows accents. */
export function downloadTextFile(content: string, fileName: string, type: string) {
  const blob = new Blob(["\uFEFF", content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
