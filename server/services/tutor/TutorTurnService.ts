import type { AgentMessage, LlmCallRole, TutorConversation } from "@prisma/client";
import prisma from "@/lib/prisma";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { AgentChatRepository } from "@/repositories/agentChat.repository";
import { BotRepository } from "@/repositories/bot.repository";
import { LlmCallRepository } from "@/repositories/llmCall.repository";
import { TutorConversationRepository, type TutorConversationUpdate } from "@/repositories/tutorConversation.repository";
import { buildContext } from "@/lib/ai/buildContext";
import { buildDmSystem } from "@/lib/ai/promptTiers";
import { toHistoryMessages } from "@/lib/ai/toHistoryMessages";
import { estimateUsage, promptCharsOf } from "@/services/ai/usage";
import { dailyBudgetExceeded } from "@/services/ai/budget";
import { estimateCostUsd } from "@/services/ai/estimateCost";
import { resolveProvider } from "@/services/ai/resolveProvider";
import { ProviderError, type ChatParams, type ChatUsage, type LlmProvider, type StreamDelta } from "@/services/ai/types";
import {
  TUTOR_CLASS_INACTIVE_MESSAGE,
  TUTOR_FAIL_CLOSED_MESSAGE,
  TUTOR_JUDGE_UNAVAILABLE_MESSAGE,
  TUTOR_SUPERSEDED_MESSAGE,
} from "@/lib/tutor/tutorPolicy";
import {
  allGapsTerminal,
  chooseDriveGap,
  classifyStudentTurn,
  coerceRuntimeState,
  findGap,
  type AttemptOutcome,
  type TutorRuntimeState,
} from "@/lib/tutor/tutorStateMachine";
import {
  buildJudgeCriterion,
  buildVerificationInput,
  foldTutorReply,
  planTutorTurn,
  type DriveChallengeQuestion,
  type TutorDecision,
  type TutorTurnPlan,
} from "@/lib/tutor/tutorTurn";
import { checkVerbatimOverlap } from "@/lib/tutor/tutorVerbatim";
import { judgeAttempt, JudgeUnavailableError } from "@/lib/tutor/tutorJudge";
import {
  buildChallengeAskMessage,
  buildVerificationAskMessage,
  generateVerificationQuestion,
  type VerificationFailureReason,
} from "@/lib/tutor/tutorVerification";
import { stampGapEvents, type TutorEventDraft } from "@/lib/tutor/tutorEvents";
import { buildNextTopicAsk } from "@/lib/tutor/tutorNextTopic";
import { buildGapStateBlock, buildTutorStaticTiers } from "@/lib/tutor/tutorPromptTier";

export const CONTEXT_MAX_MESSAGES = 20;
export const CONTEXT_MAX_CHARS = 40_000;
export const SIDE_CALL_MAX_TOKENS = 512;
export const SIDE_CALL_TIMEOUT_MS = 30_000;
export const REPLY_IDLE_TIMEOUT_MS = 60_000;
export const REPLY_MAX_MS = 150_000;

export type ChatStreamDelta = StreamDelta | { type: "heartbeat" };

export interface StreamingTurn {
  userMessage: AgentMessage;
  assistantMessageId: string;
  stream: AsyncGenerator<ChatStreamDelta>;
}

function addUsage(a: ChatUsage | undefined, b: ChatUsage | undefined): ChatUsage | undefined {
  if (!a) return b;
  if (!b) return a;
  const add = (x?: number, y?: number) => (x == null && y == null ? undefined : (x ?? 0) + (y ?? 0));
  return {
    inputTokens: add(a.inputTokens, b.inputTokens),
    outputTokens: add(a.outputTokens, b.outputTokens),
    cachedInputTokens: add(a.cachedInputTokens, b.cachedInputTokens),
    reasoningTokens: add(a.reasoningTokens, b.reasoningTokens),
    costUsd: add(a.costUsd, b.costUsd),
    upstreamProvider: b.upstreamProvider ?? a.upstreamProvider,
  };
}

function withTutorEvents(
  state: TutorRuntimeState,
  drafts: TutorEventDraft[],
): TutorConversationUpdate & { gaps: TutorRuntimeState } {
  const stamped = stampGapEvents(state, drafts, new Date());
  if (stamped.events.length === 0) return { gaps: stamped.state };
  return { gaps: stamped.state, events: stamped.events };
}

async function recordCall(input: {
  cid: string;
  role: LlmCallRole;
  model: string;
  usage: ChatUsage | undefined;
  startedAt: number;
  status: "COMPLETE" | "FAILED";
  estimated?: boolean;
  messageId?: string;
  error?: string;
}): Promise<void> {
  const reportedCost = input.usage?.costUsd;
  const costUsd = reportedCost ?? (await estimateCostUsd(input.model, input.usage));
  await LlmCallRepository.record({
    conversationId: input.cid,
    messageId: input.messageId ?? null,
    role: input.role,
    model: input.model,
    upstreamProvider: input.usage?.upstreamProvider ?? null,
    inputTokens: input.usage?.inputTokens ?? null,
    outputTokens: input.usage?.outputTokens ?? null,
    cachedInputTokens: input.usage?.cachedInputTokens ?? null,
    reasoningTokens: input.usage?.reasoningTokens ?? null,
    costUsd: costUsd ?? null,
    latencyMs: Date.now() - input.startedAt,
    status: input.status,
    estimated: input.estimated || reportedCost == null,
    error: input.error ?? null,
  });
}

function boundedSideProvider(provider: LlmProvider) {
  let failedPromptChars = 0;
  let failures = 0;
  const bounded: LlmProvider = {
    validateKey: (model) => provider.validateKey(model),
    chatStream: (params) => provider.chatStream(params),
    chat: async (params: ChatParams) => {
      try {
        return await provider.chat({
          ...params,
          timeoutMs: params.timeoutMs ?? SIDE_CALL_TIMEOUT_MS,
          signal: params.signal ?? AbortSignal.timeout(SIDE_CALL_TIMEOUT_MS),
        });
      } catch (e) {
        failures += 1;
        failedPromptChars += promptCharsOf(params);
        throw e;
      }
    },
  };
  const takeFailedUsage = async (model: string): Promise<ChatUsage | undefined> => {
    if (failures === 0) return undefined;
    const usage: ChatUsage = estimateUsage({ promptChars: failedPromptChars, outputChars: 0 });
    failures = 0;
    failedPromptChars = 0;
    return { ...usage, costUsd: await estimateCostUsd(model, usage) };
  };
  return { provider: bounded, takeFailedUsage };
}

export async function* withReplyDeadline(
  start: (signal: AbortSignal) => AsyncIterable<StreamDelta>,
): AsyncGenerator<StreamDelta> {
  const controller = new AbortController();
  let reason: string | null = null;
  const expire = (why: string) => {
    reason ??= why;
    controller.abort(new ProviderError("timeout", why));
  };
  const total = setTimeout(() => expire("Reply timed out"), REPLY_MAX_MS);
  let idle = setTimeout(() => expire("Reply stalled"), REPLY_IDLE_TIMEOUT_MS);
  try {
    for await (const delta of start(controller.signal)) {
      if (reason) break;
      clearTimeout(idle);
      idle = setTimeout(() => expire("Reply stalled"), REPLY_IDLE_TIMEOUT_MS);
      yield delta;
    }
  } catch (e) {
    if (reason) throw new ProviderError("timeout", reason);
    throw e;
  } finally {
    clearTimeout(total);
    clearTimeout(idle);
  }
  if (reason) throw new ProviderError("timeout", reason);
}

export class TutorTurnService {
  static async streamTutorTurn(input: {
    cid: string;
    botId: string;
    content: string;
    thread: TutorConversation;
  }): Promise<StreamingTurn> {
    const { cid, botId, content, thread } = input;

    const userMessage = await AgentChatRepository.addMessage(cid, {
      role: "USER",
      content,
      status: "COMPLETE",
    });

    const failClosed = async (message: string): Promise<StreamingTurn> => {
      const assistant = await AgentChatRepository.addMessage(cid, {
        role: "ASSISTANT",
        content: message,
        status: "COMPLETE",
      });
      await AgentChatRepository.touchConversation(cid);
      async function* one(): AsyncGenerator<ChatStreamDelta> {
        yield { type: "text", text: message };
        yield { type: "done" };
      }
      return { userMessage, assistantMessageId: assistant.id, stream: one() };
    };

    if (thread.status === "superseded") {
      return failClosed(TUTOR_SUPERSEDED_MESSAGE);
    }

    let classTutor: { status: string; classLabel: string } | null;
    try {
      classTutor = await prisma.classTutor.findUnique({
        where: { id: thread.classTutorId },
        select: { status: true, classLabel: true },
      });
    } catch {
      return failClosed(TUTOR_FAIL_CLOSED_MESSAGE);
    }
    if (!classTutor || classTutor.status !== "active") {
      return failClosed(TUTOR_CLASS_INACTIVE_MESSAGE);
    }

    let state: TutorRuntimeState;
    try {
      state = coerceRuntimeState(thread.gaps);
    } catch {
      return failClosed(TUTOR_FAIL_CLOSED_MESSAGE);
    }

    let overBudget: boolean;
    try {
      overBudget = await dailyBudgetExceeded();
    } catch (e) {
      logger.error("llm.daily_budget_check_failed", { cid, error: e instanceof Error ? e.message : String(e) });
      overBudget = true;
    }
    if (overBudget) return failClosed(TUTOR_FAIL_CLOSED_MESSAGE);

    const resolved = await resolveProvider();
    const provider: LlmProvider = resolved.provider;
    const side = boundedSideProvider(provider);
    const reasoningEffort = resolved.reply.reasoningEffort;
    const judgeModel = resolved.judgeModel;
    const verifyModel = resolved.verifyModel;
    const agent = await BotRepository.findLiveById(botId);

    const classified = classifyStudentTurn(state);
    const challengeEnabled = env().tutorChallengeEnabled;
    const generateQuestion = async (gapInput: Parameters<typeof buildVerificationInput>[0]) => {
      let genUsage: ChatUsage | undefined;
      const genStartedAt = Date.now();
      const generated = await generateVerificationQuestion(
        side.provider,
        verifyModel,
        buildVerificationInput(gapInput),
        {
          maxTokens: SIDE_CALL_MAX_TOKENS,
          onUsage: (u) => {
            genUsage = addUsage(genUsage, u);
          },
        },
      );
      const failedUsage = await side.takeFailedUsage(verifyModel);
      const usage = addUsage(genUsage, failedUsage);
      if (usage) {
        await recordCall({
          cid,
          role: "VERIFY",
          model: verifyModel,
          usage,
          startedAt: genStartedAt,
          status: generated.ok ? "COMPLETE" : "FAILED",
          estimated: failedUsage !== undefined,
          error: generated.ok ? undefined : generated.reason,
        });
      }
      return generated;
    };

    let decision: TutorDecision;
    if (classified.mode === "attempt") {
      const gap = classified.gap;
      const verifying = gap.status === "verifying";
      const verbatim = checkVerbatimOverlap(content, gap.last_explanation ?? null);
      let outcome: AttemptOutcome;
      if (verbatim.contaminated) {
        outcome = { verdict: "fail", missingElements: [], confidence: null, contaminated: true };
      } else {
        const criterion = buildJudgeCriterion(gap, content, {
          verificationQuestion: verifying ? gap.verification_question : null,
        });
        let judgeUsage: ChatUsage | undefined;
        const judgeStartedAt = Date.now();
        const recordJudgeUsage = async (status: "COMPLETE" | "FAILED", error?: string) => {
          const failedUsage = await side.takeFailedUsage(judgeModel);
          await recordCall({
            cid,
            role: "JUDGE",
            model: judgeModel,
            usage: addUsage(judgeUsage, failedUsage),
            startedAt: judgeStartedAt,
            status,
            estimated: failedUsage !== undefined,
            error,
          });
        };
        try {
          const jr = await judgeAttempt(side.provider, judgeModel, criterion, {
            maxTokens: SIDE_CALL_MAX_TOKENS,
            onUsage: (u) => {
              judgeUsage = addUsage(judgeUsage, u);
            },
          });
          await recordJudgeUsage("COMPLETE");
          outcome = {
            verdict: jr.verdict,
            missingElements: jr.missingElements,
            confidence: jr.confidence,
            downgraded: jr.downgraded,
          };
        } catch (e) {
          await recordJudgeUsage("FAILED", e instanceof Error ? e.message : String(e));
          if (e instanceof JudgeUnavailableError) {
            return failClosed(TUTOR_JUDGE_UNAVAILABLE_MESSAGE);
          }
          throw e;
        }
      }
      if (verifying) {
        decision = { kind: "verification", gapId: gap.gap_id, outcome, answerText: content };
      } else {
        let verificationSkipped: VerificationFailureReason | null = null;
        if (outcome.verdict === "pass" && state.close_loop_q_verification) {
          const generated = await generateQuestion(gap);
          if (generated.ok) outcome = { ...outcome, verificationQuestion: generated.question };
          else verificationSkipped = generated.reason;
        }
        decision = { kind: "attempt", gapId: gap.gap_id, outcome, verificationSkipped };
      }
    } else {
      let challenge: DriveChallengeQuestion | null = null;
      const driveGap = challengeEnabled ? chooseDriveGap(state, content) : undefined;
      if (driveGap && driveGap.status === "passed") {
        const generated = await generateQuestion(driveGap);
        if (generated.ok) challenge = { gapId: driveGap.gap_id, question: generated.question };
      }
      decision = { kind: "drive", studentMessage: content, challenge };
    }

    let plan: TutorTurnPlan | null = null;
    let preState: TutorRuntimeState | null = null;
    const pre = await TutorConversationRepository.advanceState(cid, (t) => {
      const fresh = coerceRuntimeState(t.gaps);
      const freshPlan = planTutorTurn(fresh, decision);
      if (!freshPlan) return null;
      const update = withTutorEvents(freshPlan.state, freshPlan.events);
      preState = update.gaps;
      plan = freshPlan;
      return update;
    });
    if (!pre.applied || !plan || !preState) {
      return failClosed(TUTOR_FAIL_CLOSED_MESSAGE);
    }
    const committedPlan: TutorTurnPlan = plan;
    const committedPreState: TutorRuntimeState = preState;

    const dm = buildDmSystem({
      soul: agent?.systemPrompt,
      selfNicknames: [],
      timezone: env().tutorTimezone,
      fixedTiers: buildTutorStaticTiers({
        classLabel: classTutor.classLabel,
        closeLoopQVerification: committedPreState.close_loop_q_verification,
        challengeEnabled,
      }),
      tailAppend: buildGapStateBlock({
        state: committedPreState,
        phase: committedPlan.phase,
        activeGapId: committedPlan.activeGapId,
      }),
    });
    const system = dm.system;
    const history = await AgentChatRepository.recentMessages(cid, CONTEXT_MAX_MESSAGES);
    const messages = buildContext(system, toHistoryMessages(history), content, {
      maxMessages: CONTEXT_MAX_MESSAGES,
      maxChars: CONTEXT_MAX_CHARS,
    });

    const assistant = await AgentChatRepository.addMessage(cid, {
      role: "ASSISTANT",
      content: "",
      status: "PENDING",
    });

    const model = resolved.reply.model;
    const maxTokens = env().tutorReplyMaxTokens || undefined;
    const verificationAsk =
      (committedPlan.phase === "verify_ask" || committedPlan.phase === "challenge_ask") &&
      committedPlan.activeGapId
        ? findGap(committedPreState, committedPlan.activeGapId)?.verification_question ?? null
        : null;
    const nextTopicAsk =
      !committedPlan.expectsAnswer && committedPlan.activeGapId
        ? buildNextTopicAsk(committedPreState, committedPlan.activeGapId)
        : null;
    const fixedReply = verificationAsk
      ? committedPlan.phase === "challenge_ask"
        ? buildChallengeAskMessage(verificationAsk)
        : buildVerificationAskMessage(verificationAsk)
      : nextTopicAsk?.content ?? null;

    async function* stream(): AsyncGenerator<ChatStreamDelta> {
      let acc = "";
      let lastUsage: ChatUsage | undefined;
      let lastStopReason: string | undefined;
      let reasoningChars = 0;
      let reported = false;
      let recorded = false;
      const replyStartedAt = Date.now();
      const replyParams = {
        model,
        system,
        systemTail: dm.volatileTail,
        messages,
        webSearch: false,
        reasoningEffort,
        maxTokens,
      };
      const recordReplyUsage = async (status: "COMPLETE" | "FAILED", error?: string) => {
        if (recorded) return;
        recorded = true;
        const usage: ChatUsage | undefined = reported
          ? lastUsage
          : estimateUsage({ promptChars: promptCharsOf(replyParams), outputChars: acc.length + reasoningChars });
        await recordCall({
          cid,
          role: "REPLY",
          model,
          usage,
          startedAt: replyStartedAt,
          status,
          estimated: !reported || usage?.costUsd == null,
          messageId: assistant.id,
          error,
        });
      };
      try {
        if (fixedReply !== null) {
          recorded = true;
          acc = fixedReply;
          yield { type: "text", text: acc };
        } else {
          for await (const delta of withReplyDeadline((signal) => provider.chatStream({ ...replyParams, signal }))) {
            if (delta.type === "text") {
              acc += delta.text;
              yield { type: "text", text: delta.text };
            } else if (delta.type === "reasoning") {
              reasoningChars += delta.text.length;
              yield delta;
            } else if (delta.type === "done") {
              lastUsage = delta.usage;
              lastStopReason = delta.stopReason;
              reported = delta.usage?.inputTokens != null;
            }
          }
          await recordReplyUsage("COMPLETE");
        }

        await AgentChatRepository.updateMessage(assistant.id, {
          content: acc,
          status: "COMPLETE",
          metadata: { usage: publicUsage(lastUsage), ...nextTopicAsk?.metadata },
        });
        await AgentChatRepository.touchConversation(cid);

        let completing = false;
        const now = new Date();
        const folded = await TutorConversationRepository.advanceState(cid, (t) => {
          const fresh = coerceRuntimeState(t.gaps);
          const { state: foldedState, events } = foldTutorReply(fresh, committedPlan, acc);
          completing = allGapsTerminal(foldedState);
          const update = withTutorEvents(foldedState, events);
          if (completing && t.status === "active") {
            update.status = "completed";
            update.completedAt = now;
          }
          return update;
        });
        if (!folded.applied) {
          logger.warn(
            `tutor post-stream fold dropped after lock retries (cid=${cid}) — ` +
              "awaiting_evidence flip for this reply was not recorded",
          );
        }

        yield { type: "done", usage: publicUsage(lastUsage), stopReason: lastStopReason };
      } catch (e) {
        const err =
          e instanceof ProviderError
            ? e
            : new ProviderError("upstream", e instanceof Error ? e.message : "Provider error");
        await AgentChatRepository.updateMessage(assistant.id, {
          content: acc,
          status: "FAILED",
          metadata: { error: err.kind, message: err.message },
        });
        await recordReplyUsage("FAILED", err.message);
        throw err;
      } finally {
        await recordReplyUsage("FAILED", "client disconnected");
      }
    }

    return { userMessage, assistantMessageId: assistant.id, stream: stream() };
  }
}

function publicUsage(usage: ChatUsage | undefined): { inputTokens?: number; outputTokens?: number } | undefined {
  if (!usage) return undefined;
  return { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens };
}

export default TutorTurnService;
