import { downloadTextFile, toAsciiFileName } from "@/lib/downloadFile";
import { buildResolutionDoc } from "@/lib/resolutionDoc";

export function buildReportFileName(title?: string | null, date?: Date) {
  const day = (date ?? new Date()).toISOString().slice(0, 10);
  const name = title ? toAsciiFileName(title) : "";
  return name ? `Nghi quyet - ${name} - ${day}.doc` : `Nghi quyet chi bo - ${day}.doc`;
}

export function downloadReportDoc(report: string, title?: string | null, date?: Date) {
  const wordContent = buildResolutionDoc(report.normalize("NFC"));
  downloadTextFile(wordContent, buildReportFileName(title, date), "application/msword");
}
