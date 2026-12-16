"use client";

import { useEffect, useState } from "react";
import { downloadData } from "aws-amplify/storage";
import type { Schema } from "@/amplify/data/resource";
import { CheckCircle, Copy, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { downloadTranscript } from "@/lib/downloadTranscript";
import { renderTranscript } from "@/lib/transcript";

export type TranscriptViewerMeeting = Pick<
  Schema["MeetingJob"]["type"],
  "id" | "title" | "audioDurationSeconds" | "createdAt"
>;

interface TranscriptViewerProps {
  meeting: TranscriptViewerMeeting;
  onClose: () => void;
}

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; text: string };

type ActionResult = "copied" | "copyFailed" | "downloaded";

export default function TranscriptViewer({ meeting, onClose }: TranscriptViewerProps) {
  const { id, title, audioDurationSeconds, createdAt } = meeting;
  const [transcript, setTranscript] = useState<LoadState>({ status: "loading" });
  const [result, setResult] = useState<ActionResult | null>(null);

  useEffect(() => {
    let ignore = false;
    setTranscript({ status: "loading" });
    setResult(null);
    const load = async () => {
      try {
        const { body } = await downloadData({ path: `transcripts/${id}.json` }).result;
        const output = JSON.parse(await body.text());
        const text = renderTranscript(output, {
          title,
          durationSeconds: audioDurationSeconds,
        });
        if (!ignore) setTranscript({ status: "ready", text });
      } catch (err) {
        console.error("Lỗi khi tải bản ghi:", err);
        if (!ignore) setTranscript({ status: "error" });
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [id, title, audioDurationSeconds]);

  const handleCopy = async (text: string) => {
    setResult(null);
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch (err) {
      console.error("Lỗi khi sao chép bản ghi:", err);
      setResult("copyFailed");
    }
  };

  const handleDownload = (text: string) => {
    downloadTranscript(text, title, new Date(createdAt));
    setResult("downloaded");
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] [&>*]:min-w-0">
        <DialogHeader className="pr-10">
          <DialogTitle className="text-2xl">Bản ghi cuộc họp</DialogTitle>
          <DialogDescription className="line-clamp-2 break-words text-base">
            {title || "Không có tiêu đề"}
          </DialogDescription>
        </DialogHeader>

        {transcript.status === "loading" && (
          <p
            role="status"
            className="flex items-center justify-center gap-3 py-12 text-lg text-muted-foreground"
          >
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
            Đang tải bản ghi...
          </p>
        )}

        {transcript.status === "error" && (
          <p role="alert" className="py-12 text-center text-lg text-destructive">
            Không thể tải bản ghi của cuộc họp này. Vui lòng đóng cửa sổ và thử lại.
          </p>
        )}

        {transcript.status === "ready" && !transcript.text && (
          <p role="status" className="py-12 text-center text-lg">
            Không nhận dạng được lời nói nào trong tệp ghi âm này. Vui lòng nghe lại
            tệp âm thanh để kiểm tra.
          </p>
        )}

        {transcript.status === "ready" && transcript.text && (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-label="Nội dung bản ghi"
              className="overflow-y-auto whitespace-pre-wrap break-words rounded-xl border bg-secondary/30 p-4 text-lg leading-relaxed focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {transcript.text}
            </div>

            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  size="lg"
                  className="h-16 text-lg font-semibold sm:flex-1 [&_svg:not([class*='size-'])]:size-6"
                  onClick={() => handleCopy(transcript.text)}
                >
                  <Copy />
                  Sao chép
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-16 text-lg [&_svg:not([class*='size-'])]:size-6"
                  onClick={() => handleDownload(transcript.text)}
                >
                  <Download />
                  Tải về
                </Button>
              </div>
              {result === "copyFailed" ? (
                <p role="alert" className="text-center text-base text-destructive">
                  Không thể sao chép. Vui lòng nhấn “Tải về” để lưu bản ghi thành tệp.
                </p>
              ) : (
                <p
                  role="status"
                  className="flex min-h-6 items-center justify-center gap-2 text-base text-green-800"
                >
                  {result && <CheckCircle className="size-5 shrink-0" aria-hidden="true" />}
                  {result === "copied" && "Đã sao chép toàn bộ bản ghi."}
                  {result === "downloaded" &&
                    "Đã tải xong. Mở thư mục Tải về (Downloads) để xem tệp."}
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
