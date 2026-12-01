// @lat: [[14-ai-agents]]
import { findGap, isTerminalStatus, type RuntimeGap, type TutorRuntimeState } from "./tutorStateMachine";

export const NEXT_TOPICS_METADATA_KIND = "tutor_next_topics";

export interface NextTopicChoice {
  topic_id: string | null;
  topic_label: string;
  topic_order: number | null;
  checkpoints: Array<{ gap_id: string; checkpoint_label: string }>;
}

export interface NextTopicAsk {
  content: string;
  metadata: { kind: typeof NEXT_TOPICS_METADATA_KIND; topics: NextTopicChoice[] };
}

function text(gap: RuntimeGap, key: string): string | null {
  const v = (gap as Record<string, unknown>)[key];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function topicIdOf(gap: RuntimeGap): string | null {
  return text(gap, "topic_id");
}

function topicOrderOf(gap: RuntimeGap): number | null {
  const v = (gap as Record<string, unknown>).topic_order;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function unsolvedTopics(state: TutorRuntimeState): NextTopicChoice[] {
  const byTopic = new Map<string | null, NextTopicChoice>();
  for (const gap of state.gaps) {
    if (isTerminalStatus(gap.status)) continue;
    const label = text(gap, "topic_label");
    if (!label) continue;
    const tid = topicIdOf(gap);
    let topic = byTopic.get(tid);
    if (!topic) {
      topic = { topic_id: tid, topic_label: label, topic_order: topicOrderOf(gap), checkpoints: [] };
      byTopic.set(tid, topic);
    }
    topic.checkpoints.push({
      gap_id: gap.gap_id,
      checkpoint_label: text(gap, "checkpoint_label") ?? text(gap, "criterion_name") ?? gap.gap_id,
    });
  }
  return [...byTopic.values()];
}

export function nextTopicQuestion(count: number): string {
  return count === 1
    ? "Ada 1 konsep lagi yang belum kamu kuasai. Mau lanjut ke konsep itu sekarang?"
    : `Ada ${count} konsep lagi yang belum kamu kuasai. Mau mulai dari mana dulu?`;
}

export function nextTopicIntro(topicLabel: string | null): string {
  return topicLabel
    ? `Jawabanmu tepat, konsep ${topicLabel} sudah selesai kamu kerjakan.`
    : "Jawabanmu tepat, checkpoint ini sudah selesai kamu kerjakan.";
}

export function buildNextTopicAsk(state: TutorRuntimeState, solvedGapId: string): NextTopicAsk | null {
  const solved = findGap(state, solvedGapId);
  if (!solved || solved.status !== "closed") return null;
  const solvedTid = topicIdOf(solved);
  const topicStillOpen = state.gaps.some(
    (g) => !isTerminalStatus(g.status) && topicIdOf(g) === solvedTid,
  );
  if (topicStillOpen) return null;
  if (state.gaps.some((g) => !isTerminalStatus(g.status) && !text(g, "topic_label"))) return null;
  const topics = unsolvedTopics(state);
  if (topics.length === 0) return null;
  return {
    content: `${nextTopicIntro(text(solved, "topic_label"))}\n\n${nextTopicQuestion(topics.length)}`,
    metadata: { kind: NEXT_TOPICS_METADATA_KIND, topics },
  };
}
