// @lat: [[14-ai-agents]]
import { externalGapId, findGap, type RuntimeGap, type TutorRuntimeState } from "./tutorStateMachine";

/**
 * The events binderr_be reports to binderlab. Two families share one queue and
 * one receiver:
 *  - the tutoring ladder itself (`attempt_submitted` → `judged`, plus the
 *    question/explanation trace and the terminal outcomes), which is what fills
 *    the teacher timeline for EVERY gap; and
 *  - close-loop question verification (`verification_*`), emitted only when the
 *    assessment enables `close_loop_q_verification`.
 *
 * `eventProjection.ts` on the binderlab side projects attempt_submitted/judged/
 * skipped/exhausted/disputed onto `tutoring_gaps`; the rest are trace-only.
 */
export type TutorEventType =
  | "attempt_submitted"
  | "judged"
  | "evidence_requested"
  | "explanation_given"
  | "exhausted"
  | "skipped"
  | "disputed"
  | "verification_asked"
  | "verification_judged"
  | "verification_skipped";

export type TutorEventActor = "tutor" | "student" | "judge" | "system";

export interface TutorEventDraft {
  gap_id: string;
  type: TutorEventType;
  actor: TutorEventActor;
  payload: Record<string, unknown>;
}

export interface TutorEvent {
  gap_id: string;
  seq: number;
  type: TutorEventType;
  actor: TutorEventActor;
  occurred_at: string;
  payload: Record<string, unknown>;
}

// --- Tutoring-ladder events (the timeline the teacher reads) -----------------

/**
 * Student answer received (before judging). The receiver reads
 * `payload.attempt_no` → `attempts` and sets `status=in_progress`, so
 * `attempt_no` is REQUIRED.
 */
export function attemptSubmittedDraft(
  gapId: string,
  args: { attemptNo: number },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "attempt_submitted",
    actor: "student",
    payload: { attempt_no: args.attemptNo },
  };
}

/**
 * Judge verdict. The receiver reads `payload.verdict` and, on pass,
 * `payload.turn_no` → `closing_turn` + `independent = turn_no < 3`, so both are
 * REQUIRED. A contaminated auto-fail is `verdict:"fail"` + `contaminated:true`.
 */
export function judgedDraft(
  gapId: string,
  args: {
    verdict: "pass" | "fail";
    turnNo: number;
    missingElements: string[];
    confidence?: number | null;
    downgraded?: boolean;
    contaminated?: boolean;
  },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "judged",
    actor: "judge",
    payload: {
      verdict: args.verdict,
      turn_no: args.turnNo,
      missing_elements: args.missingElements,
      ...(args.confidence != null ? { confidence: args.confidence } : {}),
      ...(args.downgraded ? { downgraded: true } : {}),
      ...(args.contaminated ? { contaminated: true } : {}),
    },
  };
}

/** Tutor asked a question. Trace only — not projected. */
export function evidenceRequestedDraft(
  gapId: string,
  args: { promptText: string; turnNo: number },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "evidence_requested",
    actor: "tutor",
    payload: { prompt_text: args.promptText, turn_no: args.turnNo },
  };
}

/** Turn-3 explanation delivered. Trace only — not projected. */
export function explanationGivenDraft(
  gapId: string,
  args: { explanationText: string },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "explanation_given",
    actor: "tutor",
    payload: { explanation_text: args.explanationText, turn_no: 3 },
  };
}

/** Gap force-ended. The receiver sets `status=exhausted`. */
export function exhaustedDraft(
  gapId: string,
  args: {
    reason: "turn3_followup_failed" | "attempt_ceiling" | "challenge_attempt_cap";
    attempts: number;
  },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "exhausted",
    actor: "system",
    payload: { reason: args.reason, attempts: args.attempts },
  };
}

/** Student pressed "Lewati". The receiver sets `status=skipped`. */
export function skippedDraft(gapId: string): TutorEventDraft {
  return { gap_id: gapId, type: "skipped", actor: "student", payload: {} };
}

/** Student pressed "Ajukan keberatan". The receiver sets `status=disputed`. */
export function disputedDraft(
  gapId: string,
  args?: { reason?: string | null },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "disputed",
    actor: "student",
    payload: { ...(args?.reason ? { reason: args.reason } : {}) },
  };
}

// --- Close-loop verification events (flag-gated) -----------------------------

export function verificationAskedDraft(
  gapId: string,
  args: { promptText: string; turnNo: number },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "verification_asked",
    actor: "tutor",
    payload: { prompt_text: args.promptText, turn_no: args.turnNo },
  };
}

export function verificationJudgedDraft(
  gapId: string,
  args: { answerText: string; verdict: "pass" | "fail"; confidence: number | null; contaminated: boolean },
): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "verification_judged",
    actor: "judge",
    payload: {
      answer_text: args.answerText,
      verdict: args.verdict,
      confidence: args.confidence,
      contaminated: args.contaminated,
    },
  };
}

export function verificationSkippedDraft(gapId: string, args: { reason: string }): TutorEventDraft {
  return {
    gap_id: gapId,
    type: "verification_skipped",
    actor: "system",
    payload: { reason: args.reason },
  };
}

export function stampGapEvents(
  state: TutorRuntimeState,
  drafts: TutorEventDraft[],
  occurredAt: Date,
): { state: TutorRuntimeState; events: TutorEvent[] } {
  let next = state;
  const events: TutorEvent[] = [];
  for (const draft of drafts) {
    const gap = findGap(next, draft.gap_id);
    if (!gap || !gap.binderlab_gap_id) continue;
    const seq = gap.event_seq ?? 1;
    const bumped: RuntimeGap = { ...gap, event_seq: seq + 1 };
    next = { ...next, gaps: next.gaps.map((g) => (g.gap_id === gap.gap_id ? bumped : g)) };
    events.push({
      gap_id: externalGapId(gap),
      seq,
      type: draft.type,
      actor: draft.actor,
      occurred_at: occurredAt.toISOString(),
      payload: draft.payload,
    });
  }
  return { state: next, events };
}

export function readPendingEvents(raw: unknown): TutorEvent[] {
  return Array.isArray(raw) ? (raw as TutorEvent[]) : [];
}

function eventKey(e: Pick<TutorEvent, "gap_id" | "seq">): string {
  return `${e.gap_id}#${e.seq}`;
}

export function withoutDelivered(pending: TutorEvent[], delivered: TutorEvent[]): TutorEvent[] {
  const acked = new Set(delivered.map(eventKey));
  return pending.filter((e) => !acked.has(eventKey(e)));
}
