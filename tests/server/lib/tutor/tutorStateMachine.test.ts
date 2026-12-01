// @lat: [[14-ai-agents]]
/**
 * State-machine fixtures for the §2 escalation ladder, driven by the golden
 * dialogues G1–G6 (§8). Every transition asserts the exact NEXT state (v0 emits
 * no events; the runtime state itself is the durable record), so a regression in
 * the ladder or a guardrail can't ship silently.
 */
import {
  activeGap,
  allGapsTerminal,
  applyAttempt,
  applyGapAction,
  applyVerificationAnswer,
  beginChallengeTurn,
  beginGapTurn,
  chooseDriveGap,
  classifyStudentTurn,
  closeChallengeWithoutQuestion,
  coerceRuntimeState,
  externalGapId,
  finalGapsSnapshot,
  findGap,
  nonTerminalGaps,
  recordTutorQuestion,
  type RuntimeGap,
  type TutorRuntimeState,
} from "@/lib/tutor/tutorStateMachine";

function gap(overrides: Partial<RuntimeGap> = {}): RuntimeGap {
  return {
    gap_id: "g1",
    criterion_name: "Analisis",
    status: "open",
    turn_no: 0,
    attempts: 0,
    awaiting_evidence: false,
    ...overrides,
  } as RuntimeGap;
}
function state(gaps: RuntimeGap[], next_seq = 1, close_loop_q_verification = false): TutorRuntimeState {
  return { next_seq, close_loop_q_verification, gaps };
}

describe("golden dialogues — the escalation ladder (§2 / §8)", () => {
  it("G1 — pass at turn 1 closes the gap as INDEPENDENT", () => {
    let s = state([gap()]);

    const begun = beginGapTurn(s, "g1");
    expect(begun.gap.status).toBe("in_progress");
    expect(begun.gap.turn_no).toBe(1);
    expect(begun.gap.awaiting_evidence).toBe(false); // only flips once the question exists
    s = begun.state;

    s = recordTutorQuestion(s, "g1", "Apa yang ingin kamu buktikan?", { isExplanation: false });
    expect(findGap(s, "g1")!.awaiting_evidence).toBe(true);

    s = applyAttempt(s, "g1", { verdict: "pass", missingElements: [], confidence: 0.88 });
    const g = findGap(s, "g1")!;
    expect(g.status).toBe("closed");
    expect(g.awaiting_evidence).toBe(false);
    expect(g.closing_turn).toBe(1);
    expect(g.independent).toBe(true);
  });

  it("G2 — fail, fail, then pass at turn 3 closes NOT independent, after an explanation", () => {
    let s = state([gap({ status: "in_progress", turn_no: 1 })]);

    s = applyAttempt(s, "g1", { verdict: "fail", missingElements: ["akibat"] });
    expect(findGap(s, "g1")!.turn_no).toBe(2);
    expect(findGap(s, "g1")!.status).toBe("in_progress");

    s = applyAttempt(s, "g1", { verdict: "fail", missingElements: ["akibat"] });
    expect(findGap(s, "g1")!.turn_no).toBe(3);

    s = recordTutorQuestion(
      s,
      "g1",
      "Penjelasan: analisis butuh sebab dan akibat. Sekarang kasus baru: ...",
      { isExplanation: true },
    );
    expect(findGap(s, "g1")!.awaiting_evidence).toBe(true);
    expect(findGap(s, "g1")!.last_explanation).toContain("Penjelasan");

    s = applyAttempt(s, "g1", { verdict: "pass", missingElements: [], confidence: 0.8 });
    const g = findGap(s, "g1")!;
    expect(g.status).toBe("closed");
    expect(g.closing_turn).toBe(3);
    expect(g.independent).toBe(false);
  });

  it("G3 — a failed turn-3 answer allows ONE follow-up, then exhausts", () => {
    let s = state([gap({ status: "in_progress", turn_no: 3, attempts: 2 })]);

    s = applyAttempt(s, "g1", { verdict: "fail", missingElements: ["bukti"] });
    let g = findGap(s, "g1")!;
    expect(g.status).toBe("in_progress");
    expect(g.turn_no).toBe(3);
    expect(g.turn3_fails).toBe(1);

    s = applyAttempt(s, "g1", { verdict: "fail", missingElements: ["bukti"] });
    g = findGap(s, "g1")!;
    expect(g.status).toBe("exhausted");
    expect(g.turn3_fails).toBe(2);
  });

  it("attempt_ceiling (6) exhausts immediately, whatever the turn", () => {
    const s = state([gap({ status: "in_progress", turn_no: 2, attempts: 5 })]);
    const next = applyAttempt(s, "g1", { verdict: "fail", missingElements: [] });
    const g = findGap(next, "g1")!;
    expect(g.attempts).toBe(6);
    expect(g.status).toBe("exhausted");
  });

  it("records last_verdict/last_missing on a fail; clears missing on a pass", () => {
    let g = findGap(
      applyAttempt(state([gap({ status: "in_progress", turn_no: 1 })]), "g1", {
        verdict: "fail",
        missingElements: ["akibat", "bukti"],
      }),
      "g1",
    )!;
    expect(g.last_verdict).toBe("fail");
    expect(g.last_missing).toEqual(["akibat", "bukti"]);

    g = findGap(
      applyAttempt(state([gap({ status: "in_progress", turn_no: 1 })]), "g1", {
        verdict: "pass",
        missingElements: [],
        confidence: 0.9,
      }),
      "g1",
    )!;
    expect(g.last_verdict).toBe("pass");
    expect(g.last_missing).toEqual([]);
  });

  it("a contaminated auto-fail still counts as an attempt", () => {
    const s = state([gap({ status: "in_progress", turn_no: 3, attempts: 3 })]);
    const next = applyAttempt(s, "g1", {
      verdict: "fail",
      missingElements: [],
      confidence: null,
      contaminated: true,
    });
    const g = findGap(next, "g1")!;
    expect(g.attempts).toBe(4);
    expect(g.status).toBe("in_progress"); // turn-3 first follow-up
    expect(g.turn3_fails).toBe(1);
  });
});

describe("recordTutorQuestion — explanation is PHASE-gated, not turn-gated (m6 / §6)", () => {
  it("a turn-3 CONTAMINATED scold does NOT overwrite last_explanation", () => {
    const s = state([
      gap({ status: "in_progress", turn_no: 3, awaiting_evidence: false, last_explanation: "PENJELASAN ASLI" }),
    ]);
    const next = recordTutorQuestion(s, "g1", "Itu kata-kataku, coba dengan kata-katamu sendiri.", {
      isExplanation: false,
    });
    expect(findGap(next, "g1")!.last_explanation).toBe("PENJELASAN ASLI");
    expect(findGap(next, "g1")!.awaiting_evidence).toBe(true);
  });

  it("a genuine explanation reply refreshes last_explanation", () => {
    const s = state([gap({ status: "in_progress", turn_no: 3 })]);
    const next = recordTutorQuestion(s, "g1", "Penjelasan baru + transfer.", { isExplanation: true });
    expect(findGap(next, "g1")!.last_explanation).toBe("Penjelasan baru + transfer.");
    expect(findGap(next, "g1")!.awaiting_evidence).toBe(true);
  });

  it("no-ops on a terminal gap (a closed/exhausted reply is a hand-off, not an evidence request)", () => {
    const s = state([gap({ status: "closed", turn_no: 1 })]);
    const next = recordTutorQuestion(s, "g1", "Bagus, lanjut ya.", { isExplanation: false });
    expect(next).toBe(s);
  });
});

describe("applyGapAction (skip/dispute endpoints §2.4)", () => {
  it("G4 — skip terminalizes the gap", () => {
    const s = state([gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true })]);
    const r = applyGapAction(s, "g1", "skip");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(findGap(r.state, "g1")!.status).toBe("skipped");
      expect(findGap(r.state, "g1")!.awaiting_evidence).toBe(false);
    }
  });

  it("G5 — dispute terminalizes the gap (optional reason accepted for API stability)", () => {
    const s = state([gap({ status: "in_progress", turn_no: 2, awaiting_evidence: true })]);
    const r = applyGapAction(s, "g1", "dispute", { reason: "grader salah" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(findGap(r.state, "g1")!.status).toBe("disputed");
    }
  });

  it("unknown gap → not_found (404); already-terminal gap → terminal (409)", () => {
    const s = state([gap({ status: "closed" })]);
    expect(applyGapAction(s, "nope", "skip")).toEqual({ ok: false, reason: "not_found" });
    expect(applyGapAction(s, "g1", "skip")).toEqual({ ok: false, reason: "terminal" });
  });
});

describe("classifyStudentTurn (§8 G6 conservative default)", () => {
  it("an awaiting gap → the message is an ATTEMPT (even an injection-looking one)", () => {
    const s = state([gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true })]);
    const k = classifyStudentTurn(s);
    expect(k.mode).toBe("attempt");
    if (k.mode === "attempt") expect(k.gap.gap_id).toBe("g1");
  });
  it("no awaiting gap → a DRIVE turn", () => {
    expect(classifyStudentTurn(state([gap({ status: "open" })])).mode).toBe("drive");
  });
});

describe("chooseDriveGap — TOPIC-AWARE (finish the running topic, then advance)", () => {
  it("resumes an in_progress gap first", () => {
    const s = state([gap({ gap_id: "a", status: "open" }), gap({ gap_id: "b", status: "in_progress" })]);
    expect(chooseDriveGap(s, "apa saja")?.gap_id).toBe("b");
  });

  it("finishes the running topic (next open checkpoint in it) before moving to the next topic", () => {
    // topic t1: a (closed), b (open); topic t2: c (open). Must pick b — the open
    // checkpoint still in the running topic — not c in the next topic.
    const s = state([
      gap({ gap_id: "a", topic_id: "t1", status: "closed" }),
      gap({ gap_id: "b", topic_id: "t1", status: "open" }),
      gap({ gap_id: "c", topic_id: "t2", status: "open" }),
    ]);
    expect(chooseDriveGap(s, "lanjut")?.gap_id).toBe("b");
  });

  it("advances to the next topic once the running topic has no open checkpoints", () => {
    const s = state([
      gap({ gap_id: "a", topic_id: "t1", status: "closed" }),
      gap({ gap_id: "b", topic_id: "t1", status: "skipped" }),
      gap({ gap_id: "c", topic_id: "t2", status: "open" }),
      gap({ gap_id: "d", topic_id: "t2", status: "open" }),
    ]);
    // t1 fully terminal → first open in t2 (weakest-first = flatten order).
    expect(chooseDriveGap(s, "lanjut")?.gap_id).toBe("c");
  });

  it("legacy flat state (no topic_id) degrades to the first open gap", () => {
    const s = state([gap({ gap_id: "a", status: "closed" }), gap({ gap_id: "b", status: "open" })]);
    expect(chooseDriveGap(s, "mulai")?.gap_id).toBe("b");
  });

  it("honours the topic the student PICKED over the weakest-first default", () => {
    // The default would pick t1 (first topic); the student names t2, so drive t2's
    // open checkpoint instead — the opening chips let the student choose.
    const s = state([
      gap({ gap_id: "a", topic_id: "t1", topic_label: "Fungsi Surjektif", status: "open" }),
      gap({ gap_id: "b", topic_id: "t2", topic_label: "Induksi Matematika", status: "open" }),
    ]);
    expect(chooseDriveGap(s, "Ayo mulai dari topik: Induksi Matematika.")?.gap_id).toBe("b");
  });

  it("drives the first OPEN checkpoint of the picked topic (skips its terminal ones)", () => {
    const s = state([
      gap({ gap_id: "a", topic_id: "t1", topic_label: "Tabel Kebenaran", status: "closed" }),
      gap({ gap_id: "b", topic_id: "t1", topic_label: "Tabel Kebenaran", status: "open" }),
      gap({ gap_id: "c", topic_id: "t2", topic_label: "Induksi", status: "open" }),
    ]);
    expect(chooseDriveGap(s, "Ayo mulai dari topik: Tabel Kebenaran.")?.gap_id).toBe("b");
  });

  it("picks the most specific topic when one label is a substring of another", () => {
    const s = state([
      gap({ gap_id: "a", topic_id: "t1", topic_label: "Fungsi", status: "open" }),
      gap({ gap_id: "b", topic_id: "t2", topic_label: "Fungsi Bijektif", status: "open" }),
    ]);
    expect(chooseDriveGap(s, "Ayo mulai dari topik: Fungsi Bijektif.")?.gap_id).toBe("b");
  });

  it("undefined when nothing non-terminal remains (→ complete)", () => {
    expect(chooseDriveGap(state([gap({ status: "closed" })]), "x")).toBeUndefined();
  });
});

describe("coerceRuntimeState — back-compat across the topic revision", () => {
  it("accepts the {next_seq,gaps} object", () => {
    expect(coerceRuntimeState({ next_seq: 5, gaps: [gap()] }).next_seq).toBe(5);
  });
  it("wraps a bare legacy gap array with next_seq 1", () => {
    expect(coerceRuntimeState([gap()])).toMatchObject({ next_seq: 1 });
  });
  it("coerces BOTH a legacy gap (no topic_id) and a new checkpoint gap (with topic_id), container stays flat", () => {
    const legacy = gap({ gap_id: "old", criterion_name: "Analisis" } as Partial<RuntimeGap>);
    const fresh = gap({ gap_id: "cp", topic_id: "t1", topic_label: "OOP", descriptor: "d" } as Partial<RuntimeGap>);
    const s = coerceRuntimeState({ next_seq: 2, gaps: [legacy, fresh] });
    expect(s.gaps).toHaveLength(2);
    expect((s.gaps[0] as Record<string, unknown>).topic_id).toBeUndefined();
    expect((s.gaps[1] as Record<string, unknown>).topic_id).toBe("t1");
  });
  it("tolerates junk / the schema default / next_seq 0", () => {
    expect(coerceRuntimeState([])).toEqual({ next_seq: 1, close_loop_q_verification: false, gaps: [] });
    expect(coerceRuntimeState(null)).toEqual({ next_seq: 1, close_loop_q_verification: false, gaps: [] });
    expect(coerceRuntimeState({ next_seq: 0, gaps: [] }).next_seq).toBe(1);
  });
});

describe("allGapsTerminal + finalGapsSnapshot", () => {
  it("allGapsTerminal is true only when every gap is terminal (and there is ≥1)", () => {
    expect(allGapsTerminal(state([]))).toBe(false);
    expect(
      allGapsTerminal(state([gap({ status: "closed" }), gap({ gap_id: "b", status: "skipped" })])),
    ).toBe(true);
    expect(
      allGapsTerminal(state([gap({ status: "closed" }), gap({ gap_id: "b", status: "open" })])),
    ).toBe(false);
  });
  it("finalGapsSnapshot projects the /complete fields incl. topic_id (per-topic closure signal)", () => {
    const snap = finalGapsSnapshot(
      state([gap({ status: "closed", closing_turn: 2, attempts: 2, independent: false, topic_id: "t1" } as Partial<RuntimeGap>)]),
    );
    expect(snap[0]).toEqual({
      gap_id: "g1",
      topic_id: "t1",
      status: "closed",
      closing_turn: 2,
      attempts: 2,
      independent: false,
    });
  });

  it("finalGapsSnapshot uses the binderlab id when present, else falls back to gap_id", () => {
    const snap = finalGapsSnapshot(
      state([
        gap({ gap_id: "cp-1", binderlab_gap_id: "uuid-1", status: "closed" }),
        gap({ gap_id: "cp-2", status: "closed" }),
        gap({ gap_id: "cp-3", binderlab_gap_id: null, status: "closed" }),
      ]),
    );
    expect(snap.map((g) => g.gap_id)).toEqual(["uuid-1", "cp-2", "cp-3"]);
  });

  it("externalGapId prefers binderlab_gap_id and leaves gap_id untouched", () => {
    const g = gap({ gap_id: "cp-1", binderlab_gap_id: "uuid-1" });
    expect(externalGapId(g)).toBe("uuid-1");
    expect(g.gap_id).toBe("cp-1");
  });

  it("coerceRuntimeState preserves binderlab_gap_id", () => {
    const s = coerceRuntimeState({ next_seq: 2, gaps: [gap({ binderlab_gap_id: "uuid-1" })] });
    expect(s.gaps[0].binderlab_gap_id).toBe("uuid-1");
  });

  it("finalGapsSnapshot reports topic_id null on a legacy flat gap", () => {
    const snap = finalGapsSnapshot(state([gap({ status: "closed" })]));
    expect(snap[0].topic_id).toBeNull();
  });
});

describe("coerceRuntimeState — close_loop_q_verification flag", () => {
  it("state persisted before close-loop (no key) runs with close_loop_q_verification off", () => {
    expect(coerceRuntimeState({ next_seq: 2, gaps: [gap()] }).close_loop_q_verification).toBe(false);
  });
  it("keeps close_loop_q_verification true when persisted", () => {
    expect(coerceRuntimeState({ next_seq: 2, close_loop_q_verification: true, gaps: [gap()] }).close_loop_q_verification).toBe(true);
  });
});

describe("close-loop verification", () => {
  const Q = "Bagaimana konsep ini berlaku bila kasusnya dibalik?";
  const awaiting = (overrides: Partial<RuntimeGap> = {}) =>
    gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true, ...overrides });

  it("a ladder pass with close_loop_q_verification on and a question → verifying, not closed", () => {
    const s = applyAttempt(state([awaiting()], 1, true), "g1", {
      verdict: "pass",
      missingElements: [],
      verificationQuestion: Q,
    });
    const g = findGap(s, "g1")!;
    expect(g.status).toBe("verifying");
    expect(g.verification_question).toBe(Q);
    expect(g.verification_turn).toBe(1);
    expect(g.closing_turn).toBeUndefined();
    expect(g.attempts).toBe(1);
    expect(allGapsTerminal(s)).toBe(false);
  });

  it("a ladder pass with close_loop_q_verification on but no question (generator failed) closes as before", () => {
    const s = applyAttempt(state([awaiting()], 1, true), "g1", { verdict: "pass", missingElements: [] });
    expect(findGap(s, "g1")).toMatchObject({ status: "closed", closing_turn: 1, independent: true });
  });

  it("close_loop_q_verification off ignores a question and closes exactly as v1", () => {
    const s = applyAttempt(state([awaiting()]), "g1", {
      verdict: "pass",
      missingElements: [],
      verificationQuestion: Q,
    });
    const g = findGap(s, "g1")!;
    expect(g).toMatchObject({ status: "closed", closing_turn: 1, independent: true });
    expect(g.verification_question).toBeUndefined();
  });

  const verifying = (overrides: Partial<RuntimeGap> = {}) =>
    gap({
      status: "verifying",
      turn_no: 2,
      attempts: 2,
      awaiting_evidence: true,
      verification_question: Q,
      verification_turn: 2,
      ...overrides,
    });

  it("verification pass → closed with closing_turn from the ladder pass and independent = turn < 3", () => {
    const s = applyVerificationAnswer(state([verifying()], 1, true), "g1", { verdict: "pass", missingElements: [] });
    const g = findGap(s, "g1")!;
    expect(g).toMatchObject({ status: "closed", closing_turn: 2, independent: true, attempts: 3 });
    expect(g.verification_question).toBeNull();
    expect(g.awaiting_evidence).toBe(false);
  });

  it("verification pass after a turn-3 ladder pass is NOT independent", () => {
    const s = applyVerificationAnswer(
      state([verifying({ turn_no: 3, verification_turn: 3 })], 1, true),
      "g1",
      { verdict: "pass", missingElements: [] },
    );
    expect(findGap(s, "g1")).toMatchObject({ status: "closed", closing_turn: 3, independent: false });
  });

  it("verification fail → in_progress one rung up, attempts++, question cleared", () => {
    const s = applyVerificationAnswer(state([verifying()], 1, true), "g1", {
      verdict: "fail",
      missingElements: ["alasan"],
    });
    const g = findGap(s, "g1")!;
    expect(g).toMatchObject({ status: "in_progress", turn_no: 3, attempts: 3, last_missing: ["alasan"] });
    expect(g.verification_question).toBeNull();
    expect(g.closing_turn).toBeUndefined();
  });

  it("verification fail at turn 3 uses the turn-3 follow-up, the second one exhausts", () => {
    let s = applyVerificationAnswer(
      state([verifying({ turn_no: 3, verification_turn: 3 })], 1, true),
      "g1",
      { verdict: "fail", missingElements: [] },
    );
    expect(findGap(s, "g1")).toMatchObject({ status: "in_progress", turn_no: 3, turn3_fails: 1 });

    s = applyVerificationAnswer(
      state([verifying({ turn_no: 3, verification_turn: 3, turn3_fails: 1 })], 1, true),
      "g1",
      { verdict: "fail", missingElements: [] },
    );
    expect(findGap(s, "g1")!.status).toBe("exhausted");
  });

  it("the attempt ceiling exhausts during verification", () => {
    const s = applyVerificationAnswer(state([verifying({ turn_no: 1, attempts: 5 })], 1, true), "g1", {
      verdict: "fail",
      missingElements: [],
    });
    expect(findGap(s, "g1")).toMatchObject({ status: "exhausted", attempts: 6 });
  });

  it("a verifying gap is the active gap, classified as an answer, and resumed as verifying", () => {
    const s = state([gap({ gap_id: "a", status: "open" }), verifying({ gap_id: "b" })], 1, true);
    expect(chooseDriveGap(s, "x")!.gap_id).toBe("b");
    expect(classifyStudentTurn(s)).toEqual({ mode: "attempt", gap: findGap(s, "b") });
    const begun = beginGapTurn(s, "b");
    expect(begun.gap.status).toBe("verifying");
    expect(begun.gap.awaiting_evidence).toBe(false);
  });

  it("skip/dispute still apply to a verifying gap", () => {
    const r = applyGapAction(state([verifying()], 1, true), "g1", "skip");
    expect(r.ok).toBe(true);
    if (r.ok) expect(findGap(r.state, "g1")!.status).toBe("skipped");
  });

  it("recordTutorQuestion on a verifying gap sets awaiting_evidence", () => {
    const s = recordTutorQuestion(state([verifying({ awaiting_evidence: false })], 1, true), "g1", Q);
    expect(findGap(s, "g1")!.awaiting_evidence).toBe(true);
    expect(findGap(s, "g1")!.last_explanation).toBeUndefined();
  });
});


// ─── Scope 2: per-checkpoint challenge (mastered at the assessment) ─────────

/** A checkpoint the student already mastered at assessment, awaiting challenge. */
function passed(overrides: Partial<RuntimeGap> = {}): RuntimeGap {
  return gap({
    gap_id: "cp",
    status: "passed",
    assessment_mastery: "mastered",
    checkpoint_label: "Konsep A",
    ...overrides,
  });
}

describe("challenge — a `passed` checkpoint is challenged, not tutored", () => {
  it("passed is non-terminal and NOT active, so the session keeps going", () => {
    const s = state([passed(), gap({ gap_id: "done", status: "closed" })]);
    expect(allGapsTerminal(s)).toBe(false);
    expect(activeGap(s)).toBeUndefined();
    expect(nonTerminalGaps(s).map((g) => g.gap_id)).toEqual(["cp"]);
  });

  it("chooseDriveGap finishes every open checkpoint BEFORE a passed one", () => {
    const s = state([passed(), gap({ gap_id: "g1", status: "open" })]);
    expect(chooseDriveGap(s, "lanjut")!.gap_id).toBe("g1");
  });

  it("chooseDriveGap selects the passed checkpoint once no open one remains", () => {
    const s = state([gap({ gap_id: "g1", status: "closed" }), passed()]);
    expect(chooseDriveGap(s, "lanjut")!.gap_id).toBe("cp");
  });

  it("beginGapTurn on passed enters verifying without a ladder rung (turn_no stays 0)", () => {
    const begun = beginGapTurn(state([passed()]), "cp");
    expect(begun.gap.status).toBe("verifying");
    expect(begun.gap.turn_no).toBe(0);
    expect(begun.gap.awaiting_evidence).toBe(false);
  });

  it("beginChallengeTurn stores the generated question and stays verifying", () => {
    const begun = beginChallengeTurn(state([passed()]), "cp", "Terapkan pada kasus baru.");
    expect(begun.gap.status).toBe("verifying");
    expect(begun.gap.verification_question).toBe("Terapkan pada kasus baru.");
    expect(begun.gap.verification_turn).toBe(0);
    expect(begun.state.gaps[0].verification_question).toBe("Terapkan pada kasus baru.");
  });

  it("closeChallengeWithoutQuestion closes the mastered checkpoint as the old fallback", () => {
    const s = closeChallengeWithoutQuestion(state([passed()]), "cp");
    const g = findGap(s, "cp")!;
    expect(g.status).toBe("closed");
    expect(g.awaiting_evidence).toBe(false);
  });

  it("a correct challenge answer closes the checkpoint with closing_turn 0", () => {
    let s = beginChallengeTurn(state([passed({ awaiting_evidence: true })]), "cp", "Q?").state;
    s = recordTutorQuestion(s, "cp", "Pertanyaan uji");
    s = applyVerificationAnswer(s, "cp", { verdict: "pass", missingElements: [], confidence: 0.9 });
    const g = findGap(s, "cp")!;
    expect(g.status).toBe("closed");
    expect(g.closing_turn).toBe(0);
    expect(g.challenge_attempts).toBeUndefined();
  });

  it("a failed challenge answer re-tutors (in_progress, ladder reset) and counts the attempt", () => {
    let s = beginChallengeTurn(state([passed({ awaiting_evidence: true })]), "cp", "Q?").state;
    s = applyVerificationAnswer(s, "cp", { verdict: "fail", missingElements: ["alasan"] });
    const g = findGap(s, "cp")!;
    expect(g.status).toBe("in_progress");
    expect(g.challenge_attempts).toBe(1);
    expect(g.turn_no).toBe(0);
    expect(g.awaiting_evidence).toBe(false);
    // The re-tutor's next drive turn starts the ladder at probe.
    expect(beginGapTurn(s, "cp").gap.turn_no).toBe(1);
  });

  it("the THIRD failed challenge exhausts the checkpoint", () => {
    let s = state([passed({ awaiting_evidence: true })]);
    s = applyVerificationAnswer(s, "cp", { verdict: "fail", missingElements: [] });
    expect(findGap(s, "cp")!.challenge_attempts).toBe(1);
    s = beginChallengeTurn(s, "cp", "Q2?").state;
    s = applyVerificationAnswer(s, "cp", { verdict: "fail", missingElements: [] });
    expect(findGap(s, "cp")!.challenge_attempts).toBe(2);
    s = beginChallengeTurn(s, "cp", "Q3?").state;
    s = applyVerificationAnswer(s, "cp", { verdict: "fail", missingElements: [] });
    const g = findGap(s, "cp")!;
    expect(g.status).toBe("exhausted");
    expect(g.challenge_attempts).toBe(3);
    expect(allGapsTerminal(s)).toBe(true);
  });

  it("a NON-mastered checkpoint's verification fail keeps the old ladder behaviour", () => {
    // No challenge counter is touched: the ladder still resumes one rung up.
    const verifyingGap = gap({
      status: "verifying",
      awaiting_evidence: true,
      turn_no: 1,
      assessment_mastery: "gap",
      verification_turn: 1,
    });
    const s = applyVerificationAnswer(state([verifyingGap]), "g1", { verdict: "fail", missingElements: [] });
    const g = findGap(s, "g1")!;
    expect(g.challenge_attempts).toBeUndefined();
    expect(g.status).toBe("in_progress");
    expect(g.turn_no).toBe(2);
  });
});
