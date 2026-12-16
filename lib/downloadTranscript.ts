import { downloadTextFile, toAsciiFileName } from "@/lib/downloadFile";

function buildTranscriptFileName(title: string | null | undefined, date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  // Local date, so it matches the date the history shows
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const name = title ? toAsciiFileName(title) : "";
  return name ? `Ban ghi - ${name} - ${day}.txt` : `Ban ghi cuoc hop - ${day}.txt`;
}

export function downloadTranscript(text: string, title: string | null | undefined, date: Date) {
  downloadTextFile(text, buildTranscriptFileName(title, date), "text/plain;charset=utf-8");
}
