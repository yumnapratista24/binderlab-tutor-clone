// @lat: [[14-ai-agents]]
import {
  buildChallengeAskMessage,
  buildVerificationAskMessage,
  buildVerificationUserMessage,
  generateVerificationQuestion,
  parseVerificationOutput,
  validateVerificationQuestion,
  VERIFICATION_SYSTEM_PROMPT,
  type VerificationInput,
} from "@/lib/tutor/tutorVerification";

const EXPLANATION =
  "Enkapsulasi berarti data disembunyikan di dalam kelas dan hanya bisa diakses lewat method publik yang disediakan.";
const SOURCE = "Jelaskan apa yang dimaksud dengan enkapsulasi pada pemrograman berorientasi objek beserta contohnya.";

const input: VerificationInput = {
  descriptor: "membedakan enkapsulasi dan abstraksi",
  checkpointLabel: "Enkapsulasi",
  topicLabel: "Konsep OOP",
  sourceQuestions: [{ questionPrompt: SOURCE, answerReference: "menyembunyikan data" }],
  lastExplanation: EXPLANATION,
};

const GOOD = "Sebuah kelas Rekening membiarkan saldo diubah langsung dari luar. Masalah apa yang muncul dan bagaimana kamu memperbaikinya?";

function providerReturning(...results: Array<string | Error>) {
  const chat = vi.fn();
  for (const r of results) {
    if (r instanceof Error) chat.mockRejectedValueOnce(r);
    else chat.mockResolvedValueOnce({ text: r, usage: { inputTokens: 10, outputTokens: 5 } });
  }
  return { provider: { chat } as never, chat };
}

describe("buildVerificationUserMessage", () => {
  it("carries the descriptor, labels, source questions and the tutor explanation", () => {
    const msg = buildVerificationUserMessage(input);
    expect(msg).toContain("CHECKPOINT: Enkapsulasi");
    expect(msg).toContain("TOPIK: Konsep OOP");
    expect(msg).toContain("membedakan enkapsulasi dan abstraksi");
    expect(msg).toContain(SOURCE);
    expect(msg).toContain("Acuan jawaban: menyembunyikan data");
    expect(msg).toContain(EXPLANATION);
  });

  it("omits the optional sections when absent", () => {
    const msg = buildVerificationUserMessage({ ...input, topicLabel: null, sourceQuestions: [], lastExplanation: null });
    expect(msg).not.toContain("TOPIK");
    expect(msg).not.toContain("SOAL TERKAIT");
    expect(msg).not.toContain("PENJELASAN TUTOR");
  });
});

describe("parseVerificationOutput", () => {
  it("extracts the question from JSON, tolerating fences and prose", () => {
    expect(parseVerificationOutput(`Berikut:\n\`\`\`json\n{"question": "  ${GOOD}  "}\n\`\`\``)).toBe(GOOD);
  });

  it.each([
    ["empty", ""],
    ["no json", "tidak ada"],
    ["broken json", '{"question": '],
    ["wrong type", '{"question": 3}'],
    ["blank", '{"question": "   "}'],
    ["too short", '{"question": "Kenapa?"}'],
    ["too long", JSON.stringify({ question: "a".repeat(801) })],
  ])("%s → null", (_label, raw) => {
    expect(parseVerificationOutput(raw)).toBeNull();
  });
});

describe("validateVerificationQuestion", () => {
  it("accepts a question with fresh wording", () => {
    expect(validateVerificationQuestion(GOOD, input)).toBeNull();
  });

  it("rejects a question that reuses a long run of the tutor explanation", () => {
    expect(
      validateVerificationQuestion(`Benarkah bahwa data disembunyikan di dalam kelas dan hanya bisa diakses lewat method publik?`, input),
    ).toBe("too_similar_explanation");
  });

  it("rejects a question that reuses a long run of a source question", () => {
    expect(
      validateVerificationQuestion(`Coba jelaskan apa yang dimaksud dengan enkapsulasi pada pemrograman berorientasi objek.`, input),
    ).toBe("too_similar_source");
  });
});

describe("generateVerificationQuestion", () => {
  it("makes one fresh single-message call and returns the question", async () => {
    const { provider, chat } = providerReturning(JSON.stringify({ question: GOOD }));
    const seen: unknown[] = [];
    const r = await generateVerificationQuestion(provider, "claude-haiku-4-5", input, {
      maxTokens: 256,
      onUsage: (u) => seen.push(u),
    });
    expect(r).toEqual({ ok: true, question: GOOD });
    expect(chat).toHaveBeenCalledTimes(1);
    const arg = chat.mock.calls[0][0];
    expect(arg).toMatchObject({ model: "claude-haiku-4-5", system: VERIFICATION_SYSTEM_PROMPT, webSearch: false, maxTokens: 256 });
    expect(arg.messages).toHaveLength(1);
    expect(seen).toEqual([{ inputTokens: 10, outputTokens: 5 }]);
  });

  it("retries once after an unparseable output", async () => {
    const { provider, chat } = providerReturning("garbage", JSON.stringify({ question: GOOD }));
    expect(await generateVerificationQuestion(provider, "m", input)).toEqual({ ok: true, question: GOOD });
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("retries once after a too-similar question, then succeeds", async () => {
    const { provider } = providerReturning(JSON.stringify({ question: SOURCE }), JSON.stringify({ question: GOOD }));
    expect(await generateVerificationQuestion(provider, "m", input)).toEqual({ ok: true, question: GOOD });
  });

  it.each([
    ["parse_failed", ["nope", "still nope"]],
    ["too_similar_source", ["nope", JSON.stringify({ question: SOURCE })]],
    ["too_similar_explanation", [JSON.stringify({ question: SOURCE }), JSON.stringify({ question: `Apakah ${EXPLANATION}` })]],
    ["llm_error", [new Error("boom"), new Error("boom")]],
  ] as Array<[string, Array<string | Error>]>)("gives up after the retry with reason %s", async (reason, results) => {
    const { provider, chat } = providerReturning(...results);
    expect(await generateVerificationQuestion(provider, "m", input)).toEqual({ ok: false, reason });
    expect(chat).toHaveBeenCalledTimes(2);
  });
});

describe("buildVerificationAskMessage", () => {
  it("puts the stored question verbatim after a fixed intro", () => {
    const question = "Jelaskan mengapa banjir bisa terjadi walau hujan sudah berhenti?";
    const message = buildVerificationAskMessage(question);
    expect(message.endsWith(question)).toBe(true);
    expect(message.split("\n\n")).toEqual([expect.any(String), question]);
  });
});

describe("buildChallengeAskMessage (Scope 2)", () => {
  it("uses challenge copy, not the close-loop verify intro", () => {
    const question = "Sebuah antrean kosong di-pop dua kali. Apa yang terjadi dan mengapa?";
    const message = buildChallengeAskMessage(question);
    expect(message.endsWith(question)).toBe(true);
    // The student has NOT answered a ladder question — must not claim they did.
    expect(message).not.toContain("Jawabanmu sudah tepat");
    expect(message).not.toContain("pertanyaan cek");
    // Challenge vocabulary.
    expect(message).toContain("uji pemahamanmu");
    expect(message).toContain("sudah kamu kuasai di asesmen");
  });
});
