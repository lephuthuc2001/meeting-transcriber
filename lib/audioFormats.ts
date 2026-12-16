// The recordings the app accepts. Shared by the uploader and the
// start-transcription Lambda so the two can't disagree. The names are also
// Amazon Transcribe's MediaFormat values.
export const AUDIO_FORMATS = ["m4a", "mp3", "wav", "flac"] as const;

export type AudioFormat = (typeof AUDIO_FORMATS)[number];

export function getAudioFormat(fileName: string): AudioFormat | undefined {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase();
  return AUDIO_FORMATS.find((format) => format === extension);
}
