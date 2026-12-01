// @lat: [[14-ai-agents]]
import {
  buildNextTopicAsk,
  NEXT_TOPICS_METADATA_KIND,
  nextTopicQuestion,
  unsolvedTopics,
} from "@/lib/tutor/tutorNextTopic";
import type { GapStatus, RuntimeGap, TutorRuntimeState } from "@/lib/tutor/tutorStateMachine";

function gap(id: string, topic: string | null, status: GapStatus, extra: Record<string, unknown> = {}): RuntimeGap {
  return {
    gap_id: id,
    checkpoint_label: `CP ${id}`,
    ...(topic ? { topic_id: `t-${topic}`, topic_label: topic, topic_order: topic.length } : {}),
    status,
    turn_no: 0,
    attempts: 0,
    awaiting_evidence: false,
    ...extra,
  } as RuntimeGap;
}

function state(gaps: RuntimeGap[]): TutorRuntimeState {
  return { next_seq: 1, close_loop_q_verification: false, gaps };
}

describe("nextTopicQuestion", () => {
  it("keeps the opening wording for several topics", () => {
    expect(nextTopicQuestion(3)).toBe("Ada 3 konsep lagi yang belum kamu kuasai. Mau mulai dari mana dulu?");
  });

  it("asks to continue when one topic is left", () => {
    expect(nextTopicQuestion(1)).toBe("Ada 1 konsep lagi yang belum kamu kuasai. Mau lanjut ke konsep itu sekarang?");
  });
});

describe("unsolvedTopics", () => {
  it("groups non-terminal gaps by topic in gap order and drops every terminal status", () => {
    const s = state([
      gap("a1", "Turunan", "closed"),
      gap("b1", "Integral", "open"),
      gap("b2", "Integral", "in_progress"),
      gap("c1", "Limit", "verifying"),
      gap("d1", "Deret", "skipped"),
      gap("e1", "Vektor", "exhausted"),
      gap("f1", "Matriks", "disputed"),
      gap("g1", "Peluang", "abandoned"),
    ]);
    expect(unsolvedTopics(s)).toEqual([
      {
        topic_id: "t-Integral",
        topic_label: "Integral",
        topic_order: 8,
        checkpoints: [
          { gap_id: "b1", checkpoint_label: "CP b1" },
          { gap_id: "b2", checkpoint_label: "CP b2" },
        ],
      },
      { topic_id: "t-Limit", topic_label: "Limit", topic_order: 5, checkpoints: [{ gap_id: "c1", checkpoint_label: "CP c1" }] },
    ]);
  });

  it("keeps a topic whose other checkpoint was skipped while one is still open", () => {
    const s = state([gap("b1", "Integral", "skipped"), gap("b2", "Integral", "open")]);
    expect(unsolvedTopics(s).map((t) => t.checkpoints.map((c) => c.gap_id))).toEqual([["b2"]]);
  });
});

describe("buildNextTopicAsk", () => {
  it("returns the fixed text and chip metadata when a topic is finished and others remain", () => {
    const s = state([
      gap("a1", "Turunan", "closed"),
      gap("a2", "Turunan", "exhausted"),
      gap("b1", "Integral", "open"),
      gap("c1", "Limit", "open"),
      gap("d1", "Deret", "skipped"),
    ]);
    const ask = buildNextTopicAsk(s, "a1");
    expect(ask).not.toBeNull();
    expect(ask!.content).toBe(
      "Jawabanmu tepat, konsep Turunan sudah selesai kamu kerjakan.\n\n" +
        "Ada 2 konsep lagi yang belum kamu kuasai. Mau mulai dari mana dulu?",
    );
    expect(ask!.metadata.kind).toBe(NEXT_TOPICS_METADATA_KIND);
    expect(ask!.metadata.topics.map((t) => t.topic_label)).toEqual(["Integral", "Limit"]);
  });

  it("uses the single-topic question when one topic is left", () => {
    const ask = buildNextTopicAsk(state([gap("a1", "Turunan", "closed"), gap("b1", "Integral", "open")]), "a1");
    expect(ask!.content.endsWith("Ada 1 konsep lagi yang belum kamu kuasai. Mau lanjut ke konsep itu sekarang?")).toBe(true);
    expect(ask!.metadata.topics).toHaveLength(1);
  });

  it("returns null when every topic is solved (completion keeps its wrap-up)", () => {
    const s = state([gap("a1", "Turunan", "closed"), gap("b1", "Integral", "skipped"), gap("c1", "Limit", "exhausted")]);
    expect(buildNextTopicAsk(s, "a1")).toBeNull();
  });

  it("returns null while the solved gap's topic still has an unsolved checkpoint", () => {
    const s = state([gap("a1", "Turunan", "closed"), gap("a2", "Turunan", "open"), gap("b1", "Integral", "open")]);
    expect(buildNextTopicAsk(s, "a1")).toBeNull();
  });

  it("returns null when the gap was not solved", () => {
    const s = state([gap("a1", "Turunan", "exhausted"), gap("b1", "Integral", "open")]);
    expect(buildNextTopicAsk(s, "a1")).toBeNull();
    expect(buildNextTopicAsk(s, "missing")).toBeNull();
  });

  it("returns null on a legacy state whose remaining gaps carry no topic label", () => {
    const s = state([gap("a1", null, "closed"), gap("a2", null, "open")]);
    expect(buildNextTopicAsk(s, "a1")).toBeNull();
    const mixed = state([gap("a1", "Turunan", "closed"), gap("x1", null, "open"), gap("b1", "Integral", "open")]);
    expect(buildNextTopicAsk(mixed, "a1")).toBeNull();
  });

  it("falls back to a neutral intro when the solved gap has no topic label", () => {
    const s = state([gap("a1", null, "closed"), gap("b1", "Integral", "open")]);
    expect(buildNextTopicAsk(s, "a1")!.content.startsWith("Jawabanmu tepat, checkpoint ini sudah selesai kamu kerjakan.")).toBe(true);
  });
});
