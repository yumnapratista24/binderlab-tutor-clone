// @lat: [[14-ai-agents]]
/**
 * Pure per-turn planning that sits between the state machine and AiChatService,
 * so the chat service only does I/O (read thread, call judge, stream, persist,
 * report). Two entry points mirror the two turn kinds:
 *   - {@link planDriveTurn}   — no active answer: pick/continue a gap or complete.
 *   - {@link planAttemptTurn} — an answer arrived: apply the judged outcome.
 * {@link finalizeTutorReply} then folds the tutor's actual reply text back in
 * (setting awaiting_evidence). All functions are pure state transforms; the
 * close-loop verification events they draft are stamped by the caller.
 */

import type { JudgeCriterion, JudgeSourceQuestion } from "./tutorJudge";
import type { TutorPhaseKind } from "./tutorPromptTier";
import {
  attemptSubmittedDraft,
  evidenceRequestedDraft,
  exhaustedDraft,
  explanationGivenDraft,
  judgedDraft,
  verificationAskedDraft,
  verificationJudgedDraft,
  verificationSkippedDraft,
  type TutorEventDraft,
} from "./tutorEvents";
import type { VerificationFailureReason, VerificationInput } from "./tutorVerification";
import {
  applyAttempt,
  applyVerificationAnswer,
  beginChallengeTurn,
  beginGapTurn,
  chooseDriveGap,
  closeChallengeWithoutQuestion,
  findGap,
  recordTutorQuestion,
  type AttemptOutcome,
  type RuntimeGap,
  type TutorRuntimeState,
} from "./tutorStateMachine";
import { TUTORING_POLICY } from "./tutorPolicy";

export interface TutorTurnPlan {
  /** Machine phase for the reply the tutor is about to generate. */
  phase: TutorPhaseKind;
  /** The gap this turn is about, or null (offer/complete phases). */
  activeGapId: string | null;
  /** State AFTER the pre-stream mutation (attempt applied / gap begun). */
  state: TutorRuntimeState;
  /** Whether the reply is a question awaiting a new answer. */
  expectsAnswer: boolean;
  events: TutorEventDraft[];
}

/** A tolerant non-empty-string reader for a gap's snake_case JSON field. */
function gapString(gap: RuntimeGap, key: string): string | null {
  const v = (gap as Record<string, unknown>)[key];
  return typeof v === "string" && v.trim().length > 0 ? v : null;
}

/**
 * Extract the checkpoint's source-question prompts (+ any reference answers) from a
 * gap's `source_questions`. Tolerant: absent/malformed → []; entries with no prompt
 * text are dropped (the judge situates grading on whatever prompts survive).
 */
function readSourceQuestions(gap: RuntimeGap): JudgeSourceQuestion[] {
  const raw = (gap as Record<string, unknown>).source_questions;
  if (!Array.isArray(raw)) return [];
  const out: JudgeSourceQuestion[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const prompt = typeof o.question_prompt === "string" ? o.question_prompt : "";
    if (!prompt.trim()) continue;
    const ref = typeof o.answer_reference === "string" && o.answer_reference.trim()
      ? o.answer_reference
      : null;
    out.push({ questionPrompt: prompt, answerReference: ref });
  }
  return out;
}

/**
 * Build the judge input for a checkpoint-gap + the student's attempt THIS turn.
 * `studentAnswer` is the attempt being judged; the bar is the checkpoint DESCRIPTOR,
 * situated by its source-question prompts (+ reference answers). The student's
 * original assessment answer rides as context. All fields are tolerant — absent →
 * "" / [] / null. The judge remains blind to the transcript (no transcript passed).
 */
export function buildJudgeCriterion(
  gap: RuntimeGap,
  studentAnswer: string,
  opts: { verificationQuestion?: string | null } = {},
): JudgeCriterion {
  return {
    descriptor: gapString(gap, "descriptor") ?? "",
    checkpointLabel: checkpointLabelOf(gap),
    sourceQuestions: opts.verificationQuestion
      ? [{ questionPrompt: opts.verificationQuestion, answerReference: null }]
      : readSourceQuestions(gap),
    originalAnswer: gapString(gap, "student_answer"),
    studentAnswer,
  };
}

function checkpointLabelOf(gap: RuntimeGap): string {
  return gapString(gap, "checkpoint_label") ?? gapString(gap, "criterion_name") ?? gap.gap_id;
}

export function buildVerificationInput(gap: RuntimeGap): VerificationInput {
  return {
    descriptor: gapString(gap, "descriptor") ?? "",
    checkpointLabel: checkpointLabelOf(gap),
    topicLabel: gapString(gap, "topic_label"),
    sourceQuestions: readSourceQuestions(gap),
    lastExplanation: gap.last_explanation ?? null,
  };
}

/**
 * The challenge question the I/O layer generated for this DRIVE turn (Scope 2).
 * `gapId` is the `passed` checkpoint the pre-lock read selected; the planner
 * only uses the question when the FRESH selection is the same checkpoint, so a
 * concurrent turn can never attach a question to the wrong gap.
 */
export interface DriveChallengeQuestion {
  gapId: string;
  question: string;
}

/**
 * Plan a DRIVE turn (no active answer): select/continue a gap, or complete.
 *
 * When the selected checkpoint is `passed` (mastered at the assessment, Scope 2)
 * the turn becomes a CHALLENGE: status `verifying` with the pre-generated
 * question, and a fixed `challenge_ask` reply — no Socratic tutoring. If the
 * question could not be generated the checkpoint is closed instead of blocking
 * the session.
 */
export function planDriveTurn(
  state: TutorRuntimeState,
  studentMessage: string,
  challenge?: DriveChallengeQuestion | null,
): TutorTurnPlan {
  const gap = chooseDriveGap(state, studentMessage);
  if (!gap) {
    return {
      phase: "complete",
      activeGapId: null,
      state,
      expectsAnswer: false,
      events: [],
    };
  }

  if (gap.status === "passed") {
    const question =
      challenge && challenge.gapId === gap.gap_id ? challenge.question : null;
    if (!question) {
      // Generation failed: keep the pre-Scope-2 outcome (a mastered checkpoint is
      // already closed) instead of leaving the student stuck on a missing prompt.
      return {
        phase: "closed",
        activeGapId: gap.gap_id,
        state: closeChallengeWithoutQuestion(state, gap.gap_id),
        expectsAnswer: false,
        events: [verificationSkippedDraft(gap.gap_id, { reason: "llm_error" })],
      };
    }
    const begun = beginChallengeTurn(state, gap.gap_id, question);
    return {
      phase: "challenge_ask",
      activeGapId: begun.gap.gap_id,
      state: begun.state,
      expectsAnswer: true,
      events: [],
    };
  }

  const { state: next, gap: begun } = beginGapTurn(state, gap.gap_id);
  const phase: TutorPhaseKind =
    begun.status === "verifying"
      ? // A mastered checkpoint whose challenge question was never delivered
        // (interrupted stream) re-plans the CHALLENGE ask, not close-loop verify.
        begun.assessment_mastery === "mastered"
        ? "challenge_ask"
        : "verify_ask"
      : begun.turn_no >= TUTORING_POLICY.max_turns
        ? "explain_transfer"
        : begun.turn_no === 1
          ? "probe"
          : "ask_next";
  return {
    phase,
    activeGapId: begun.gap_id,
    state: next,
    expectsAnswer: true,
    events: [],
  };
}

/**
 * The decision a turn has already made, captured BEFORE the optimistic-lock
 * write so it can be re-applied against the freshest row inside the mutate
 * callback (see {@link planTutorTurn}). For an attempt this carries the judged
 * outcome — the judge is called once, never re-run on a lock retry.
 */
export type TutorDecision =
  | {
      kind: "attempt";
      gapId: string;
      outcome: AttemptOutcome;
      verificationSkipped?: VerificationFailureReason | null;
    }
  | { kind: "verification"; gapId: string; outcome: AttemptOutcome; answerText: string }
  | {
      kind: "drive";
      studentMessage: string;
      /** Scope 2: pre-generated question for a selected `passed` checkpoint. */
      challenge?: DriveChallengeQuestion | null;
    };

/**
 * Re-plan a turn against a FRESH state read (the optimistic-lock mutate reads the
 * row again on every attempt). Returns null when the fresh row no longer admits
 * this decision — a concurrent skip/dispute/turn terminalized or advanced the
 * gap — so the caller fails closed instead of clobbering the winner's state. A
 * drive turn always re-plans cleanly (it simply reflects whatever gap is now
 * current).
 */
export function planTutorTurn(
  state: TutorRuntimeState,
  decision: TutorDecision,
): TutorTurnPlan | null {
  if (decision.kind === "drive") {
    return planDriveTurn(state, decision.studentMessage, decision.challenge);
  }
  const gap = findGap(state, decision.gapId);
  if (!gap || !gap.awaiting_evidence) return null;
  if (decision.kind === "verification") {
    if (gap.status !== "verifying") return null;
    return planVerificationTurn(state, decision.gapId, decision.outcome, decision.answerText);
  }
  if (gap.status !== "in_progress") return null;
  const plan = planAttemptTurn(state, decision.gapId, decision.outcome);
  if (decision.verificationSkipped && state.close_loop_q_verification && findGap(plan.state, decision.gapId)?.status === "closed") {
    plan.events.push(verificationSkippedDraft(decision.gapId, { reason: decision.verificationSkipped }));
  }
  return plan;
}

/** Plan an ATTEMPT turn: apply the judged (or contaminated) outcome to the gap. */
export function planAttemptTurn(
  state: TutorRuntimeState,
  gapId: string,
  outcome: AttemptOutcome,
): TutorTurnPlan {
  const before = findGap(state, gapId);
  const next = applyAttempt(state, gapId, outcome);
  const gap = findGap(next, gapId);
  if (!gap) throw new Error(`planAttemptTurn: gap ${gapId} vanished`);

  // The attempt itself is the timeline's core: the answer that was judged and
  // the verdict it produced, plus the terminal `exhausted` outcome when the
  // ladder gives up. `before` supplies the rung/attempt number the judge saw.
  const events: TutorEventDraft[] = [];
  if (before) {
    events.push(attemptSubmittedDraft(gapId, { attemptNo: before.attempts + 1 }));
    events.push(
      judgedDraft(gapId, {
        verdict: outcome.verdict,
        turnNo: before.turn_no,
        missingElements: outcome.missingElements,
        confidence: outcome.confidence ?? null,
        downgraded: outcome.downgraded,
        contaminated: outcome.contaminated,
      }),
    );
    if (gap.status === "exhausted") {
      events.push(
        exhaustedDraft(gapId, {
          reason:
            gap.attempts >= TUTORING_POLICY.attempt_ceiling
              ? "attempt_ceiling"
              : "turn3_followup_failed",
          attempts: gap.attempts,
        }),
      );
    }
  }

  let phase: TutorPhaseKind;
  let expectsAnswer: boolean;
  if (gap.status === "verifying") {
    // Scope 2: a mastered checkpoint re-tutored to a pass gets a NEW challenge
    // question, not a close-loop verification question.
    phase = gap.assessment_mastery === "mastered" ? "challenge_ask" : "verify_ask";
    expectsAnswer = true;
  } else if (gap.status === "closed") {
    phase = "closed";
    expectsAnswer = false;
  } else if (gap.status === "exhausted") {
    phase = "exhausted";
    expectsAnswer = false;
  } else if (outcome.contaminated) {
    phase = "contaminated";
    expectsAnswer = true;
  } else {
    phase = gap.turn_no >= TUTORING_POLICY.max_turns ? "explain_transfer" : "ask_next";
    expectsAnswer = true;
  }
  return { phase, activeGapId: gapId, state: next, expectsAnswer, events };
}

export function planVerificationTurn(
  state: TutorRuntimeState,
  gapId: string,
  outcome: AttemptOutcome,
  answerText: string,
): TutorTurnPlan {
  const next = applyVerificationAnswer(state, gapId, outcome);
  const gap = findGap(next, gapId);
  if (!gap) throw new Error(`planVerificationTurn: gap ${gapId} vanished`);

  const events = [
    verificationJudgedDraft(gapId, {
      answerText,
      verdict: outcome.verdict,
      confidence: outcome.confidence ?? null,
      contaminated: outcome.contaminated ?? false,
    }),
  ];
  // Scope 2: a mastered-at-assessment checkpoint is challenged, not verified on
  // the ladder — its phases/labels differ even though the state transition shape
  // is shared.
  const isChallenge = gap.assessment_mastery === "mastered";
  if (gap.status === "closed") {
    return {
      phase: isChallenge ? "challenge_passed" : "verify_passed",
      activeGapId: gapId,
      state: next,
      expectsAnswer: false,
      events,
    };
  }
  if (gap.status === "exhausted") {
    // Scope 2: the challenge's 3rd failure force-ends the checkpoint. The
    // `verification_judged` event only projects to `in_progress`, so emit the
    // dedicated `exhausted` event too (mirrors planAttemptTurn's ladder exhaust)
    // — otherwise binderlab keeps the row `in_progress` until session complete.
    events.push(
      exhaustedDraft(gapId, {
        reason: isChallenge ? "challenge_attempt_cap" : "attempt_ceiling",
        attempts: isChallenge ? gap.challenge_attempts ?? 0 : gap.attempts,
      }),
    );
    return { phase: "exhausted", activeGapId: gapId, state: next, expectsAnswer: false, events };
  }
  if (isChallenge) {
    return { phase: "challenge_failed", activeGapId: gapId, state: next, expectsAnswer: true, events };
  }
  const phase: TutorPhaseKind =
    gap.turn_no >= TUTORING_POLICY.max_turns ? "verify_failed_explain" : "verify_failed_scaffold";
  return { phase, activeGapId: gapId, state: next, expectsAnswer: true, events };
}

function isExplanationPhase(phase: TutorPhaseKind): boolean {
  return phase === "explain_transfer" || phase === "verify_failed_explain";
}

/**
 * Fold the tutor's actual reply text into a state: when the reply is a question
 * (expectsAnswer), set awaiting_evidence (and refresh last_explanation ONLY on an
 * `explain_transfer` / `verify_failed_explain` reply — never on a turn-3
 * contaminated scold, which also sits at turn 3). Otherwise the state is unchanged.
 *
 * Takes the state EXPLICITLY (not `plan.state`) so the post-stream write can fold
 * the reply into the freshest row under the optimistic lock — a concurrent
 * skip/dispute between the pre- and post-stream writes must not be clobbered.
 * `recordTutorQuestion` no-ops on a terminal gap, so a gap skipped mid-stream is
 * left terminal rather than resurrected as awaiting_evidence.
 */
export function foldTutorReply(
  state: TutorRuntimeState,
  plan: TutorTurnPlan,
  replyText: string,
): { state: TutorRuntimeState; events: TutorEventDraft[] } {
  if (plan.expectsAnswer && plan.activeGapId) {
    const next = recordTutorQuestion(state, plan.activeGapId, replyText, {
      isExplanation: isExplanationPhase(plan.phase),
    });
    const gap = findGap(next, plan.activeGapId);
    if (!gap) return { state: next, events: [] };

    // The verification/challenge question is its own trace event; every other
    // question the tutor asks is the `evidence_requested` entry the teacher
    // timeline shows.
    if (
      (plan.phase === "verify_ask" || plan.phase === "challenge_ask") &&
      gap.status === "verifying" &&
      gap.verification_question
    ) {
      return {
        state: next,
        events: [
          verificationAskedDraft(gap.gap_id, {
            promptText: gap.verification_question,
            turnNo: gap.turn_no,
          }),
        ],
      };
    }

    const events: TutorEventDraft[] = [];
    if (isExplanationPhase(plan.phase)) {
      events.push(explanationGivenDraft(gap.gap_id, { explanationText: replyText }));
    }
    events.push(
      evidenceRequestedDraft(gap.gap_id, { promptText: replyText, turnNo: gap.turn_no }),
    );
    return { state: next, events };
  }
  return { state, events: [] };
}

/** Fold the reply into the plan's own state (the non-concurrent convenience). */
export function finalizeTutorReply(
  plan: TutorTurnPlan,
  replyText: string,
): { state: TutorRuntimeState; events: TutorEventDraft[] } {
  return foldTutorReply(plan.state, plan, replyText);
}
