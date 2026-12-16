import { downloadTextFile, toAsciiFileName, toFileNameDate } from "@/lib/downloadFile";

function buildTranscriptFileName(title: string | null | undefined, date: Date) {
  const day = toFileNameDate(date);
  const name = title ? toAsciiFileName(title) : "";
  return name ? `Ban ghi - ${name} - ${day}.txt` : `Ban ghi cuoc hop - ${day}.txt`;
}

export function downloadTranscript(text: string, title: string | null | undefined, date: Date) {
  downloadTextFile(text, buildTranscriptFileName(title, date), "text/plain;charset=utf-8");
}
