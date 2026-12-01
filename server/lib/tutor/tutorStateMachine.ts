// @lat: [[14-ai-agents]]
/**
 * The per-gap tutoring state machine (docs §2 escalation ladder). PURE: takes
 * the persisted runtime state (`tutor_conversations.gaps`) and inputs and returns
 * the NEXT state. No Prisma, no provider, no clock — AiChatService is a thin
 * orchestrator over this. (v0 emits no outbound events; the runtime state itself
 * is the durable record, snapshotted to Binderlab only via `/complete`.)
 *
 * Turn vs attempt (§2, locked here):
 *   - `turn_no`  = escalation rung (0 = untouched, 1 probe, 2 scaffold, 3
 *                  explain+transfer). Rises ONLY when a fail closes a rung.
 *   - `attempts` = total judged answers (incl. contaminated auto-fails). Rises on
 *                  EVERY attempt, at any rung.
 *   - `attempt_ceiling` = cross-rung emergency brake.
 */

import { TUTORING_CHALLENGE_ATTEMPT_CAP, TUTORING_POLICY } from "./tutorPolicy";
import type { HandoffGap } from "./tutorConversationState";

export const TERMINAL_STATUSES = [
  "closed",
  "exhausted",
  "skipped",
  "disputed",
  "abandoned",
] as const;
export type TerminalStatus = (typeof TERMINAL_STATUSES)[number];
/**
 * `passed` = a checkpoint the student already mastered at the assessment (Scope
 * 2). It is neither terminal nor active: the drive turn selects it, then
 * `beginGapTurn` moves it to `verifying` for the challenge question.
 */
export type GapStatus =
  | "open"
  | "in_progress"
  | "verifying"
  | "passed"
  | TerminalStatus;

export function isTerminalStatus(status: string): status is TerminalStatus {
  return (TERMINAL_STATUSES as readonly string[]).includes(status);
}

export function isActiveStatus(status: string): boolean {
  return status === "in_progress" || status === "verifying";
}

/** A gap with the full §2.4 runtime fields attached (widens the init type). */
export type RuntimeGap = HandoffGap & {
  status: GapStatus;
  turn_no: number;
  attempts: number;
  awaiting_evidence: boolean;
  last_verdict?: "pass" | "fail" | null;
  last_missing?: string[];
  closing_turn?: number | null;
  independent?: boolean | null;
  /** Local counter: fails recorded AT turn 3. Second one → exhausted. */
  turn3_fails?: number;
  /** The tutor's last turn-3 explanation, for the next verbatim check. */
  last_explanation?: string | null;
  verification_question?: string | null;
  verification_turn?: number | null;
  /**
   * How many times the student has FAILED the challenge question for a
   * checkpoint they already mastered at the assessment (Scope 2). The third
   * failure exhausts the gap. Absent/0 on a normal (non-mastered) gap.
   */
  challenge_attempts?: number;
  event_seq?: number;
};

export interface TutorRuntimeState {
  next_seq: number;
  close_loop_q_verification: boolean;
  gaps: RuntimeGap[];
}

/** Outcome of judging (or the contaminated auto-fail) one attempt. */
export interface AttemptOutcome {
  verdict: "pass" | "fail";
  missingElements: string[];
  /** null for a contaminated auto-fail (judge not called). */
  confidence?: number | null;
  downgraded?: boolean;
  contaminated?: boolean;
  verificationQuestion?: string | null;
}

/** What the current student message means for this thread. */
export type StudentTurnKind =
  | { mode: "attempt"; gap: RuntimeGap }
  | { mode: "drive" };

/**
 * Coerce the persisted `tutor_conversations.gaps` JSON (typed `unknown` by
 * Prisma) into a {@link TutorRuntimeState}. Tolerates the schema default `[]`
 * and a bare gap array (legacy) by wrapping them with `next_seq: 1`.
 */
export function coerceRuntimeState(raw: unknown): TutorRuntimeState {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as { next_seq?: unknown; close_loop_q_verification?: unknown; gaps?: unknown };
    if (Array.isArray(o.gaps)) {
      return {
        next_seq: typeof o.next_seq === "number" && o.next_seq > 0 ? o.next_seq : 1,
        close_loop_q_verification: o.close_loop_q_verification === true,
        gaps: o.gaps as RuntimeGap[],
      };
    }
  }
  return { next_seq: 1, close_loop_q_verification: false, gaps: Array.isArray(raw) ? (raw as RuntimeGap[]) : [] };
}

// --- lookups ---------------------------------------------------------------

export function findGap(state: TutorRuntimeState, gapId: string): RuntimeGap | undefined {
  return state.gaps.find((g) => g.gap_id === gapId);
}

/** The gap currently being worked (status in_progress or verifying), or undefined. */
export function activeGap(state: TutorRuntimeState): RuntimeGap | undefined {
  return state.gaps.find((g) => isActiveStatus(g.status));
}

export function nonTerminalGaps(state: TutorRuntimeState): RuntimeGap[] {
  return state.gaps.filter((g) => !isTerminalStatus(g.status));
}

/** True once every gap is terminal — the session can complete. */
export function allGapsTerminal(state: TutorRuntimeState): boolean {
  return state.gaps.length > 0 && state.gaps.every((g) => isTerminalStatus(g.status));
}

/**
 * Classify the student's message: an ANSWER (when a gap is awaiting evidence) or
 * a DRIVE turn (selecting/continuing a gap, or accepting "move on"). The
 * conservative default (docs §8 G6): a message that arrives while awaiting
 * evidence is treated as an attempt and sent to the judge.
 */
export function classifyStudentTurn(state: TutorRuntimeState): StudentTurnKind {
  const gap = state.gaps.find((g) => isActiveStatus(g.status) && g.awaiting_evidence);
  return gap ? { mode: "attempt", gap } : { mode: "drive" };
}

// --- pure state helpers ----------------------------------------------------

function replaceGap(state: TutorRuntimeState, gap: RuntimeGap): TutorRuntimeState {
  return { ...state, gaps: state.gaps.map((g) => (g.gap_id === gap.gap_id ? gap : g)) };
}

/** The gap's parent topic id, or null on a legacy (pre-topic) row. */
function topicIdOf(gap: RuntimeGap): string | null {
  const v = (gap as Record<string, unknown>).topic_id;
  return typeof v === "string" && v.length > 0 ? v : null;
}

/**
 * The distinct topic ids in the order they first appear in the gap array. Because
 * the receiver flattens topics in `topic_order` (weakest-first) and preserves
 * checkpoint order, this array order already encodes topic precedence. A legacy
 * flat state (no topic_id) yields a single `null` bucket → flat behaviour.
 */
function orderedTopicIds(gaps: RuntimeGap[]): Array<string | null> {
  const seen = new Set<string | null>();
  const order: Array<string | null> = [];
  for (const g of gaps) {
    const tid = topicIdOf(g);
    if (!seen.has(tid)) {
      seen.add(tid);
      order.push(tid);
    }
  }
  return order;
}

/** The gap's parent topic label, or null when it carries none. */
function topicLabelOf(gap: RuntimeGap): string | null {
  const v = (gap as Record<string, unknown>).topic_label;
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/**
 * The topic id the student's DRIVE message NAMES, or undefined when it names
 * none. The opening chips send "…topik: {topic_label}.", so a pick is detected by
 * finding an open gap whose `topic_label` the message contains (case-insensitive).
 * The LONGEST matching label wins, so a topic whose label is a substring of
 * another ("Fungsi" vs "Fungsi Bijektif") can never shadow the more specific pick.
 */
function topicNamedIn(open: RuntimeGap[], message: string): string | null | undefined {
  const msg = message.toLowerCase();
  let best: { tid: string | null; len: number } | undefined;
  for (const g of open) {
    const label = topicLabelOf(g);
    if (!label) continue;
    if (msg.includes(label.toLowerCase()) && (!best || label.length > best.len)) {
      best = { tid: topicIdOf(g), len: label.length };
    }
  }
  return best?.tid;
}

/**
 * Choose which checkpoint-gap a DRIVE turn should work next — TOPIC-AWARE:
 *   1. a gap already in_progress/verifying (resume it — e.g. after an interrupted
 *      stream);
 *   2. else the topic the STUDENT PICKED, if the message names one (the opening
 *      chips let the student choose where to start) — its first OPEN checkpoint;
 *   3. else finish the RUNNING topic first: the first OPEN checkpoint (weakest-first)
 *      in the earliest topic that still has one, THEN advance to the next topic;
 *   4. only once every open checkpoint is done: the first `passed` checkpoint
 *      (Scope 2 — a checkpoint mastered at the assessment, now challenged).
 * Grouping is by `topic_id`; within a topic the flatten order is weakest-first, so
 * "first open in topic" is the weakest remaining checkpoint. A legacy flat state
 * (no topic labels) degrades to first-open. Returns undefined when no non-terminal
 * gap remains (→ session complete).
 */
export function chooseDriveGap(
  state: TutorRuntimeState,
  studentMessage: string,
): RuntimeGap | undefined {
  const inProgress = activeGap(state);
  if (inProgress) return inProgress;
  // Real gaps are tutored before any challenge; a challenge never pre-empts one.
  const open = state.gaps.filter((g) => g.status === "open");
  const picked = pickFromTopicAware(open, state.gaps, studentMessage);
  if (picked) return picked;
  const passed = state.gaps.filter((g) => g.status === "passed");
  return pickFromTopicAware(passed, state.gaps, studentMessage);
}

/** Topic-pick + running-topic-first selection over a candidate set. */
function pickFromTopicAware(
  candidates: RuntimeGap[],
  allGaps: RuntimeGap[],
  studentMessage: string,
): RuntimeGap | undefined {
  if (candidates.length === 0) return undefined;
  // Honour an explicit topic pick before the weakest-first default: drive the
  // first checkpoint of the topic the student named.
  const chosenTid = topicNamedIn(candidates, studentMessage);
  if (chosenTid !== undefined) {
    const first = candidates.find((g) => topicIdOf(g) === chosenTid);
    if (first) return first;
  }
  for (const tid of orderedTopicIds(allGaps)) {
    const next = candidates.find((g) => topicIdOf(g) === tid);
    if (next) return next;
  }
  return candidates[0];
}

/**
 * Begin (or resume) working a gap on a DRIVE turn: mark it in_progress and set
 * `turn_no` to 1 if it was still open. A checkpoint in `passed` (mastered at the
 * assessment, Scope 2) instead enters the CHALLENGE wait directly: status
 * `verifying` with no Socratic tutoring and no rung advance, so a failed
 * challenge can re-tutor from probe. Does NOT set `awaiting_evidence` — that
 * flips only once the tutor's question has actually been produced (see
 * {@link recordTutorQuestion}), so an interrupted stream never leaves a gap
 * "waiting" for an answer to a question that was never sent.
 */
export function beginGapTurn(
  state: TutorRuntimeState,
  gapId: string,
): { state: TutorRuntimeState; gap: RuntimeGap } {
  const gap = findGap(state, gapId);
  if (!gap) throw new Error(`beginGapTurn: unknown gap ${gapId}`);
  const isChallenge = gap.status === "passed";
  const next: RuntimeGap = {
    ...gap,
    status: isChallenge || gap.status === "verifying" ? "verifying" : "in_progress",
    // The challenge has no ladder rung: keep turn_no (0 for a freshly handed-off
    // mastered checkpoint) so a failed challenge restarts at the probe rung.
    turn_no: isChallenge ? gap.turn_no : gap.turn_no === 0 ? 1 : gap.turn_no,
    awaiting_evidence: false,
  };
  return { state: replaceGap(state, next), gap: next };
}

/**
 * Apply a judged (or contaminated) attempt to the active gap (docs §2
 * transitions). Increments `attempts`, records the verdict, and advances the
 * ladder / closes / exhausts. Sets `awaiting_evidence=false`; the tutor's
 * follow-up question, if any, is recorded separately after the reply is
 * generated. Returns the NEXT state (v0 emits no events).
 */
export function applyAttempt(
  state: TutorRuntimeState,
  gapId: string,
  outcome: AttemptOutcome,
): TutorRuntimeState {
  const gap = findGap(state, gapId);
  if (!gap) throw new Error(`applyAttempt: unknown gap ${gapId}`);

  const attempts = gap.attempts + 1;
  const turnNo = gap.turn_no;

  let next: RuntimeGap = {
    ...gap,
    attempts,
    awaiting_evidence: false,
    last_verdict: outcome.verdict,
    last_missing: outcome.verdict === "fail" ? outcome.missingElements : [],
  };

  if (outcome.verdict === "pass") {
    if (state.close_loop_q_verification && outcome.verificationQuestion) {
      next = {
        ...next,
        status: "verifying",
        verification_question: outcome.verificationQuestion,
        verification_turn: turnNo,
      };
      return replaceGap(state, next);
    }
    next = {
      ...next,
      status: "closed",
      closing_turn: turnNo,
      independent: turnNo < TUTORING_POLICY.max_turns,
    };
    return replaceGap(state, next);
  }

  return replaceGap(state, applyFail(gap, next));
}

function applyFail(gap: RuntimeGap, next: RuntimeGap): RuntimeGap {
  const attempts = next.attempts;
  const turnNo = gap.turn_no;
  if (attempts >= TUTORING_POLICY.attempt_ceiling) {
    return { ...next, status: "exhausted" };
  }

  if (turnNo < TUTORING_POLICY.max_turns) {
    // Advance to the next rung; the tutor's reply this turn is that question.
    return { ...next, status: "in_progress", turn_no: turnNo + 1 };
  }

  // fail at turn 3: one follow-up allowed, then exhaust.
  const turn3Fails = (gap.turn3_fails ?? 0) + 1;
  if (turn3Fails >= 2) {
    return { ...next, status: "exhausted", turn3_fails: turn3Fails };
  }
  return { ...next, status: "in_progress", turn_no: 3, turn3_fails: turn3Fails };
}

/**
 * Enter the challenge wait for a `passed` checkpoint with the question the
 * question-generator produced (Scope 2). Same shape as `verify_ask`: status
 * `verifying`, `verification_question` populated; `awaiting_evidence` still
 * flips only when the tutor's reply is folded (see {@link recordTutorQuestion}).
 */
export function beginChallengeTurn(
  state: TutorRuntimeState,
  gapId: string,
  question: string,
): { state: TutorRuntimeState; gap: RuntimeGap } {
  const begun = beginGapTurn(state, gapId);
  const next: RuntimeGap = {
    ...begun.gap,
    verification_question: question,
    verification_turn: begun.gap.turn_no,
  };
  return { state: replaceGap(begun.state, next), gap: next };
}

/**
 * Fallback when the challenge question could not be generated: close the
 * `passed` checkpoint instead of blocking the session on a question nobody can
 * ask (mirrors the close-loop "generation failed → close as before" behaviour).
 */
export function closeChallengeWithoutQuestion(
  state: TutorRuntimeState,
  gapId: string,
): TutorRuntimeState {
  const gap = findGap(state, gapId);
  if (!gap) throw new Error(`closeChallengeWithoutQuestion: unknown gap ${gapId}`);
  return replaceGap(state, {
    ...gap,
    status: "closed",
    closing_turn: gap.turn_no,
    awaiting_evidence: false,
  });
}

/**
 * Apply the judged answer to a no-hint agreement question (close-loop
 * verification or the Scope-2 checkpoint challenge).
 *
 * A normal gap's verification failure resumes the escalation ladder one rung up
 * (the pre-Scope-2 behaviour). A checkpoint the student already MASTERED at the
 * assessment (`assessment_mastery: "mastered"`) is instead in a CHALLENGE: a
 * failure counts against the 3-attempt cap — below the cap it re-tutors the
 * checkpoint (`in_progress`, ladder reset to probe), at the cap it `exhausted`
 * the gap.
 */
export function applyVerificationAnswer(
  state: TutorRuntimeState,
  gapId: string,
  outcome: AttemptOutcome,
): TutorRuntimeState {
  const gap = findGap(state, gapId);
  if (!gap) throw new Error(`applyVerificationAnswer: unknown gap ${gapId}`);

  const next: RuntimeGap = {
    ...gap,
    attempts: gap.attempts + 1,
    awaiting_evidence: false,
    last_verdict: outcome.verdict,
    last_missing: outcome.verdict === "fail" ? outcome.missingElements : [],
    verification_question: null,
    verification_turn: null,
  };

  if (outcome.verdict === "pass") {
    const closingTurn = gap.verification_turn ?? gap.turn_no;
    return replaceGap(state, {
      ...next,
      status: "closed",
      closing_turn: closingTurn,
      independent: closingTurn < TUTORING_POLICY.max_turns,
    });
  }

  // A mastered-at-assessment checkpoint is challenged, not tutored: a failure is
  // a challenge failure. Cap it, then re-tutor below the cap.
  if (gap.assessment_mastery === "mastered") {
    const challengeAttempts = (gap.challenge_attempts ?? 0) + 1;
    if (challengeAttempts >= TUTORING_CHALLENGE_ATTEMPT_CAP) {
      return replaceGap(state, {
        ...next,
        status: "exhausted",
        challenge_attempts: challengeAttempts,
      });
    }
    return replaceGap(state, {
      ...next,
      status: "in_progress",
      turn_no: 0,
      challenge_attempts: challengeAttempts,
    });
  }

  return replaceGap(state, applyFail(gap, next));
}

/**
 * Record that the tutor just asked a question for `gapId`, setting
 * `awaiting_evidence=true`. Called AFTER the reply text exists. On an explanation
 * reply the text is also stored as `last_explanation` for the next verbatim
 * check.
 *
 * `isExplanation` is passed IN (derived from the plan phase = `explain_transfer`)
 * rather than inferred from `turn_no >= max_turns`: a turn-3 CONTAMINATED scold
 * ("use your own words") also sits at turn 3 but is NOT an explanation — treating
 * it as one would overwrite `last_explanation` with the scold, letting a re-paste
 * of the real explanation slip past the n-gram check next turn (guardrail §6).
 *
 * No-op (returns the state unchanged) when the gap is terminal — a
 * closed/exhausted gap's reply is a hand-off sentence, not an evidence request.
 */
export function recordTutorQuestion(
  state: TutorRuntimeState,
  gapId: string,
  replyText: string,
  opts?: { isExplanation?: boolean },
): TutorRuntimeState {
  const gap = findGap(state, gapId);
  if (!gap) throw new Error(`recordTutorQuestion: unknown gap ${gapId}`);
  if (isTerminalStatus(gap.status)) return state;

  const isExplanation = opts?.isExplanation ?? false;
  const next: RuntimeGap = {
    ...gap,
    awaiting_evidence: true,
    ...(isExplanation ? { last_explanation: replyText } : {}),
  };
  return replaceGap(state, next);
}

/** Student UI actions that terminate a gap out-of-band (skip/dispute endpoints). */
export type GapAction = "skip" | "dispute";

/**
 * Apply a skip/dispute action from the student endpoints (docs §2.4 error
 * semantics). Returns the failure reason instead of throwing so the route can
 * map it: `not_found` → 404, `terminal` → 409. An in-flight turn is caught by
 * the repository's optimistic version lock (the primary control), not here.
 *
 * `reason` (dispute free-text) is accepted for API stability but not persisted
 * in v0 — it will ride the `disputed` event once outbound events are built.
 */
export function applyGapAction(
  state: TutorRuntimeState,
  gapId: string,
  action: GapAction,
  _opts?: { reason?: string | null },
):
  | { ok: true; state: TutorRuntimeState }
  | { ok: false; reason: "not_found" | "terminal" } {
  const gap = findGap(state, gapId);
  if (!gap) return { ok: false, reason: "not_found" };
  if (isTerminalStatus(gap.status)) return { ok: false, reason: "terminal" };

  const status: GapStatus = action === "skip" ? "skipped" : "disputed";
  const next: RuntimeGap = { ...gap, status, awaiting_evidence: false };
  return { ok: true, state: replaceGap(state, next) };
}

export function externalGapId(gap: RuntimeGap): string {
  return gap.binderlab_gap_id ?? gap.gap_id;
}

/**
 * Snapshot for the `/complete` body's `final_gaps` (§ receiver CompleteBody). Each
 * entry carries its `topic_id` so Binderlab can emit the PER-TOPIC closure signal
 * (monitor topics-closed vs `exhausted`, the safety-net ratio) — grouping is done
 * downstream from this flat projection. `topic_id` is null on a legacy flat gap.
 */
export function finalGapsSnapshot(
  state: TutorRuntimeState,
): Array<{
  gap_id: string;
  topic_id: string | null;
  status: string;
  closing_turn: number | null;
  attempts: number;
  independent: boolean | null;
}> {
  return state.gaps.map((g) => ({
    gap_id: externalGapId(g),
    topic_id: topicIdOf(g),
    status: g.status,
    closing_turn: g.closing_turn ?? null,
    attempts: g.attempts,
    independent: g.independent ?? null,
  }));
}
