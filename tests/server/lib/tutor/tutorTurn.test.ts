// @lat: [[14-ai-agents]]
import {
  buildJudgeCriterion,
  buildVerificationInput,
  foldTutorReply,
  planAttemptTurn,
  planDriveTurn,
  planTutorTurn,
  planVerificationTurn,
  type TutorDecision,
  type TutorTurnPlan,
} from "@/lib/tutor/tutorTurn";
import { findGap, type RuntimeGap, type TutorRuntimeState } from "@/lib/tutor/tutorStateMachine";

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
function plan(overrides: Partial<TutorTurnPlan>): TutorTurnPlan {
  return {
    phase: "probe",
    activeGapId: "g1",
    state: state([gap()]),
    expectsAnswer: true,
    events: [],
    ...overrides,
  };
}

describe("planTutorTurn — re-plan against a FRESH row (M4 concurrency control)", () => {
  it("a drive turn plans a probe on the first open gap", () => {
    const p = planTutorTurn(state([gap({ status: "open" })]), { kind: "drive", studentMessage: "mulai" });
    expect(p).not.toBeNull();
    expect(p!.phase).toBe("probe");
    expect(p!.activeGapId).toBe("g1");
    expect(findGap(p!.state, "g1")!.turn_no).toBe(1);
  });

  it("an attempt applies the judged outcome when the gap is still awaiting", () => {
    const dec: TutorDecision = {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "fail", missingElements: ["akibat"] },
    };
    const p = planTutorTurn(state([gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true })]), dec)!;
    expect(p.phase).toBe("ask_next");
    expect(findGap(p.state, "g1")!.turn_no).toBe(2);
    expect(findGap(p.state, "g1")!.last_verdict).toBe("fail");
  });

  it("returns NULL when the gap was concurrently terminalized (skip/dispute won the race)", () => {
    const dec: TutorDecision = {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [] },
    };
    expect(planTutorTurn(state([gap({ status: "skipped", awaiting_evidence: false })]), dec)).toBeNull();
  });

  it("returns NULL when the gap is no longer awaiting (already answered by a concurrent turn)", () => {
    const dec: TutorDecision = {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [] },
    };
    expect(planTutorTurn(state([gap({ status: "in_progress", turn_no: 2, awaiting_evidence: false })]), dec)).toBeNull();
  });

  it("returns NULL for an unknown gap", () => {
    const dec: TutorDecision = {
      kind: "attempt",
      gapId: "ghost",
      outcome: { verdict: "pass", missingElements: [] },
    };
    expect(planTutorTurn(state([gap({ status: "in_progress", awaiting_evidence: true })]), dec)).toBeNull();
  });
});

describe("foldTutorReply — state-explicit + phase-aware (M4 / m6)", () => {
  it("an explain_transfer reply flips awaiting_evidence and refreshes last_explanation", () => {
    const s = state([gap({ status: "in_progress", turn_no: 3 })]);
    const r = foldTutorReply(s, plan({ phase: "explain_transfer", state: s }), "Penjelasan + transfer");
    expect(findGap(r.state, "g1")!.awaiting_evidence).toBe(true);
    expect(findGap(r.state, "g1")!.last_explanation).toBe("Penjelasan + transfer");
  });

  it("a contaminated (turn-3) reply flips awaiting_evidence but keeps last_explanation", () => {
    const s = state([gap({ status: "in_progress", turn_no: 3, last_explanation: "ASLI" })]);
    const r = foldTutorReply(s, plan({ phase: "contaminated", state: s }), "pakai kata-katamu sendiri");
    expect(findGap(r.state, "g1")!.awaiting_evidence).toBe(true);
    expect(findGap(r.state, "g1")!.last_explanation).toBe("ASLI");
  });

  it("a non-question reply (closed/exhausted/complete) leaves state as-is", () => {
    const s = state([gap({ status: "closed" })]);
    const r = foldTutorReply(s, plan({ phase: "closed", expectsAnswer: false, state: s }), "Bagus, lanjut ya");
    expect(r.state).toBe(s);
  });

  it("folds into the PROVIDED state, not plan.state (the fresh-row commit)", () => {
    const planState = state([gap({ status: "in_progress", turn_no: 1 })], 1);
    const freshState = state([gap({ status: "in_progress", turn_no: 1 })], 9);
    const r = foldTutorReply(freshState, plan({ phase: "probe", state: planState }), "probe?");
    expect(r.state.next_seq).toBe(9); // came from freshState, not planState
  });
});

describe("buildJudgeCriterion", () => {
  it("extracts the descriptor / checkpoint label / source questions from the gap", () => {
    const c = buildJudgeCriterion(
      gap({
        checkpoint_label: "Analisis Kausal",
        descriptor: "menjelaskan sebab dan akibat dengan bukti",
        source_questions: [
          { question_id: "q-1", question_prompt: "Mengapa banjir?", answer_reference: "drainase" },
          { question_id: "q-2", question_prompt: "Apa dampaknya?" },
        ],
      }),
      "jawaban",
    );
    expect(c).toEqual({
      descriptor: "menjelaskan sebab dan akibat dengan bukti",
      checkpointLabel: "Analisis Kausal",
      sourceQuestions: [
        { questionPrompt: "Mengapa banjir?", answerReference: "drainase" },
        { questionPrompt: "Apa dampaknya?", answerReference: null },
      ],
      originalAnswer: null,
      studentAnswer: "jawaban",
    });
  });

  it("carries the original assessment answer as context; studentAnswer is THIS turn's attempt", () => {
    const c = buildJudgeCriterion(
      gap({
        checkpoint_label: "Analisis",
        descriptor: "d",
        student_answer: "karena hujan", // the ORIGINAL assessment answer
      }),
      "attempt pada giliran ini",
    );
    expect(c.originalAnswer).toBe("karena hujan");
    // studentAnswer is the tutoring-turn attempt being judged, NOT the original.
    expect(c.studentAnswer).toBe("attempt pada giliran ini");
  });

  it("falls back to gap_id label / empty descriptor / [] source questions when fields are absent or malformed", () => {
    const c = buildJudgeCriterion(
      gap({ criterion_name: undefined, checkpoint_label: undefined, descriptor: undefined, source_questions: "nope" } as unknown as Partial<RuntimeGap>),
      "x",
    );
    expect(c.checkpointLabel).toBe("g1");
    expect(c.descriptor).toBe("");
    expect(c.sourceQuestions).toEqual([]);
    expect(c.originalAnswer).toBeNull();
  });

  it("drops source-question entries with no prompt text", () => {
    const c = buildJudgeCriterion(
      gap({
        descriptor: "d",
        source_questions: [
          { question_id: "q-1", question_prompt: "  " },
          { question_id: "q-2", question_prompt: "Soal nyata", answer_reference: "  " },
        ],
      }),
      "x",
    );
    expect(c.sourceQuestions).toEqual([{ questionPrompt: "Soal nyata", answerReference: null }]);
  });
});

describe("close-loop verification turns", () => {
  const Q = "Bagaimana konsep ini berlaku bila kasusnya dibalik?";
  const awaiting = () => gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true });
  const verifying = (overrides: Partial<RuntimeGap> = {}) =>
    gap({
      status: "verifying",
      turn_no: 1,
      attempts: 1,
      awaiting_evidence: true,
      verification_question: Q,
      verification_turn: 1,
      ...overrides,
    });

  it("a ladder pass with a question plans verify_ask and drafts the judged attempt", () => {
    const p = planTutorTurn(state([awaiting()], 1, true), {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [], verificationQuestion: Q },
    })!;
    expect(p.phase).toBe("verify_ask");
    expect(p.expectsAnswer).toBe(true);
    // The attempt happened regardless of the verification step that follows.
    expect(p.events.map((e) => e.type)).toEqual(["attempt_submitted", "judged"]);
    expect(findGap(p.state, "g1")!.status).toBe("verifying");
  });

  it("a ladder pass whose generator failed closes and drafts verification_skipped after the attempt", () => {
    const p = planTutorTurn(state([awaiting()], 1, true), {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [] },
      verificationSkipped: "too_similar_source",
    })!;
    expect(p.phase).toBe("closed");
    expect(findGap(p.state, "g1")!.status).toBe("closed");
    expect(p.events).toEqual([
      { gap_id: "g1", type: "attempt_submitted", actor: "student", payload: { attempt_no: 1 } },
      {
        gap_id: "g1",
        type: "judged",
        actor: "judge",
        payload: { verdict: "pass", turn_no: 1, missing_elements: [] },
      },
      { gap_id: "g1", type: "verification_skipped", actor: "system", payload: { reason: "too_similar_source" } },
    ]);
  });

  it("close_loop_q_verification off: a pass closes and drafts only the attempt events", () => {
    const p = planTutorTurn(state([awaiting()]), {
      kind: "attempt",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [] },
    })!;
    expect(p.phase).toBe("closed");
    expect(p.events.map((e) => e.type)).toEqual(["attempt_submitted", "judged"]);
  });

  it("folding the verify_ask reply sets awaiting_evidence and drafts verification_asked with the stored question", () => {
    const s = state([verifying({ awaiting_evidence: false })], 1, true);
    const r = foldTutorReply(s, plan({ phase: "verify_ask", state: s }), `Cek dulu ya: ${Q}`);
    expect(findGap(r.state, "g1")!.awaiting_evidence).toBe(true);
    expect(findGap(r.state, "g1")!.last_explanation).toBeUndefined();
    expect(r.events).toEqual([
      { gap_id: "g1", type: "verification_asked", actor: "tutor", payload: { prompt_text: Q, turn_no: 1 } },
    ]);
  });

  it("a verification pass plans verify_passed and drafts verification_judged", () => {
    const p = planTutorTurn(state([verifying()], 1, true), {
      kind: "verification",
      gapId: "g1",
      outcome: { verdict: "pass", missingElements: [], confidence: 0.9 },
      answerText: "jawabanku",
    })!;
    expect(p.phase).toBe("verify_passed");
    expect(p.expectsAnswer).toBe(false);
    expect(findGap(p.state, "g1")).toMatchObject({ status: "closed", closing_turn: 1, independent: true });
    expect(p.events).toEqual([
      {
        gap_id: "g1",
        type: "verification_judged",
        actor: "judge",
        payload: { answer_text: "jawabanku", verdict: "pass", confidence: 0.9, contaminated: false },
      },
    ]);
  });

  it("a verification fail resumes the ladder one rung up (scaffold, then explain at turn 3)", () => {
    const scaffold = planTutorTurn(state([verifying()], 1, true), {
      kind: "verification",
      gapId: "g1",
      outcome: { verdict: "fail", missingElements: ["alasan"], confidence: 0.8 },
      answerText: "x",
    })!;
    expect(scaffold.phase).toBe("verify_failed_scaffold");
    expect(findGap(scaffold.state, "g1")).toMatchObject({ status: "in_progress", turn_no: 2, attempts: 2 });

    const explain = planTutorTurn(state([verifying({ turn_no: 2, verification_turn: 2 })], 1, true), {
      kind: "verification",
      gapId: "g1",
      outcome: { verdict: "fail", missingElements: [], confidence: null, contaminated: true },
      answerText: "x",
    })!;
    expect(explain.phase).toBe("verify_failed_explain");
    expect(explain.events[0].payload).toMatchObject({ contaminated: true, confidence: null, verdict: "fail" });
    const folded = foldTutorReply(explain.state, explain, "Penjelasan + transfer");
    expect(findGap(folded.state, "g1")!.last_explanation).toBe("Penjelasan + transfer");
  });

  it("a verification fail at the ceiling plans exhausted", () => {
    const p = planTutorTurn(state([verifying({ attempts: 5 })], 1, true), {
      kind: "verification",
      gapId: "g1",
      outcome: { verdict: "fail", missingElements: [] },
      answerText: "x",
    })!;
    expect(p.phase).toBe("exhausted");
    expect(findGap(p.state, "g1")!.status).toBe("exhausted");
  });

  it("rejects a decision whose stage no longer matches the fresh row", () => {
    expect(
      planTutorTurn(state([awaiting()], 1, true), {
        kind: "verification",
        gapId: "g1",
        outcome: { verdict: "pass", missingElements: [] },
        answerText: "x",
      }),
    ).toBeNull();
    expect(
      planTutorTurn(state([verifying()], 1, true), {
        kind: "attempt",
        gapId: "g1",
        outcome: { verdict: "pass", missingElements: [] },
      }),
    ).toBeNull();
  });

  it("a drive turn on a verifying gap whose question was never delivered re-plans verify_ask", () => {
    const p = planTutorTurn(state([verifying({ awaiting_evidence: false })], 1, true), {
      kind: "drive",
      studentMessage: "lanjut",
    })!;
    expect(p.phase).toBe("verify_ask");
    expect(findGap(p.state, "g1")!.status).toBe("verifying");
  });

  it("buildJudgeCriterion judges a verification answer against the verification question", () => {
    const c = buildJudgeCriterion(
      gap({
        descriptor: "d",
        source_questions: [{ question_id: "q-1", question_prompt: "Soal asli" }],
      }),
      "jawaban",
      { verificationQuestion: Q },
    );
    expect(c.sourceQuestions).toEqual([{ questionPrompt: Q, answerReference: null }]);
    expect(c.descriptor).toBe("d");
  });

  it("buildVerificationInput carries descriptor, labels, source questions and the last explanation", () => {
    expect(
      buildVerificationInput(
        gap({
          checkpoint_label: "CP",
          topic_label: "Topik",
          descriptor: "d",
          last_explanation: "penjelasan",
          source_questions: [{ question_id: "q-1", question_prompt: "Soal", answer_reference: "acuan" }],
        }),
      ),
    ).toEqual({
      descriptor: "d",
      checkpointLabel: "CP",
      topicLabel: "Topik",
      sourceQuestions: [{ questionPrompt: "Soal", answerReference: "acuan" }],
      lastExplanation: "penjelasan",
    });
  });
});

describe("core tutoring events — the teacher timeline (§7)", () => {
  const inProgress = (overrides: Partial<RuntimeGap> = {}) =>
    gap({ status: "in_progress", turn_no: 1, awaiting_evidence: true, ...overrides });

  it("an attempt drafts attempt_submitted then judged with the rung the judge saw", () => {
    const p = planAttemptTurn(state([inProgress({ attempts: 2, turn_no: 2 })]), "g1", {
      verdict: "fail",
      missingElements: ["bukti", "akibat"],
      confidence: 0.4,
    });

    expect(p.events).toEqual([
      { gap_id: "g1", type: "attempt_submitted", actor: "student", payload: { attempt_no: 3 } },
      {
        gap_id: "g1",
        type: "judged",
        actor: "judge",
        payload: {
          verdict: "fail",
          turn_no: 2,
          missing_elements: ["bukti", "akibat"],
          confidence: 0.4,
        },
      },
    ]);
  });

  it("an exhausted gap drafts exhausted with the reason that stopped the ladder", () => {
    const byCeiling = planAttemptTurn(state([inProgress({ attempts: 5, turn_no: 2 })]), "g1", {
      verdict: "fail",
      missingElements: [],
    });
    expect(byCeiling.events.map((e) => e.type)).toEqual([
      "attempt_submitted",
      "judged",
      "exhausted",
    ]);
    expect(byCeiling.events[2].payload).toEqual({ reason: "attempt_ceiling", attempts: 6 });

    const byTurn3 = planAttemptTurn(state([inProgress({ attempts: 2, turn_no: 3, turn3_fails: 1 })]), "g1", {
      verdict: "fail",
      missingElements: [],
    });
    expect(byTurn3.events[2].payload).toEqual({
      reason: "turn3_followup_failed",
      attempts: 3,
    });
  });

  it("a tutor question folds into an evidence_requested trace", () => {
    const s = state([inProgress({ awaiting_evidence: false })]);
    const r = foldTutorReply(s, plan({ phase: "probe", state: s }), "Apa bukti utamamu?");
    expect(r.events).toEqual([
      { gap_id: "g1", type: "evidence_requested", actor: "tutor", payload: { prompt_text: "Apa bukti utamamu?", turn_no: 1 } },
    ]);
  });

  it("an explain_transfer reply drafts explanation_given before evidence_requested", () => {
    const s = state([inProgress({ awaiting_evidence: false })]);
    const r = foldTutorReply(s, plan({ phase: "explain_transfer", state: s }), "Begini caranya...");
    expect(r.events.map((e) => e.type)).toEqual(["explanation_given", "evidence_requested"]);
    expect(r.events[0].payload).toEqual({ explanation_text: "Begini caranya...", turn_no: 3 });
  });
});

// ---- Scope 2: challenge planning (mastered-at-assessment checkpoints) ------

function passedGap(overrides: Partial<RuntimeGap> = {}): RuntimeGap {
  return gap({
    gap_id: "cp",
    status: "passed",
    assessment_mastery: "mastered",
    checkpoint_label: "Konsep A",
    ...overrides,
  });
}

describe("challenge turns — planDriveTurn / planVerificationTurn", () => {
  it("a drive turn on a passed checkpoint with a generated question plans challenge_ask", () => {
    const p = planDriveTurn(state([passedGap()]), "lanjut", {
      gapId: "cp",
      question: "Terapkan konsep ini pada data baru.",
    });
    expect(p.phase).toBe("challenge_ask");
    expect(p.activeGapId).toBe("cp");
    expect(p.expectsAnswer).toBe(true);
    const g = findGap(p.state, "cp")!;
    expect(g.status).toBe("verifying");
    expect(g.verification_question).toBe("Terapkan konsep ini pada data baru.");
  });

  it("planTutorTurn carries the drive challenge through the fresh-row re-plan", () => {
    const dec: TutorDecision = {
      kind: "drive",
      studentMessage: "lanjut",
      challenge: { gapId: "cp", question: "Q baru?" },
    };
    const p = planTutorTurn(state([passedGap()]), dec)!;
    expect(p.phase).toBe("challenge_ask");
    expect(findGap(p.state, "cp")!.verification_question).toBe("Q baru?");
  });

  it("a challenge for a DIFFERENT gap than the fresh selection is ignored (closes, no wrong question)", () => {
    const p = planTutorTurn(state([passedGap()]), {
      kind: "drive",
      studentMessage: "lanjut",
      challenge: { gapId: "other", question: "Q?" },
    })!;
    expect(p.phase).toBe("closed");
    expect(p.expectsAnswer).toBe(false);
    expect(findGap(p.state, "cp")!.status).toBe("closed");
    expect(p.events.map((e) => e.type)).toContain("verification_skipped");
  });

  it("folding the challenge_ask reply sets awaiting_evidence and traces verification_asked", () => {
    const p = planDriveTurn(state([passedGap()]), "lanjut", { gapId: "cp", question: "Q uji?" });
    const folded = foldTutorReply(p.state, p, "Yuk jawab pertanyaan uji ini.");
    const g = findGap(folded.state, "cp")!;
    expect(g.awaiting_evidence).toBe(true);
    expect(folded.events.map((e) => e.type)).toContain("verification_asked");
  });

  it("a challenge pass plans challenge_passed and closes", () => {
    const p = planVerificationTurn(
      state([passedGap({ status: "verifying", awaiting_evidence: true, verification_question: "Q?" })]),
      "cp",
      { verdict: "pass", missingElements: [] },
      "jawaban",
    );
    expect(p.phase).toBe("challenge_passed");
    expect(p.expectsAnswer).toBe(false);
    expect(findGap(p.state, "cp")!.status).toBe("closed");
  });

  it("a challenge fail below the cap plans challenge_failed and re-tutors", () => {
    const p = planVerificationTurn(
      state([passedGap({ status: "verifying", awaiting_evidence: true, verification_question: "Q?" })]),
      "cp",
      { verdict: "fail", missingElements: ["alasan"] },
      "jawaban",
    );
    expect(p.phase).toBe("challenge_failed");
    expect(p.expectsAnswer).toBe(true);
    const g = findGap(p.state, "cp")!;
    expect(g.status).toBe("in_progress");
    expect(g.challenge_attempts).toBe(1);
  });

  it("a third challenge fail plans exhausted AND traces the exhausted event", () => {
    const p = planVerificationTurn(
      state([
        passedGap({
          status: "verifying",
          awaiting_evidence: true,
          verification_question: "Q?",
          challenge_attempts: 2,
        }),
      ]),
      "cp",
      { verdict: "fail", missingElements: [] },
      "jawaban",
    );
    expect(p.phase).toBe("exhausted");
    expect(findGap(p.state, "cp")!.status).toBe("exhausted");
    // M2: binderlab-api's projection maps `verification_judged{fail}` to
    // `in_progress`, so the exhausted event must ride along — otherwise the
    // tutoring_gaps row stalls at in_progress until the session completes.
    const ex = p.events.find((e) => e.type === "exhausted");
    expect(ex).toBeDefined();
    expect(ex!.payload).toMatchObject({ reason: "challenge_attempt_cap", attempts: 3 });
  });

  it("a mastered checkpoint re-tutored to a pass plans a NEW challenge_ask", () => {
    const p = planAttemptTurn(
      // The close-loop question generator runs after a ladder pass; the pass on a
      // mastered checkpoint therefore becomes its next CHALLENGE question.
      state([passedGap({ status: "in_progress", turn_no: 1, awaiting_evidence: true })], 1, true),
      "cp",
      { verdict: "pass", missingElements: [], verificationQuestion: "Q challenge baru?" },
    );
    expect(p.phase).toBe("challenge_ask");
    expect(findGap(p.state, "cp")!.verification_question).toBe("Q challenge baru?");
  });
});

describe("challenge re-plan after an interrupted ask", () => {
  it("a drive turn on a verifying mastered gap whose question was never delivered re-plans challenge_ask", () => {
    // The pre-stream write stored the challenge question but the stream died
    // before the fold, so awaiting_evidence is still false. The next drive turn
    // must re-send the SAME challenge question (never Socratic tutoring).
    const p = planDriveTurn(
      state([
        passedGap({
          status: "verifying",
          awaiting_evidence: false,
          verification_question: "Q tersimpan?",
        }),
      ]),
      "lanjut",
    );
    expect(p.phase).toBe("challenge_ask");
    expect(p.expectsAnswer).toBe(true);
    expect(findGap(p.state, "cp")!.verification_question).toBe("Q tersimpan?");
  });

  it("a drive turn on a verifying NON-mastered gap still re-plans verify_ask", () => {
    const p = planDriveTurn(
      state([gap({ status: "verifying", awaiting_evidence: false, verification_question: "Q cek?" })]),
      "lanjut",
    );
    expect(p.phase).toBe("verify_ask");
  });
});
