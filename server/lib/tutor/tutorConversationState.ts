/**
 * Pure helpers for initializing a tutor conversation from a §2.3 handoff payload.
 * Kept side-effect free so the runtime-state shape and the opening text are
 * unit-testable without a DB. The §2.4 runtime reads/advances this state; here
 * we only INITIALIZE it.
 */

/**
 * A source question a checkpoint covers — the prompt the student answered plus an
 * optional reference answer. Fed (flattened) to both the tutor prompt and the judge.
 */
export interface HandoffSourceQuestion {
  question_id: string;
  question_prompt: string;
  answer_reference?: string | null;
}

/** A weak source question inside a checkpoint (low score, for the tutor to highlight). */
export interface HandoffWeakSourceRef {
  question_id: string;
  question_prompt: string;
  score: number;
  criterion_feedback?: string | null;
}

/**
 * One CHECKPOINT as it arrives inside a topic (TOPIK → CHECKPOINT model, revisi
 * 2026-09-16). A checkpoint is an LLM-defined unit of mastery derived from the
 * question material — NOT a rubric criterion. `descriptor` is the scholarly bar the
 * judge grades against; `source_questions` are the questions it spans;
 * `weak_source_refs` are the low-scoring ones the tutor highlights.
 * `assessment_mastery` is the IMMUTABLE result of the initial assessment: it
 * seeds the runtime status ("mastered" → `passed` when the challenge switch is
 * on, else `closed`; "gap" → `open`) and never changes afterwards.
 */
export interface HandoffCheckpoint {
  checkpoint_id: string;
  checkpoint_label: string;
  descriptor: string;
  assessment_mastery: "gap" | "mastered";
  source_questions?: HandoffSourceQuestion[];
  weak_source_refs?: HandoffWeakSourceRef[];
  student_answer?: string | null;
  criterion_feedback?: string | null;
  [key: string]: unknown;
}

/** One TOPIC (LLM cluster of concepts over the questions) carrying its checkpoints. */
export interface HandoffTopic {
  topic_id: string;
  topic_label: string;
  topic_order: number;
  checkpoints?: HandoffCheckpoint[];
}

/**
 * One gap as persisted in the runtime state (static fields; passthrough). Post
 * TOPIK→CHECKPOINT revision a gap IS a flattened checkpoint: `gap_id` carries the
 * `checkpoint_id`, and each gap denormalizes its parent topic (`topic_id`,
 * `topic_label`, `topic_order`) so the flat container needs no restructuring and
 * the Flutter client groups client-side.
 *
 * Every field is OPTIONAL for back-compat: a row seeded before this revision (no
 * `topic_id`, no `descriptor`) coerces just fine — readers treat absent as "no
 * topic/descriptor" and never throw. `question_prompt` is retained as a legacy
 * pre-topic field the old renderers still tolerate.
 */
export interface HandoffGap {
  gap_id: string;
  /** The checkpoint id this gap represents (== gap_id post-revision). */
  checkpoint_id?: string | null;
  checkpoint_label?: string | null;
  binderlab_gap_id?: string | null;
  /** The scholarly bar the judge grades against (absent on legacy rows). */
  descriptor?: string | null;
  /** Parent topic denormalized onto the gap (absent on legacy rows). */
  topic_id?: string | null;
  topic_label?: string | null;
  topic_order?: number | null;
  /**
   * Short LLM-authored "what went wrong on this topic" line (tutor-ux contract),
   * SAME for every checkpoint of one topic. `null`/absent on graceful-fallback
   * or pre-contract gaps. Denormalized from the checkpoint; the backend never
   * reads it — pure passthrough (handoff → GET) so the client renders the ✗ line.
   */
  topic_miss_summary?: string | null;
  assessment_mastery?: "gap" | "mastered";
  source_questions?: HandoffSourceQuestion[];
  weak_source_refs?: HandoffWeakSourceRef[];
  /** The student's ORIGINAL assessment answer (context for tutor + judge). */
  student_answer?: string | null;
  criterion_feedback?: string | null;
  /** Legacy pre-topic field (absent post-revision); still tolerated by readers. */
  question_id?: string | null;
  question_prompt?: string | null;
  [key: string]: unknown;
}

/** A gap entry once runtime fields are attached (init status depends on mastery). */
export type TutorGapState = HandoffGap & {
  status: "open" | "closed" | "passed";
  turn_no: number;
  attempts: number;
  awaiting_evidence: boolean;
};

/**
 * Flatten the §handoff `session.topics[]` into the FLAT gap array the runtime works
 * on: one gap per checkpoint. `gap_id` takes the `checkpoint_id`; the parent topic
 * is denormalized onto every gap (topic_id/label/order) so the container stays flat
 * and topic grouping is a client/render concern, never a structural one. Order is
 * preserved (topics in payload order — already weakest/`topic_order` first — and
 * checkpoints in payload order, weakest-first). Tolerant: a topic with no
 * checkpoints contributes nothing; missing arrays default to [].
 */
export function flattenTopicsToGaps(topics: HandoffTopic[]): HandoffGap[] {
  const gaps: HandoffGap[] = [];
  for (const topic of topics) {
    for (const cp of topic.checkpoints ?? []) {
      gaps.push({
        ...cp,
        gap_id: cp.checkpoint_id,
        binderlab_gap_id:
          typeof cp.gap_id === "string" && cp.gap_id.length > 0 ? cp.gap_id : null,
        checkpoint_id: cp.checkpoint_id,
        checkpoint_label: cp.checkpoint_label,
        descriptor: cp.descriptor,
        topic_id: topic.topic_id,
        topic_label: topic.topic_label,
        topic_order: topic.topic_order,
        assessment_mastery: cp.assessment_mastery,
        source_questions: cp.source_questions ?? [],
        weak_source_refs: cp.weak_source_refs ?? [],
        student_answer: cp.student_answer ?? null,
        criterion_feedback: cp.criterion_feedback ?? null,
      });
    }
  }
  return gaps;
}

/**
 * The full runtime state persisted in `tutor_conversations.gaps`.
 *
 * `next_seq` is thread-level (event sequence numbering, consumed by the §2.4
 * outbound-event path). TutorConversation has no dedicated column for it — and §2.4 is
 * out of scope here — so it rides alongside the per-gap array inside the `gaps`
 * JSON blob. Storing an object here (not a bare array) is deliberate; the schema
 * default `[]` is only the never-used "no gaps" placeholder.
 */
export interface TutorConversationState {
  next_seq: number;
  close_loop_q_verification: boolean;
  gaps: TutorGapState[];
}

/**
 * Attach initial runtime fields to each (flattened) checkpoint-gap and set the
 * thread-level sequence counter. A checkpoint the student already MASTERED at the
 * assessment (`assessment_mastery: "mastered"`) starts `passed` when the
 * per-checkpoint challenge flow is enabled, so the tutor still tests it; with
 * the switch off it starts `closed` (the old behaviour — never re-tutored).
 * Every other checkpoint starts `open`, turn 0, no attempts, not awaiting
 * evidence. The §2.4 state machine takes it from there.
 */
export function initTutorConversationState(
  gaps: HandoffGap[],
  opts: { closeLoopQVerification?: boolean; challengeEnabled?: boolean } = {},
): TutorConversationState {
  const challengeEnabled = opts.challengeEnabled === true;
  return {
    next_seq: 1,
    close_loop_q_verification: opts.closeLoopQVerification ?? true,
    gaps: gaps.map((gap) => {
      let status: TutorGapState["status"] = "open";
      if (gap.assessment_mastery === "mastered") {
        status = challengeEnabled ? "passed" : "closed";
      }
      return {
        ...gap,
        status,
        turn_no: 0,
        attempts: 0,
        awaiting_evidence: false,
      };
    }),
  };
}

/**
 * Compose the tutor's opening message in Indonesian from the class label,
 * assessment title, and gap count. Used only as a FALLBACK when the handoff
 * payload carries no `opening_message.content` — the frozen client normally
 * sends its own opening, which we prefer verbatim.
 */
export function composeTutorOpening(input: {
  classLabel?: string | null;
  assessmentTitle?: string | null;
  gapCount: number;
}): string {
  const { classLabel, assessmentTitle, gapCount } = input;
  const where = assessmentTitle
    ? `untuk ${assessmentTitle}${classLabel ? ` di kelas ${classLabel}` : ""}`
    : classLabel
      ? `di kelas ${classLabel}`
      : "kamu";
  const parts = gapCount > 0 ? `${gapCount} bagian` : "beberapa bagian";
  return (
    `Halo! Hasil penilaian ${where} sudah keluar. ` +
    `Ada ${parts} yang masih bisa kita tingkatkan bersama — yuk kita bahas satu per satu.`
  );
}
