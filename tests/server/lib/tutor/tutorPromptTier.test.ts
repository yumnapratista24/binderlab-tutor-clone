// @lat: [[14-ai-agents]]
// The dynamic STATUS GAP block must guide the tutor WITHIN the checkpoint the
// student is working (TOPIK→CHECKPOINT revision, 2026-09-16): the active-checkpoint
// render carries the DESCRIPTOR (the mastery bar), the source-question prompts, and
// the deterministic weak-source highlight. The remaining-work list nests per topic.
// These pin those halves and their tolerance for a legacy (pre-topic) row.

import { buildGapStateBlock, buildTutorStaticTiers, phaseInstructionText } from "@/lib/tutor/tutorPromptTier";
import {
  TUTORING_CHALLENGE_ADDENDUM,
  TUTORING_CLOSE_LOOP_ADDENDUM,
  TUTORING_POLICY_V1,
} from "@/lib/tutor/tutorPolicy";
import type { RuntimeGap, TutorRuntimeState } from "@/lib/tutor/tutorStateMachine";

function gap(overrides: Partial<RuntimeGap> = {}): RuntimeGap {
  return {
    gap_id: "g1",
    checkpoint_label: "Analisis Kausal",
    status: "in_progress",
    turn_no: 1,
    attempts: 0,
    awaiting_evidence: true,
    ...overrides,
  } as RuntimeGap;
}

function state(gaps: RuntimeGap[]): TutorRuntimeState {
  return { next_seq: 1, close_loop_q_verification: false, gaps };
}

describe("buildGapStateBlock — active checkpoint carries descriptor + weak-source highlight", () => {
  it("renders the descriptor, source questions, and the weak-source highlight when present", () => {
    const block = buildGapStateBlock({
      state: state([
        gap({
          topic_id: "t-1",
          topic_label: "Konsep OOP",
          descriptor: "membedakan enkapsulasi dan abstraksi",
          source_questions: [
            { question_id: "q-1", question_prompt: "Apa itu enkapsulasi?" },
          ],
          weak_source_refs: [
            { question_id: "q-1", question_prompt: "Apa itu enkapsulasi?", score: 1, criterion_feedback: "kurang contoh" },
          ],
          student_answer: "enkapsulasi itu menyembunyikan data",
          criterion_feedback: "perlu contoh konkret",
        }),
      ]),
      phase: "probe",
    });
    expect(block).toContain("# STATUS GAP");
    expect(block).toContain("Checkpoint aktif: Analisis Kausal");
    expect(block).toContain("Topik: Konsep OOP");
    expect(block).toContain("Deskriptor");
    expect(block).toContain("membedakan enkapsulasi dan abstraksi");
    expect(block).toContain("Soal terkait");
    expect(block).toContain("Apa itu enkapsulasi?");
    // Deterministic weak-source highlight the tutor grounds its probe in.
    expect(block).toContain("kamu masih belum tepat di: Apa itu enkapsulasi?");
    expect(block).toContain("kurang contoh");
    expect(block).toContain("enkapsulasi itu menyembunyikan data");
  });

  it("nests the remaining-work list per topic ('Topik: {label}')", () => {
    const block = buildGapStateBlock({
      state: state([
        gap({ gap_id: "a", checkpoint_label: "CP A", topic_id: "t-1", topic_label: "Konsep OOP", status: "open", awaiting_evidence: false }),
        gap({ gap_id: "b", checkpoint_label: "CP B", topic_id: "t-1", topic_label: "Konsep OOP", status: "closed", awaiting_evidence: false }),
        gap({ gap_id: "c", checkpoint_label: "CP C", topic_id: "t-2", topic_label: "Implementasi OOP", status: "open", awaiting_evidence: false }),
      ]),
      phase: "offer_gaps",
    });
    expect(block).toContain("Topik: Konsep OOP");
    expect(block).toContain("Topik: Implementasi OOP");
    expect(block).toContain("CP A: belum dikerjakan");
    expect(block).toContain("CP B: selesai");
    expect(block).toContain("CP C: belum dikerjakan");
    // The offer phase now invites choosing a TOPIC.
    expect(block).toContain("Tawarkan topik");
  });

  it("tolerates a legacy row with no descriptor / topic (falls under an unlabelled group)", () => {
    const block = buildGapStateBlock({
      state: state([gap({ checkpoint_label: undefined, criterion_name: "Analisis" } as Partial<RuntimeGap>)]),
      phase: "probe",
    });
    expect(block).toContain("# STATUS GAP");
    expect(block).not.toContain("Deskriptor");
    expect(block).not.toContain("Topik:");
  });
});

describe("close-loop verification prompt", () => {
  it("the static policy tier carries the close-loop addendum only when close_loop_q_verification is on", () => {
    expect(buildTutorStaticTiers({ classLabel: "K" })[0]).toBe(TUTORING_POLICY_V1);
    expect(buildTutorStaticTiers({ classLabel: "K", closeLoopQVerification: false })[0]).toBe(TUTORING_POLICY_V1);
    const on = buildTutorStaticTiers({ classLabel: "K", closeLoopQVerification: true });
    expect(on[0].startsWith(TUTORING_POLICY_V1)).toBe(true);
    expect(on[0]).toContain(TUTORING_CLOSE_LOOP_ADDENDUM);
    expect(on[1]).toContain("Kelas: K");
  });

  it("a verifying gap renders the stored question, the verifying label, and the verify_ask instruction", () => {
    const block = buildGapStateBlock({
      state: state([
        gap({ status: "verifying", verification_question: "Apa yang terjadi bila dibalik?", awaiting_evidence: false }),
      ]),
      phase: "verify_ask",
    });
    expect(block).toContain("Checkpoint aktif: Analisis Kausal");
    expect(block).toContain("Pertanyaan cek (sampaikan persis):\nApa yang terjadi bila dibalik?");
    expect(block).toContain("Analisis Kausal: sedang divalidasi");
    expect(block).toContain(phaseInstructionText("verify_ask"));
    expect(phaseInstructionText("verify_ask")).toContain("Jangan beri petunjuk");
  });

  it("an in_progress gap never renders a leftover verification question", () => {
    const block = buildGapStateBlock({
      state: state([gap({ verification_question: "sisa" })]),
      phase: "ask_next",
    });
    expect(block).not.toContain("Pertanyaan cek");
  });

  it("every verification phase has its own instruction", () => {
    for (const phase of ["verify_passed", "verify_failed_scaffold", "verify_failed_explain"] as const) {
      expect(phaseInstructionText(phase)).toContain("pertanyaan cek");
    }
    expect(phaseInstructionText("verify_failed_explain")).toContain("pertanyaan transfer");
  });
});

// ---- Scope 2: challenge (mastered-at-assessment checkpoints) ----------------

describe("challenge prompt", () => {
  it("the static policy tier carries the challenge addendum only when the switch is on", () => {
    expect(buildTutorStaticTiers({ classLabel: "K" })[0]).toBe(TUTORING_POLICY_V1);
    const on = buildTutorStaticTiers({ classLabel: "K", challengeEnabled: true });
    expect(on[0].startsWith(TUTORING_POLICY_V1)).toBe(true);
    expect(on[0]).toContain(TUTORING_CHALLENGE_ADDENDUM);
    expect(on[0]).toContain("Uji pemahaman checkpoint");
    // Independent toggles: challenge on, close-loop off, and vice versa.
    const both = buildTutorStaticTiers({ classLabel: "K", challengeEnabled: true, closeLoopQVerification: true });
    expect(both[0]).toContain(TUTORING_CLOSE_LOOP_ADDENDUM);
    expect(both[0]).toContain(TUTORING_CHALLENGE_ADDENDUM);
    const closeOnly = buildTutorStaticTiers({ classLabel: "K", closeLoopQVerification: true });
    expect(closeOnly[0]).toContain(TUTORING_CLOSE_LOOP_ADDENDUM);
    expect(closeOnly[0]).not.toContain(TUTORING_CHALLENGE_ADDENDUM);
  });

  it("a passed checkpoint is labelled as ready to be tested", () => {
    const block = buildGapStateBlock({
      state: state([gap({ status: "passed", awaiting_evidence: false, assessment_mastery: "mastered" })]),
      phase: "offer_gaps",
    });
    expect(block).toContain("sudah dikuasai, siap diuji");
  });

  it("a challenge-verifying gap renders 'Pertanyaan uji' and the challenge counters", () => {
    const block = buildGapStateBlock({
      state: state([
        gap({
          status: "verifying",
          awaiting_evidence: false,
          assessment_mastery: "mastered",
          verification_question: "Terapkan konsep ini pada kasus baru.",
          challenge_attempts: 1,
        }),
      ]),
      phase: "challenge_ask",
    });
    expect(block).toContain("Pertanyaan uji (sampaikan persis)");
    expect(block).toContain("Terapkan konsep ini pada kasus baru.");
    expect(block).toContain("Percobaan uji: 1 (maksimal 3)");
    expect(block).not.toContain("Giliran saat ini");
    expect(block).toContain(phaseInstructionText("challenge_ask"));
  });

  it("every challenge phase has its own Indonesian instruction", () => {
    expect(phaseInstructionText("challenge_ask")).toContain("PERSIS kata demi kata");
    expect(phaseInstructionText("challenge_ask")).toContain("Jangan beri petunjuk");
    expect(phaseInstructionText("challenge_passed")).toContain("LOLOS");
    expect(phaseInstructionText("challenge_failed")).toContain("probe");
    expect(phaseInstructionText("challenge_failed")).toContain("tercatat untuk dosen");
  });

  it("a normal (non-mastered) gap keeps the old labels and counters", () => {
    const block = buildGapStateBlock({
      state: state([
        gap({ status: "verifying", verification_question: "Q?", awaiting_evidence: false, assessment_mastery: "gap" }),
      ]),
      phase: "verify_ask",
    });
    expect(block).toContain("Pertanyaan cek (sampaikan persis)");
    expect(block).toContain("Giliran saat ini");
    expect(block).toContain("Jumlah percobaan");
  });
});
