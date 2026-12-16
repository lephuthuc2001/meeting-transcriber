import { downloadTextFile, toAsciiFileName, toFileNameDate } from "@/lib/downloadFile";
import { buildResolutionDoc } from "@/lib/resolutionDoc";

export function buildReportFileName(title?: string | null, date?: Date) {
  const day = toFileNameDate(date ?? new Date());
  const name = title ? toAsciiFileName(title) : "";
  return name ? `Nghi quyet - ${name} - ${day}.doc` : `Nghi quyet chi bo - ${day}.doc`;
}

export function downloadReportDoc(report: string, title?: string | null, date?: Date) {
  const wordContent = buildResolutionDoc(report.normalize("NFC"));
  downloadTextFile(wordContent, buildReportFileName(title, date), "application/msword");
}
