"use client";

import { useState, useCallback } from "react";
import { FileAudio, Upload, Cog, FileText } from "lucide-react";
import { toast } from "sonner";
import AudioUploader from "./components/AudioUploader";
import ProcessingStatus from "./components/ProcessingStatus";
import TranscriptViewer from "./components/TranscriptViewer";
import JobHistory, { type HistoryJob } from "./components/JobHistory";

export default function Home() {
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [currentAudioKey, setCurrentAudioKey] = useState<string | null>(null);
  const [transcriptMeeting, setTranscriptMeeting] = useState<HistoryJob | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [audioDuration, setAudioDuration] = useState<number>(0);

  const handleTranscriptionStarted = useCallback((jobId: string, audioDurationSeconds: number, audioKey: string) => {
    setCurrentJobId(jobId);
    setCurrentAudioKey(audioKey);
    setAudioDuration(audioDurationSeconds);
    setRefreshKey((prev) => prev + 1);
  }, []);

  const clearCurrentJob = useCallback(() => {
    setCurrentJobId(null);
    setCurrentAudioKey(null);
    setRefreshKey((prev) => prev + 1);
  }, []);

  const handleProcessingComplete = useCallback((meeting: HistoryJob) => {
    setTranscriptMeeting(meeting);
    clearCurrentJob();
  }, [clearCurrentJob]);

  // The reason stays visible on the meeting in the history
  const handleProcessingError = useCallback((error: string) => {
    toast.error(error);
    clearCurrentJob();
  }, [clearCurrentJob]);

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Bỏ qua đến nội dung chính
      </a>

      {/* Header */}
      <header className="bg-primary text-primary-foreground shadow-sm">
        <div className="container mx-auto max-w-5xl px-4 py-5 flex items-center gap-4">
          <div className="flex items-center justify-center size-12 rounded-xl bg-white/15">
            <FileAudio className="size-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Biên Bản Cuộc Họp
            </h1>
            <p className="text-base text-primary-foreground/90">
              Tải lên ghi âm, nhận bản ghi lời nói của từng người
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="main" className="container mx-auto px-4 py-8 space-y-8 max-w-5xl">
        {/* Step guide */}
        <ol className="grid gap-3 sm:grid-cols-3" aria-label="Các bước thực hiện">
          {[
            { icon: Upload, title: "Bước 1", text: "Tải tệp ghi âm lên" },
            { icon: Cog, title: "Bước 2", text: "Chờ chuyển thành văn bản" },
            { icon: FileText, title: "Bước 3", text: "Xem, sao chép hoặc tải bản ghi" },
          ].map(({ icon: Icon, title, text }) => (
            <li
              key={title}
              className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-primary">{title}</span>
                <span className="block text-base">{text}</span>
              </span>
            </li>
          ))}
        </ol>

        {/* Upload Section */}
        <AudioUploader onTranscriptionStarted={handleTranscriptionStarted} />

        {/* Processing Status */}
        {currentJobId && currentAudioKey && (
          <ProcessingStatus
            key={currentJobId}
            jobId={currentJobId}
            audioKey={currentAudioKey}
            audioDurationSeconds={audioDuration}
            onComplete={handleProcessingComplete}
            onError={handleProcessingError}
            onCancel={clearCurrentJob}
          />
        )}

        {/* Job History */}
        <JobHistory
          refreshKey={refreshKey}
          onViewTranscript={setTranscriptMeeting}
        />
      </main>

      {transcriptMeeting && (
        <TranscriptViewer
          meeting={transcriptMeeting}
          onClose={() => setTranscriptMeeting(null)}
        />
      )}
    </div>
  );
}
