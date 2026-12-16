"use client";

import { useEffect, useState } from "react";
import { generateClient } from "aws-amplify/data";
import type { Schema } from "@/amplify/data/resource";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import outputs from "@/amplify_outputs.json";

const apiUrl = (outputs as any).custom?.apiUrl;
const client = generateClient<Schema>({ authMode: "iam" });

interface ProcessingStatusProps {
  jobId: string;
  audioKey: string;
  audioDurationSeconds: number;
  onComplete: (meeting: Schema["MeetingJob"]["type"]) => void;
  onError: (error: string) => void;
  onCancel: () => void;
}

const formatTime = (seconds: number) => {
  if (seconds < 60) return `${seconds} giây`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m} phút ${s} giây` : `${m} phút`;
};

export default function ProcessingStatus({
  jobId,
  audioKey,
  audioDurationSeconds,
  onComplete,
  onError,
  onCancel,
}: ProcessingStatusProps) {
  const [elapsed, setElapsed] = useState(0);
  const [cancelling, setCancelling] = useState(false);

  const handleCancel = async () => {
    if (!confirm("Bạn có chắc muốn hủy quá trình chuyển đổi không?")) return;
    setCancelling(true);
    try {
      await fetch(`${apiUrl}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, audioKey }),
      });
      await client.models.MeetingJob.delete({ id: jobId });
    } catch {
      // Best-effort cleanup — proceed regardless
    }
    onCancel();
  };

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Cancelling deletes the Transcribe job, which would read as a failure
    if (cancelling) return;
    let ignore = false;

    const poll = async () => {
      try {
        const res = await fetch(`${apiUrl}/status?jobId=${jobId}`);
        if (!res.ok) throw new Error("Không thể kiểm tra trạng thái.");
        const data = await res.json();

        // check-status owns the MeetingJob status; this loop only reflects it.
        if (data.status === "FAILED") {
          if (ignore) return;
          onError(data.errorMessage || "Đã xảy ra lỗi không xác định.");
        } else if (data.transcriptReady) {
          // Read the row now: the meeting may have been renamed meanwhile
          const { data: meeting } = await client.models.MeetingJob.get({ id: jobId });
          if (!meeting) throw new Error("Không thể tải thông tin cuộc họp.");
          if (ignore) return;
          onComplete(meeting);
        }
      } catch {
        // Silently continue polling on transient errors
      }
    };

    poll();
    const intervalId = setInterval(poll, 5000);

    return () => {
      ignore = true;
      clearInterval(intervalId);
    };
  }, [jobId, cancelling, onComplete, onError]);

  const transcribeProgress =
    audioDurationSeconds > 0
      ? Math.min(Math.round((elapsed / audioDurationSeconds) * 100), 95)
      : null;

  const remaining =
    audioDurationSeconds > 0 ? Math.max(audioDurationSeconds - elapsed, 0) : null;

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardContent className="flex flex-col items-center gap-4 py-8">
        <div className="w-full space-y-2">
          <div className="flex justify-between text-sm text-muted-foreground">
            <span className="text-base font-medium text-foreground">
              Đang chuyển đổi giọng nói thành văn bản...
            </span>
            {transcribeProgress !== null && <span>{transcribeProgress}%</span>}
          </div>
          <div className="w-full bg-muted rounded-full h-3">
            {transcribeProgress !== null ? (
              <div
                className="bg-primary h-3 rounded-full transition-all duration-1000"
                style={{ width: `${transcribeProgress}%` }}
              />
            ) : (
              <div className="bg-primary h-3 rounded-full animate-pulse w-3/4" />
            )}
          </div>
          {remaining !== null && (
            <p className="text-base text-muted-foreground text-right">
              Còn khoảng {formatTime(remaining)}
            </p>
          )}
          <div className="flex justify-center pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCancel}
              disabled={cancelling}
            >
              {cancelling ? "Đang hủy..." : "Hủy"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
