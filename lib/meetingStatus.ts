import type { JobStatus } from "@/lib/types";
import outputs from "@/amplify_outputs.json";

const apiUrl = (outputs as any).custom?.apiUrl;

export interface MeetingStatus {
  jobId: string;
  status: JobStatus;
  transcriptReady: boolean;
  errorMessage?: string;
}

/** Asks check-status where a meeting stands. Throws when the check itself fails. */
export async function fetchMeetingStatus(jobId: string): Promise<MeetingStatus> {
  const res = await fetch(`${apiUrl}/status?jobId=${jobId}`);
  if (!res.ok) throw new Error("Không thể kiểm tra trạng thái.");
  return res.json();
}
