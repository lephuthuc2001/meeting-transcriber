/**
 * Turns the JSON that Amazon Transcribe stored for a meeting into the text the
 * secretary reads, copies and downloads. Rendering happens on open and the
 * JSON is never modified, so a layout change here applies to every meeting.
 */

interface TranscribeItem {
  type: string; // "pronunciation" | "punctuation"
  start_time?: string; // absent on punctuation
  alternatives?: { content?: string }[];
}

/** The parts of Amazon Transcribe's output file that the renderer reads. */
export interface TranscribeOutput {
  results: {
    transcripts?: { transcript?: string }[];
    items?: TranscribeItem[];
    speaker_labels?: {
      segments?: {
        speaker_label?: string;
        items?: { start_time?: string; speaker_label?: string }[];
      }[];
    };
  };
}

export interface TranscriptMeeting {
  title?: string | null;
  durationSeconds?: number | null;
}

interface Token {
  text: string; // NFC, so accents compare and display the same everywhere
  isPunctuation: boolean;
}

interface Turn {
  speaker: string; // "" when the output has no speaker labels
  tokens: Token[];
}

const formatDuration = (seconds: number) => {
  if (Math.round(seconds) < 60) return `${Math.round(seconds)} giây`;
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return [hours && `${hours} giờ`, minutes && `${minutes} phút`].filter(Boolean).join(" ");
};

const joinTokens = (tokens: Token[]) =>
  tokens.reduce(
    (text, token) => text + (text && !token.isPunctuation ? " " : "") + token.text,
    ""
  );

// NFC, like every token
const HESITATIONS = ["ờ", "ờm", "ừm"];

const isHesitation = ({ text, isPunctuation }: Token) =>
  !isPunctuation && HESITATIONS.includes(text.toLowerCase());

/**
 * Drops hesitation words and the punctuation they leave behind: "Tôi, ờ, nghĩ"
 * becomes "Tôi, nghĩ". Where two marks meet, the sentence-ending one wins.
 */
function removeHesitations(tokens: Token[]): Token[] {
  const kept: Token[] = [];
  let afterHesitation = false;
  for (const token of tokens) {
    if (isHesitation(token)) {
      afterHesitation = true;
    } else if (!token.isPunctuation) {
      afterHesitation = false;
      kept.push(token);
    } else if (!afterHesitation) {
      kept.push(token);
    } else if (kept.length > 0) {
      const previous = kept[kept.length - 1];
      if (!previous.isPunctuation) kept.push(token);
      else if (previous.text === "," && token.text !== ",") kept[kept.length - 1] = token;
    }
  }
  return kept;
}

/** Cleans each turn, then rejoins turns that only an emptied turn separated. */
function cleanTurns(turns: Turn[]): Turn[] {
  const cleaned: Turn[] = [];
  for (const { speaker, tokens } of turns) {
    const kept = removeHesitations(tokens);
    if (kept.every((token) => token.isPunctuation)) continue;
    const previous = cleaned[cleaned.length - 1];
    if (previous?.speaker === speaker) previous.tokens.push(...kept);
    else cleaned.push({ speaker, tokens: kept });
  }
  return cleaned;
}

/** Splits plain text into words and the punctuation attached to their end. */
const tokenize = (text: string): Token[] =>
  text
    .normalize("NFC")
    .split(/\s+/)
    .reduce<Token[]>((tokens, chunk) => {
      const word = chunk.replace(/[.,?!;:…]+$/, "");
      const punctuation = chunk.slice(word.length);
      if (word) tokens.push({ text: word, isPunctuation: false });
      if (punctuation) tokens.push({ text: punctuation, isPunctuation: true });
      return tokens;
    }, []);

function readTurns({ results }: TranscribeOutput): Turn[] {
  const speakerAt = new Map<string, string>();
  let firstSpeaker = "";
  for (const segment of results.speaker_labels?.segments ?? []) {
    for (const item of segment.items ?? []) {
      const speaker = item.speaker_label ?? segment.speaker_label;
      if (!item.start_time || !speaker) continue;
      speakerAt.set(item.start_time, speaker);
      firstSpeaker = firstSpeaker || speaker;
    }
  }
  if (!firstSpeaker) {
    const text = results.transcripts?.[0]?.transcript ?? "";
    return [{ speaker: "", tokens: tokenize(text) }];
  }

  const turns: Turn[] = [];
  for (const item of results.items ?? []) {
    const text = item.alternatives?.[0]?.content?.trim().normalize("NFC");
    if (!text) continue;
    const isPunctuation = item.type === "punctuation";
    const current = turns[turns.length - 1];
    // Punctuation and unlabelled words belong to whoever was speaking
    const speaker =
      (!isPunctuation && speakerAt.get(item.start_time ?? "")) ||
      (current?.speaker ?? firstSpeaker);
    if (current?.speaker === speaker) current.tokens.push({ text, isPunctuation });
    else turns.push({ speaker, tokens: [{ text, isPunctuation }] });
  }
  return turns;
}

/** Returns the transcript text, or "" when no speech was recognised. */
export function renderTranscript(output: TranscribeOutput, meeting: TranscriptMeeting): string {
  const turns = cleanTurns(readTurns(output));
  if (turns.length === 0) return "";

  const speakers = turns
    .map((turn) => turn.speaker)
    .filter((speaker, i, all) => speaker && all.indexOf(speaker) === i);
  const { title, durationSeconds } = meeting;

  const header = [
    title?.normalize("NFC") || "Cuộc họp",
    durationSeconds && Number.isFinite(durationSeconds)
      ? `Thời lượng: ${formatDuration(durationSeconds)}`
      : "",
    speakers.length > 0 ? `Số người nói: ${speakers.length}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const paragraphs = turns.map(({ speaker, tokens }) => {
    const label = speaker ? `Người nói ${speakers.indexOf(speaker) + 1}: ` : "";
    return label + joinTokens(tokens);
  });
  return [header, ...paragraphs].join("\n\n");
}
