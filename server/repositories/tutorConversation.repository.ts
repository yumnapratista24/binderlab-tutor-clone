import { Prisma, AgentMessageRole, type TutorConversation } from "@prisma/client";
import prisma from "@/lib/prisma";
import { AgentChatRepository } from "@/repositories/agentChat.repository";
import type { TutorConversationState } from "@/lib/tutor/tutorConversationState";
import type { TutorRuntimeState } from "@/lib/tutor/tutorStateMachine";
import type { TutorEvent } from "@/lib/tutor/tutorEvents";

export interface TutorConversationUpdate {
  gaps?: TutorRuntimeState;
  events?: TutorEvent[];
  status?: string;
  completedAt?: Date | null;
}

const SUPERSEDABLE_STATUSES = ["active"];
const MAX_MERGE_HOPS = 5;

async function lockLiveOwner(tx: Prisma.TransactionClient, ownerId: string): Promise<string> {
  let current = ownerId;
  for (let hop = 0; hop < MAX_MERGE_HOPS; hop++) {
    const rows = await tx.$queryRaw<Array<{ merged_into_id: string | null }>>`
      SELECT merged_into_id FROM students WHERE id = ${current} FOR SHARE`;
    const next = rows[0]?.merged_into_id;
    if (!next) return current;
    current = next;
  }
  return current;
}

export class TutorConversationRepository {
  static async findBySessionRef(sessionRef: string) {
    return prisma.tutorConversation.findUnique({ where: { sessionRef } });
  }

  static async findByConversationId(conversationId: string): Promise<TutorConversation | null> {
    return prisma.tutorConversation.findUnique({ where: { conversationId } });
  }

  static async advanceState(
    conversationId: string,
    mutate: (thread: TutorConversation) => TutorConversationUpdate | null,
  ): Promise<{ applied: boolean; thread: TutorConversation | null }> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const thread = await prisma.tutorConversation.findUnique({ where: { conversationId } });
      if (!thread) return { applied: false, thread: null };

      const update = mutate(thread);
      if (!update) return { applied: false, thread };

      const data: Prisma.TutorConversationUpdateManyMutationInput = { version: { increment: 1 } };
      if (update.gaps !== undefined) {
        data.gaps = update.gaps as unknown as Prisma.InputJsonValue;
      }
      if (update.status !== undefined) data.status = update.status;
      if (update.completedAt !== undefined) data.completedAt = update.completedAt;

      const events = update.events ?? [];
      const applied = await prisma.$transaction(async (tx) => {
        const res = await tx.tutorConversation.updateMany({
          where: { conversationId, version: thread.version },
          data,
        });
        if (res.count !== 1) return false;
        if (events.length > 0) {
          await tx.tutorEvent.createMany({
            data: events.map((event) => ({
              tutorConversationId: thread.id,
              gapId: event.gap_id,
              seq: event.seq,
              type: event.type,
              actor: event.actor,
              payload: (event.payload ?? {}) as Prisma.InputJsonValue,
              occurredAt: new Date(event.occurred_at),
            })),
          });
        }
        return true;
      });
      if (applied) {
        const fresh = await prisma.tutorConversation.findUnique({ where: { conversationId } });
        return { applied: true, thread: fresh };
      }
    }
    const latest = await prisma.tutorConversation.findUnique({ where: { conversationId } });
    return { applied: false, thread: latest };
  }

  static async findOpeningMessageId(conversationId: string): Promise<string | null> {
    const row = await prisma.agentMessage.findFirst({
      where: { conversationId, role: AgentMessageRole.ASSISTANT },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  static async bumpTokenVersion(conversationId: string): Promise<number> {
    const row = await prisma.tutorConversation.update({
      where: { conversationId },
      data: { tokenVersion: { increment: 1 } },
      select: { tokenVersion: true },
    });
    return row.tokenVersion;
  }

  static async listEvents(tutorConversationId: string) {
    return prisma.tutorEvent.findMany({
      where: { tutorConversationId },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    });
  }

  private static async supersedeEarlierThreads(
    tx: Prisma.TransactionClient,
    input: {
      conversationId: string;
      ownerId: string;
      classTutorId: string;
      title: string;
      tutorAssessmentId?: string;
    },
  ): Promise<void> {
    const keys: Prisma.TutorConversationWhereInput[] = [];
    if (input.tutorAssessmentId) {
      keys.push({ tutorAssessmentId: input.tutorAssessmentId });
    } else {
      keys.push({
        tutorAssessmentId: null,
        classTutorId: input.classTutorId,
        conversation: { title: input.title },
      });
    }

    const stale = await tx.tutorConversation.findMany({
      where: {
        conversationId: { not: input.conversationId },
        status: { in: SUPERSEDABLE_STATUSES },
        conversation: { ownerId: input.ownerId },
        OR: keys,
      },
      select: { id: true },
    });
    if (stale.length === 0) return;

    await tx.tutorConversation.updateMany({
      where: { id: { in: stale.map((row) => row.id) } },
      data: { status: "superseded" },
    });
  }

  static async createHandoff(input: {
    botId: string;
    classTutorId: string;
    ownerId: string;
    title: string;
    openingContent: string;
    reportCardMetadata: unknown;
    sessionRef: string;
    threadState: TutorConversationState;
    tutorAssessmentId?: string;
  }): Promise<
    | { created: true; conversationId: string; openingMessageId: string; tokenVersion: number }
    | { created: false; conversationId: string; openingMessageId: string | null; tokenVersion: number }
  > {
    try {
      return await prisma.$transaction(async (tx) => {
        const ownerId = await lockLiveOwner(tx, input.ownerId);
        const conversation = await tx.agentConversation.create({
          data: { botId: input.botId, ownerId, title: input.title },
        });

        const openingMessage = await AgentChatRepository.addMessage(
          conversation.id,
          {
            role: AgentMessageRole.ASSISTANT,
            content: input.openingContent,
            metadata: input.reportCardMetadata,
          },
          tx,
        );

        await AgentChatRepository.incrementUnreadCount(conversation.id, tx);
        await AgentChatRepository.touchConversation(conversation.id, tx);

        const thread = await tx.tutorConversation.create({
          data: {
            conversationId: conversation.id,
            classTutorId: input.classTutorId,
            sessionRef: input.sessionRef,
            gaps: input.threadState as unknown as Prisma.InputJsonValue,
            status: "active",
            tutorAssessmentId: input.tutorAssessmentId,
          },
        });

        await TutorConversationRepository.supersedeEarlierThreads(tx, {
          conversationId: conversation.id,
          ownerId,
          classTutorId: input.classTutorId,
          title: input.title,
          tutorAssessmentId: input.tutorAssessmentId,
        });

        return {
          conversationId: conversation.id,
          openingMessageId: openingMessage.id,
          created: true as const,
          tokenVersion: thread.tokenVersion,
        };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const existing = await prisma.tutorConversation.findUnique({
          where: { sessionRef: input.sessionRef },
        });
        if (existing) {
          const openingMessageId = await TutorConversationRepository.findOpeningMessageId(
            existing.conversationId,
          );
          return {
            conversationId: existing.conversationId,
            openingMessageId,
            created: false,
            tokenVersion: existing.tokenVersion,
          };
        }
      }
      throw e;
    }
  }
}

export default TutorConversationRepository;
