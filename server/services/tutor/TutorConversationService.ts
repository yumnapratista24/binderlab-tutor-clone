import {
  TutorConversationRepository,
  type TutorConversationUpdate,
} from "@/repositories/tutorConversation.repository";
import { conflict, notFound, serviceUnavailable } from "@/lib/http/errors";
import {
  allGapsTerminal,
  applyGapAction,
  coerceRuntimeState,
  type GapAction,
  type RuntimeGap,
} from "@/lib/tutor/tutorStateMachine";
import { disputedDraft, skippedDraft, stampGapEvents } from "@/lib/tutor/tutorEvents";

export interface TutorConversationStateResponse {
  status: string;
  gaps: RuntimeGap[];
}

export function toClientGaps(gaps: RuntimeGap[]): RuntimeGap[] {
  return gaps.map((gap) => {
    const {
      binderlab_gap_id: _gapId,
      verification_question: _question,
      event_seq: _seq,
      ...rest
    } = gap;
    return rest as RuntimeGap;
  });
}

export class TutorConversationService {
  static async getState(cid: string): Promise<TutorConversationStateResponse> {
    const thread = await TutorConversationRepository.findByConversationId(cid);
    if (!thread) throw notFound("tutor conversation not found");
    const state = coerceRuntimeState(thread.gaps);
    return { status: thread.status, gaps: toClientGaps(state.gaps) };
  }

  static async applyAction(
    cid: string,
    gapId: string,
    action: GapAction,
    reason?: string | null,
  ): Promise<TutorConversationStateResponse> {
    const thread = await TutorConversationRepository.findByConversationId(cid);
    if (!thread) throw notFound("tutor conversation not found");

    const check = applyGapAction(
      coerceRuntimeState(thread.gaps),
      gapId,
      action,
      { reason },
    );
    if (!check.ok) {
      if (check.reason === "not_found")
        throw notFound("gap not found");
      throw conflict("gap already terminal");
    }

    let result: Awaited<
      ReturnType<typeof TutorConversationRepository.advanceState>
    >;
    try {
      result = await TutorConversationRepository.advanceState(cid, (t) => {
        const fresh = coerceRuntimeState(t.gaps);
        const applied = applyGapAction(fresh, gapId, action, { reason });
        if (!applied.ok) return null;

        const draft =
          action === "skip" ? skippedDraft(gapId) : disputedDraft(gapId, { reason });
        const stamped = stampGapEvents(applied.state, [draft], new Date());

        const completing = allGapsTerminal(stamped.state);
        const update: TutorConversationUpdate = { gaps: stamped.state };
        if (stamped.events.length > 0) update.events = stamped.events;
        if (completing && t.status === "active") {
          update.status = "completed";
          update.completedAt = new Date();
        }
        return update;
      });
    } catch {
      throw serviceUnavailable("tutor action failed");
    }

    if (!result.applied) throw conflict("gap in-flight");

    const finalState = coerceRuntimeState(result.thread?.gaps);
    return {
      status: result.thread?.status ?? thread.status,
      gaps: toClientGaps(finalState.gaps),
    };
  }
}

export default TutorConversationService;
