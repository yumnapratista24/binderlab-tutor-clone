// @lat: [[14-ai-agents]]
import {
  attemptSubmittedDraft,
  disputedDraft,
  evidenceRequestedDraft,
  exhaustedDraft,
  explanationGivenDraft,
  judgedDraft,
  readPendingEvents,
  skippedDraft,
  stampGapEvents,
  verificationAskedDraft,
  verificationSkippedDraft,
  withoutDelivered,
  type TutorEvent,
} from "@/lib/tutor/tutorEvents";
import { findGap, type RuntimeGap, type TutorRuntimeState } from "@/lib/tutor/tutorStateMachine";

const AT = new Date("2026-11-05T10:00:00.000Z");

function gap(id: string, overrides: Partial<RuntimeGap> = {}): RuntimeGap {
  return {
    gap_id: id,
    binderlab_gap_id: `lab-${id}`,
    status: "in_progress",
    turn_no: 1,
    attempts: 0,
    awaiting_evidence: false,
    ...overrides,
  } as RuntimeGap;
}

function state(gaps: RuntimeGap[]): TutorRuntimeState {
  return { next_seq: 4, close_loop_q_verification: true, gaps };
}

describe("stampGapEvents", () => {
  it("numbers events per gap from 1, uses the binderlab gap id, and leaves next_seq alone", () => {
    const drafts = [
      verificationAskedDraft("a", { promptText: "Q1", turnNo: 1 }),
      verificationSkippedDraft("b", { reason: "llm_error" }),
      verificationAskedDraft("a", { promptText: "Q2", turnNo: 2 }),
    ];
    const r = stampGapEvents(state([gap("a"), gap("b")]), drafts, AT);
    expect(r.events.map((e) => [e.gap_id, e.seq, e.type])).toEqual([
      ["lab-a", 1, "verification_asked"],
      ["lab-b", 1, "verification_skipped"],
      ["lab-a", 2, "verification_asked"],
    ]);
    expect(r.events[0]).toEqual({
      gap_id: "lab-a",
      seq: 1,
      type: "verification_asked",
      actor: "tutor",
      occurred_at: AT.toISOString(),
      payload: { prompt_text: "Q1", turn_no: 1 },
    });
    expect(findGap(r.state, "a")!.event_seq).toBe(3);
    expect(findGap(r.state, "b")!.event_seq).toBe(2);
    expect(r.state.next_seq).toBe(4);
  });

  it("continues from the gap's persisted counter", () => {
    const r = stampGapEvents(state([gap("a", { event_seq: 7 })]), [verificationSkippedDraft("a", { reason: "x" })], AT);
    expect(r.events[0].seq).toBe(7);
    expect(findGap(r.state, "a")!.event_seq).toBe(8);
  });

  it("skips gaps that have no binderlab gap id (and unknown gaps)", () => {
    const s = state([gap("a", { binderlab_gap_id: null })]);
    const r = stampGapEvents(
      s,
      [verificationSkippedDraft("a", { reason: "x" }), verificationSkippedDraft("ghost", { reason: "x" })],
      AT,
    );
    expect(r.events).toEqual([]);
    expect(r.state).toBe(s);
  });
});

describe("core tutoring draft builders carry the receiver's load-bearing fields (§7)", () => {
  it("attempt_submitted carries attempt_no (projection reads it → attempts)", () => {
    expect(attemptSubmittedDraft("g1", { attemptNo: 3 })).toEqual({
      gap_id: "g1",
      type: "attempt_submitted",
      actor: "student",
      payload: { attempt_no: 3 },
    });
  });

  it("judged carries verdict + turn_no (required); flags only when truthy", () => {
    const d = judgedDraft("g1", {
      verdict: "fail",
      turnNo: 2,
      missingElements: ["bukti"],
      confidence: 0.5,
    });
    expect(d.actor).toBe("judge");
    expect(d.payload).toMatchObject({
      verdict: "fail",
      turn_no: 2,
      missing_elements: ["bukti"],
      confidence: 0.5,
    });
    expect(d.payload).not.toHaveProperty("downgraded");
    expect(d.payload).not.toHaveProperty("contaminated");

    const c = judgedDraft("g1", {
      verdict: "fail",
      turnNo: 3,
      missingElements: [],
      downgraded: true,
      contaminated: true,
    });
    expect(c.payload).toMatchObject({ downgraded: true, contaminated: true });
  });

  it("evidence_requested / explanation_given / exhausted / skipped / disputed shapes", () => {
    expect(evidenceRequestedDraft("g1", { promptText: "q", turnNo: 2 }).payload).toEqual({
      prompt_text: "q",
      turn_no: 2,
    });
    expect(explanationGivenDraft("g1", { explanationText: "penjelasan" }).payload).toEqual({
      explanation_text: "penjelasan",
      turn_no: 3,
    });
    expect(exhaustedDraft("g1", { reason: "attempt_ceiling", attempts: 6 }).payload).toEqual({
      reason: "attempt_ceiling",
      attempts: 6,
    });
    expect(skippedDraft("g1")).toEqual({
      gap_id: "g1",
      type: "skipped",
      actor: "student",
      payload: {},
    });
    expect(disputedDraft("g1", { reason: "grader salah" }).payload).toEqual({ reason: "grader salah" });
    expect(disputedDraft("g1").payload).toEqual({});
  });
});

describe("pending events helpers", () => {
  const ev = (gapId: string, seq: number): TutorEvent => ({
    gap_id: gapId,
    seq,
    type: "verification_skipped",
    actor: "system",
    occurred_at: AT.toISOString(),
    payload: {},
  });

  it("readPendingEvents tolerates the schema default and junk", () => {
    expect(readPendingEvents([])).toEqual([]);
    expect(readPendingEvents(null)).toEqual([]);
    expect(readPendingEvents({})).toEqual([]);
    expect(readPendingEvents([ev("a", 1)])).toEqual([ev("a", 1)]);
  });

  it("withoutDelivered drops only the acknowledged (gap_id, seq) pairs", () => {
    const pending = [ev("a", 1), ev("b", 1), ev("a", 2)];
    expect(withoutDelivered(pending, [ev("a", 1), ev("b", 1)])).toEqual([ev("a", 2)]);
  });
});
