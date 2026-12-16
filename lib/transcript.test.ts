import { test } from "node:test";
import assert from "node:assert/strict";
import { renderTranscript, type TranscribeOutput } from "./transcript";

// Builds Amazon Transcribe output from [speaker, text] pairs. All content is
// invented; a token made only of punctuation becomes a punctuation item.
function transcribed(...turns: [speaker: string, text: string][]): TranscribeOutput {
  let time = 0;
  const items: NonNullable<TranscribeOutput["results"]["items"]> = [];
  const segments = turns.map(([speaker_label, text]) => {
    const words: { start_time: string; speaker_label: string }[] = [];
    for (const content of text.match(/[.,?!]|[^\s.,?!]+/g) ?? []) {
      if (/^[.,?!]$/.test(content)) {
        items.push({ type: "punctuation", alternatives: [{ content }] });
      } else {
        const start_time = (time++).toFixed(2);
        items.push({ type: "pronunciation", start_time, alternatives: [{ content }] });
        words.push({ start_time, speaker_label });
      }
    }
    return { speaker_label, items: words };
  });
  return { results: { transcripts: [], items, speaker_labels: { segments } } };
}

const meeting = { title: "Cuộc họp 16/12/2026", durationSeconds: 6360 };

/** The speaking turns only, without the header. */
const turnsOf = (output: TranscribeOutput) =>
  renderTranscript(output, meeting).split("\n\n").slice(1);

test("lays out the header and one paragraph per speaking turn", () => {
  const output = transcribed(
    ["spk_1", "Kính thưa các đồng chí, hôm nay chi bộ ta tổ chức sinh hoạt thường kỳ."],
    ["spk_0", "Tôi xin có ý kiến về việc thu đảng phí tháng này."],
    ["spk_1", "Mời đồng chí."]
  );

  assert.equal(
    renderTranscript(output, meeting),
    `Cuộc họp 16/12/2026
Thời lượng: 1 giờ 46 phút
Số người nói: 2

Người nói 1: Kính thưa các đồng chí, hôm nay chi bộ ta tổ chức sinh hoạt thường kỳ.

Người nói 2: Tôi xin có ý kiến về việc thu đảng phí tháng này.

Người nói 1: Mời đồng chí.`
  );
});

test("joins consecutive segments by the same speaker into one turn", () => {
  assert.deepEqual(
    turnsOf(transcribed(["spk_0", "Xin chào."], ["spk_0", "Ta bắt đầu."], ["spk_1", "Vâng."])),
    ["Người nói 1: Xin chào. Ta bắt đầu.", "Người nói 2: Vâng."]
  );
});

test("removes standalone hesitation words in any letter case", () => {
  assert.deepEqual(turnsOf(transcribed(["spk_0", "Tôi ờ nghĩ ỜM là Ừm được."]))[0],
    "Người nói 1: Tôi nghĩ là được.");
});

test("removes hesitation words stored in decomposed Unicode", () => {
  assert.deepEqual(
    turnsOf(transcribed(["spk_0", "Tôi ờ ờm ừm đồng ý".normalize("NFD")])),
    ["Người nói 1: Tôi đồng ý"]
  );
});

test("keeps meaningful small words, repeats and words that only contain a hesitation", () => {
  const text = "Ừ à thì mà tôi tôi bờ mờ ừ";
  assert.deepEqual(turnsOf(transcribed(["spk_0", text])), [`Người nói 1: ${text}`]);
});

for (const [spoken, tidied] of [
  ["Ờ, tôi đồng ý.", "tôi đồng ý."],
  ["Tôi, ờ, đồng ý.", "Tôi, đồng ý."],
  ["Tôi ờ, đồng ý.", "Tôi, đồng ý."],
  ["Xong rồi. Ừm, ta tiếp tục.", "Xong rồi. ta tiếp tục."],
  ["Xong chưa? Ờ. Rồi.", "Xong chưa? Rồi."],
  ["Xong rồi, ờ.", "Xong rồi."],
  ["Xong chưa, ờ, ừm?", "Xong chưa?"],
]) {
  test(`tidies the punctuation left by a hesitation: ${spoken}`, () => {
    assert.deepEqual(turnsOf(transcribed(["spk_0", spoken])), [`Người nói 1: ${tidied}`]);
  });
}

test("drops a turn that becomes empty and does not count its speaker", () => {
  const output = transcribed(
    ["spk_0", "Ờ."],
    ["spk_1", "Đề nghị chi bộ"],
    ["spk_2", "Ừm."],
    ["spk_1", "cho ý kiến."],
    ["spk_3", "Nhất trí."]
  );
  assert.equal(
    renderTranscript(output, meeting),
    `Cuộc họp 16/12/2026
Thời lượng: 1 giờ 46 phút
Số người nói: 2

Người nói 1: Đề nghị chi bộ cho ý kiến.

Người nói 2: Nhất trí.`
  );
});

test("outputs the plain transcript when there are no speaker labels", () => {
  const output: TranscribeOutput = {
    results: {
      transcripts: [{ transcript: "Xin chào, ờ, các đồng chí. Thu 10.000 đồng." }],
      items: [],
    },
  };
  assert.equal(
    renderTranscript(output, meeting),
    `Cuộc họp 16/12/2026
Thời lượng: 1 giờ 46 phút

Xin chào, các đồng chí. Thu 10.000 đồng.`
  );
});

test("gives words before the first labelled one to the first known speaker", () => {
  const output = transcribed(["spk_0", "Xin chào."], ["spk_1", "Vâng."]);
  output.results.speaker_labels!.segments![0].items!.shift();
  assert.deepEqual(turnsOf(output), ["Người nói 1: Xin chào.", "Người nói 2: Vâng."]);
});

for (const durationSeconds of [undefined, null, 0, NaN]) {
  test(`omits the duration line when the duration is ${durationSeconds}`, () => {
    assert.equal(
      renderTranscript(transcribed(["spk_0", "Xin chào."]), { ...meeting, durationSeconds }),
      "Cuộc họp 16/12/2026\nSố người nói: 1\n\nNgười nói 1: Xin chào."
    );
  });
}

for (const [durationSeconds, line] of [
  [45, "45 giây"],
  [59.7, "1 phút"],
  [2700, "45 phút"],
  [3599, "1 giờ"],
  [7200, "2 giờ"],
] as const) {
  test(`shows a duration of ${durationSeconds} seconds as ${line}`, () => {
    const text = renderTranscript(transcribed(["spk_0", "Chào."]), { ...meeting, durationSeconds });
    assert.equal(text.split("\n")[1], `Thời lượng: ${line}`);
  });
}

test("renders nothing when no speech was recognised", () => {
  const empty: TranscribeOutput = { results: { transcripts: [{ transcript: "" }], items: [] } };
  assert.equal(renderTranscript(empty, meeting), "");
  assert.equal(renderTranscript(transcribed(["spk_0", "Ờ, ừm."]), meeting), "");
});
