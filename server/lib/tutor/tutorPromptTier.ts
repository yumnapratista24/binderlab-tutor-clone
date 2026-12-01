// @lat: [[14-ai-agents]]
/**
 * Pure assembly of the tutoring prompt tiers (docs §5). Two halves:
 *   - STATIC tiers ({@link buildTutorStaticTiers}) — the versioned policy text +
 *     a one-line class context. These ride in `buildDmSystem`'s cached prefix
 *     (`fixedBefore`), right after the teacher persona, so they never invalidate
 *     the provider cache and are never trimmed.
 *   - the DYNAMIC gap-state block ({@link buildGapStateBlock}) — the current gap,
 *     turn, last verdict, missing elements, and the machine phase line. It
 *     changes every turn, so it rides in the volatile `systemTail`, leaving the
 *     static prefix byte-identical between turns.
 *
 * No Prisma/provider/Flutter — data in, strings out.
 */

import {
  TUTORING_CHALLENGE_ADDENDUM,
  TUTORING_CLOSE_LOOP_ADDENDUM,
  TUTORING_POLICY_V1,
} from "./tutorPolicy";
import {
  activeGap,
  isTerminalStatus,
  nonTerminalGaps,
  type RuntimeGap,
  type TutorRuntimeState,
} from "./tutorStateMachine";

/** Human labels for gap statuses in the offered list (mirrors F3 chips). */
const STATUS_LABELS: Record<string, string> = {
  open: "belum dikerjakan",
  in_progress: "sedang dikerjakan",
  // `passed` = mastered at the assessment, waiting for its challenge question.
  passed: "sudah dikuasai, siap diuji",
  verifying: "sedang divalidasi",
  closed: "selesai",
  exhausted: "butuh dosen",
  skipped: "dilewati",
  disputed: "diajukan ke dosen",
  abandoned: "terbengkalai",
};

/** The machine phase for the tutor's upcoming reply (drives one instruction line). */
export type TutorPhaseKind =
  | "offer_gaps"
  | "probe"
  | "ask_next"
  | "explain_transfer"
  | "contaminated"
  | "closed"
  | "exhausted"
  | "complete"
  | "verify_ask"
  | "verify_passed"
  | "verify_failed_scaffold"
  | "verify_failed_explain"
  // Scope 2 — checkpoint challenge (a checkpoint mastered at the assessment).
  | "challenge_ask"
  | "challenge_passed"
  | "challenge_failed";

/** The single machine-instruction line placed at the end of the gap block. */
export function phaseInstructionText(kind: TutorPhaseKind): string {
  switch (kind) {
    case "offer_gaps":
      return "Fase: belum ada checkpoint aktif. Tawarkan topik yang tersisa (beserta checkpoint di dalamnya) dan ajak murid mulai dari topik teratas lewat balasan biasa.";
    case "probe":
      return "Fase: mulai gap aktif dengan pertanyaan probe giliran 1 (terbuka, tanpa petunjuk isi).";
    case "ask_next":
      return "Fase: jawaban sebelumnya belum lengkap. Sampaikan arah kekurangannya (lihat 'kurang'), lalu ajukan SATU pertanyaan scaffold giliran ini.";
    case "explain_transfer":
      return "Fase: giliran 3. Jelaskan elemen yang kurang secara ringkas, LALU tutup dengan SATU pertanyaan transfer pada kasus/konteks BARU.";
    case "contaminated":
      return "Fase: jawaban murid menyalin penjelasanmu kata demi kata. Katakan dengan hangat bahwa itu kata-katamu dan minta ia menjawab dengan kata-katanya sendiri pada kasus yang kamu tanyakan.";
    case "closed":
      return "Fase: gap ini LOLOS. Sampaikan dengan hangat lalu tawarkan gap berikutnya.";
    case "exhausted":
      return "Fase: gap ini ditutup tanpa lolos. Tutup dengan hangat, sebut bahwa ini akan terlihat oleh dosen, lalu tawarkan gap berikutnya.";
    case "complete":
      return "Fase: semua gap sudah selesai. Tutup sesi dengan rangkuman singkat yang menyemangati.";
    case "verify_ask":
      return "Fase: jawaban murid lolos, sekarang pertanyaan cek pemahaman. Sampaikan dengan hangat bahwa ini satu pertanyaan cek yang dijawab sendiri tanpa bantuan, lalu ajukan 'Pertanyaan cek' di atas PERSIS kata demi kata. Jangan beri petunjuk, contoh, maupun penjelasan apa pun.";
    case "verify_passed":
      return "Fase: jawaban pertanyaan cek LOLOS — gap ini selesai. Sampaikan dengan hangat lalu tawarkan gap berikutnya.";
    case "verify_failed_scaffold":
      return "Fase: jawaban pertanyaan cek belum lolos. Sampaikan dengan hangat bahwa belum, tunjukkan arah kekurangannya (lihat 'kurang'), lalu lanjutkan bimbingan dengan SATU pertanyaan scaffold.";
    case "verify_failed_explain":
      return "Fase: jawaban pertanyaan cek belum lolos. Sampaikan dengan hangat bahwa belum, jelaskan elemen yang kurang secara ringkas, LALU tutup dengan SATU pertanyaan transfer pada kasus/konteks BARU.";
    case "challenge_ask":
      return "Fase: checkpoint ini sudah kamu kuasai pada asesmen, sekarang pertanyaan uji pemahaman. Sampaikan dengan hangat bahwa ini satu pertanyaan uji yang dijawab sendiri tanpa bantuan, lalu ajukan 'Pertanyaan uji' di atas PERSIS kata demi kata. Jangan beri petunjuk, contoh, maupun penjelasan apa pun.";
    case "challenge_passed":
      return "Fase: jawaban pertanyaan uji LOLOS — checkpoint ini selesai. Sampaikan dengan hangat lalu tawarkan checkpoint berikutnya.";
    case "challenge_failed":
      return "Fase: jawaban pertanyaan uji belum lolos. Sampaikan dengan hangat bahwa belum, sebut ini percobaan uji yang tercatat untuk dosen, lalu mulai bimbingan ulang pada checkpoint ini dengan SATU pertanyaan probe giliran 1 (terbuka, tanpa petunjuk isi).";
  }
}

/** One-line class context tier (`# Konteks kelas`), static per thread. */
export function buildClassContextTier(input: {
  classLabel?: string | null;
  assessmentTitle?: string | null;
}): string {
  const lines = ["# Konteks kelas"];
  if (input.classLabel) lines.push(`Kelas: ${input.classLabel}`);
  if (input.assessmentTitle) lines.push(`Asesmen: ${input.assessmentTitle}`);
  if (lines.length === 1) lines.push("Sesi tutoring rubrik.");
  return lines.join("\n");
}

/**
 * The static tutoring tiers, in order: the versioned policy, its optional
 * addenda (close-loop verification, Scope-2 challenge), then the class context.
 * Injected into `buildDmSystem`'s `fixedBefore` after the persona.
 */
export function buildTutorStaticTiers(input: {
  classLabel?: string | null;
  assessmentTitle?: string | null;
  closeLoopQVerification?: boolean;
  challengeEnabled?: boolean;
}): string[] {
  const addenda: string[] = [];
  if (input.closeLoopQVerification) addenda.push(TUTORING_CLOSE_LOOP_ADDENDUM);
  if (input.challengeEnabled) addenda.push(TUTORING_CHALLENGE_ADDENDUM);
  const policy = addenda.length > 0
    ? `${TUTORING_POLICY_V1}\n\n${addenda.join("\n\n")}`
    : TUTORING_POLICY_V1;
  return [policy, buildClassContextTier(input)];
}

function readString(gap: RuntimeGap, key: string): string | null {
  const v = (gap as Record<string, unknown>)[key];
  return typeof v === "string" && v.trim().length > 0 ? v : null;
}

/** The checkpoint's display name (label, falling back to legacy criterion_name / id). */
function checkpointName(gap: RuntimeGap): string {
  return readString(gap, "checkpoint_label") ?? readString(gap, "criterion_name") ?? gap.gap_id;
}

/** The gap's parent topic label (for grouping), or null on a legacy row. */
function topicLabelOf(gap: RuntimeGap): string | null {
  return readString(gap, "topic_label");
}

/** Render the checkpoint's source-question prompts (context for the tutor). */
function renderSourceQuestions(gap: RuntimeGap): string | null {
  const raw = (gap as Record<string, unknown>).source_questions;
  if (!Array.isArray(raw)) return null;
  const prompts: string[] = [];
  for (const e of raw) {
    if (e && typeof e === "object") {
      const p = (e as Record<string, unknown>).question_prompt;
      if (typeof p === "string" && p.trim()) prompts.push(p);
    }
  }
  if (prompts.length === 0) return null;
  return prompts.map((p, i) => `  ${i + 1}. ${p}`).join("\n");
}

/**
 * Render the deterministic weak-source highlight ("kamu masih belum tepat di Soal
 * …") from the checkpoint's `weak_source_refs`, so the tutor grounds its probe in the
 * exact questions the student scored low on. Null when there are none.
 */
function renderWeakSourceRefs(gap: RuntimeGap): string | null {
  const raw = (gap as Record<string, unknown>).weak_source_refs;
  if (!Array.isArray(raw)) return null;
  const lines: string[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const prompt = typeof o.question_prompt === "string" && o.question_prompt.trim()
      ? o.question_prompt
      : null;
    if (!prompt) continue;
    const fb = typeof o.criterion_feedback === "string" && o.criterion_feedback.trim()
      ? ` — catatan: ${o.criterion_feedback}`
      : "";
    lines.push(`  - kamu masih belum tepat di: ${prompt}${fb}`);
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

function renderActiveGap(gap: RuntimeGap): string {
  const topic = topicLabelOf(gap);
  // Scope 2: a checkpoint the student already mastered is CHALLENGED, not tutored
  // on the ladder — label its question and counters accordingly.
  const isChallenge = gap.assessment_mastery === "mastered";
  const lines: string[] = [`## Checkpoint aktif: ${checkpointName(gap)}`];
  if (topic) lines.push(`- Topik: ${topic}`);
  // The scholarly bar the checkpoint is graded against (LLM descriptor). Absent on
  // a legacy row → the line is simply omitted.
  const descriptor = readString(gap, "descriptor");
  if (descriptor) lines.push(`- Deskriptor (yang harus dikuasai):\n${descriptor}`);
  const sourceQuestions = renderSourceQuestions(gap);
  if (sourceQuestions) lines.push(`- Soal terkait:\n${sourceQuestions}`);
  const weak = renderWeakSourceRefs(gap);
  if (weak) lines.push(`- Sorotan (soal terlemah murid):\n${weak}`);
  if (isChallenge) {
    lines.push("- Status: sudah dikuasai pada asesmen, sedang diuji ulang");
    lines.push(`- Percobaan uji: ${gap.challenge_attempts ?? 0} (maksimal 3)`);
  } else {
    lines.push(`- Giliran saat ini: ${gap.turn_no} (dari 3)`);
    lines.push(`- Jumlah percobaan: ${gap.attempts}`);
  }
  if (gap.last_verdict) {
    lines.push(`- Hasil penilaian terakhir: ${gap.last_verdict === "pass" ? "lolos" : "belum lolos"}`);
  }
  if (gap.last_missing && gap.last_missing.length > 0) {
    lines.push(`- Yang masih kurang: ${gap.last_missing.join("; ")}`);
  }
  if (gap.status === "verifying" && gap.verification_question) {
    const label = isChallenge ? "Pertanyaan uji" : "Pertanyaan cek";
    lines.push(`- ${label} (sampaikan persis):\n${gap.verification_question}`);
  }
  const studentAnswer = readString(gap, "student_answer");
  if (studentAnswer) lines.push(`- Jawaban awal murid pada tugas:\n${studentAnswer}`);
  const feedback = readString(gap, "criterion_feedback");
  if (feedback) lines.push(`- Catatan penilaian:\n${feedback}`);
  return lines.join("\n");
}

/**
 * The remaining-work list, NESTED per topic ("Topik: {label}") with each
 * checkpoint's status beneath it. Legacy rows with no topic_label fall under a
 * single unlabelled group ("Checkpoint"), preserving the flat behaviour.
 */
function renderGapList(state: TutorRuntimeState): string {
  const lines = ["## Semua topik"];
  const order: Array<string | null> = [];
  const seen = new Set<string | null>();
  for (const g of state.gaps) {
    const t = topicLabelOf(g);
    if (!seen.has(t)) {
      seen.add(t);
      order.push(t);
    }
  }
  for (const t of order) {
    lines.push(t ? `- Topik: ${t}` : `- Checkpoint`);
    for (const g of state.gaps) {
      if (topicLabelOf(g) !== t) continue;
      const label = STATUS_LABELS[g.status] ?? g.status;
      lines.push(`  - ${checkpointName(g)}: ${label}`);
    }
  }
  return lines.join("\n");
}

/**
 * The dynamic STATUS GAP block (docs §5 tier 6). Placed in `systemTail`. Renders
 * the active gap's full context, the list of all gaps + statuses, and the single
 * machine phase instruction. When no gap is active only the list + instruction
 * show (the offer/complete phases).
 */
export function buildGapStateBlock(input: {
  state: TutorRuntimeState;
  phase: TutorPhaseKind;
  /** Gap to render as active; defaults to the in_progress gap. */
  activeGapId?: string | null;
}): string {
  const { state, phase } = input;
  const active =
    (input.activeGapId ? state.gaps.find((g) => g.gap_id === input.activeGapId) : undefined) ??
    activeGap(state);

  const sections = ["# STATUS GAP"];
  if (active && !isTerminalStatus(active.status)) {
    sections.push(renderActiveGap(active));
  } else {
    const remaining = nonTerminalGaps(state).length;
    sections.push(
      remaining > 0
        ? "Tidak ada gap aktif saat ini."
        : "Tidak ada gap aktif; semua gap sudah selesai.",
    );
  }
  sections.push(renderGapList(state));
  sections.push(phaseInstructionText(phase));
  return sections.join("\n\n");
}
