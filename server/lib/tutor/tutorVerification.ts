// @lat: [[14-ai-agents]]
import type { ChatResult, LlmProvider } from "@/services/ai/types";
import type { JudgeSourceQuestion } from "./tutorJudge";
import { longestSharedWordRun, normalizeWords, VERBATIM_NGRAM_SIZE } from "./tutorVerbatim";

export type VerificationFailureReason =
  | "parse_failed"
  | "too_similar_explanation"
  | "too_similar_source"
  | "llm_error";

export interface VerificationInput {
  descriptor: string;
  checkpointLabel: string;
  topicLabel: string | null;
  sourceQuestions: JudgeSourceQuestion[];
  lastExplanation: string | null;
}

export type VerificationResult =
  | { ok: true; question: string }
  | { ok: false; reason: VerificationFailureReason };

export const VERIFICATION_QUESTION_MIN_CHARS = 10;
export const VERIFICATION_QUESTION_MAX_CHARS = 800;

export const VERIFICATION_SYSTEM_PROMPT = `Kamu menyusun SATU pertanyaan cek pemahaman untuk murid yang baru saja menjawab benar
sebuah checkpoint dengan bantuan tutor. Pertanyaan ini dijawab murid TANPA bantuan.

Aturan:
- Uji konsep inti yang SAMA dengan deskriptor checkpoint.
- Gunakan kata-kata BERBEDA dan tuntutan BERBEDA dari soal-soal terkait (mis. kasus baru,
  arah sebaliknya, menjelaskan alasan, menerapkan pada situasi lain) — jangan sekadar
  mengulang atau memparafrase soal.
- Pertanyaan TIDAK boleh bisa dijawab dengan menyalin kalimat atau langkah dari penjelasan tutor.
- Tepat satu pertanyaan, ringkas, tanpa petunjuk dan tanpa jawaban.
- Gunakan Bahasa Indonesia.

Balas HANYA JSON: {"question": "..."}`;

export const VERIFICATION_ASK_INTRO =
  "Jawabanmu sudah tepat. Sekarang satu pertanyaan cek, dijawab sendiri tanpa bantuan dariku:";

export function buildVerificationAskMessage(question: string): string {
  return `${VERIFICATION_ASK_INTRO}\n\n${question}`;
}

/**
 * Scope-2 challenge intro. A checkpoint the student already MASTERED at the
 * assessment has no ladder answer to call "already right": this is a no-hint
 * understanding TEST, so the copy must not imply a previous pass, and it says
 * "pertanyaan uji" (not "cek") to match the challenge vocabulary used in the
 * policy/phase instructions.
 */
export const CHALLENGE_ASK_INTRO =
  "Checkpoint ini sudah kamu kuasai di asesmen. Sekarang aku uji pemahamanmu dengan satu pertanyaan, dijawab sendiri tanpa bantuan dariku:";

export function buildChallengeAskMessage(question: string): string {
  return `${CHALLENGE_ASK_INTRO}\n\n${question}`;
}

export function buildVerificationUserMessage(input: VerificationInput): string {
  const lines = [`CHECKPOINT: ${input.checkpointLabel}`];
  if (input.topicLabel) lines.push(`TOPIK: ${input.topicLabel}`);
  lines.push(`DESKRIPTOR (konsep inti):\n${input.descriptor}`);
  const questions = input.sourceQuestions.filter((q) => q.questionPrompt.trim());
  if (questions.length > 0) {
    const rendered = questions
      .map((q, i) => {
        const head = `${i + 1}. ${q.questionPrompt}`;
        return q.answerReference && q.answerReference.trim()
          ? `${head}\n   Acuan jawaban: ${q.answerReference}`
          : head;
      })
      .join("\n");
    lines.push(`SOAL TERKAIT (jangan diulang):\n${rendered}`);
  }
  if (input.lastExplanation && input.lastExplanation.trim()) {
    lines.push(`PENJELASAN TUTOR (jangan bisa disalin untuk menjawab):\n${input.lastExplanation}`);
  }
  return lines.join("\n\n");
}

export function parseVerificationOutput(raw: string): string | null {
  if (!raw) return null;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof obj !== "object" || obj === null) return null;
  const q = (obj as Record<string, unknown>).question;
  if (typeof q !== "string") return null;
  const question = q.trim();
  if (question.length < VERIFICATION_QUESTION_MIN_CHARS || question.length > VERIFICATION_QUESTION_MAX_CHARS) {
    return null;
  }
  return question;
}

function sharesLongRun(a: string, b: string | null | undefined): boolean {
  if (!b || !b.trim()) return false;
  return longestSharedWordRun(normalizeWords(a), normalizeWords(b)) >= VERBATIM_NGRAM_SIZE;
}

export function validateVerificationQuestion(
  question: string,
  input: VerificationInput,
): VerificationFailureReason | null {
  if (sharesLongRun(question, input.lastExplanation)) return "too_similar_explanation";
  if (input.sourceQuestions.some((q) => sharesLongRun(question, q.questionPrompt))) {
    return "too_similar_source";
  }
  return null;
}

export async function generateVerificationQuestion(
  provider: LlmProvider,
  model: string,
  input: VerificationInput,
  opts: { maxTokens?: number; onUsage?: (usage: ChatResult["usage"]) => void } = {},
): Promise<VerificationResult> {
  const userMessage = buildVerificationUserMessage(input);
  const maxTokens = opts.maxTokens ?? 512;
  let reason: VerificationFailureReason = "parse_failed";

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: ChatResult;
    try {
      res = await provider.chat({
        model,
        system: VERIFICATION_SYSTEM_PROMPT,
        messages: [{ role: "user", content: userMessage }],
        webSearch: false,
        maxTokens,
      });
    } catch {
      reason = "llm_error";
      continue;
    }
    opts.onUsage?.(res.usage);
    const question = parseVerificationOutput(res.text ?? "");
    if (!question) {
      reason = "parse_failed";
      continue;
    }
    const rejected = validateVerificationQuestion(question, input);
    if (!rejected) return { ok: true, question };
    reason = rejected;
  }
  return { ok: false, reason };
}
