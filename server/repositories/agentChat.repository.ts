import prisma from "@/lib/prisma";
import {
  buildEncryptedContentFields,
  decryptContentRow,
} from "@/lib/crypto/content-encryption";
import {
  type AgentConversation,
  type AgentMessage,
  type AgentMessageRole,
  type AgentMessageStatus,
  Prisma,
  type PrismaClient,
} from "@prisma/client";

export type PrismaTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

export interface ConversationPage {
  limit: number;
  offset: number;
}

const CONVERSATION_LIST_INCLUDE = {
  tutorConversation: {
    include: {
      classTutor: { select: { externalClassId: true, classLabel: true } },
      tutorAssessment: { select: { externalAssessmentId: true, label: true } },
    },
  },
} satisfies Prisma.AgentConversationInclude;

export type ConversationListRow = Prisma.AgentConversationGetPayload<{
  include: typeof CONVERSATION_LIST_INCLUDE;
}>;

export class AgentChatRepository {
  static async listConversations(
    botId: string,
    ownerId: string,
    page?: ConversationPage,
  ): Promise<ConversationListRow[]> {
    return prisma.agentConversation.findMany({
      where: { botId, ownerId },
      orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } },
      include: CONVERSATION_LIST_INCLUDE,
      ...(page ? { take: page.limit, skip: page.offset } : {}),
    });
  }

  static async findConversation(cid: string): Promise<AgentConversation | null> {
    return prisma.agentConversation.findUnique({ where: { id: cid } });
  }

  static async findConversationOwned(
    cid: string,
    ownerId: string,
  ): Promise<AgentConversation | null> {
    return prisma.agentConversation.findFirst({
      where: { id: cid, ownerId },
    });
  }

  static async addMessage(
    cid: string,
    data: {
      role: AgentMessageRole;
      content: string;
      status?: AgentMessageStatus;
      metadata?: unknown;
    },
    tx?: PrismaTransaction,
  ): Promise<AgentMessage> {
    const client = tx ?? prisma;
    const message = await client.agentMessage.create({
      data: {
        conversationId: cid,
        role: data.role,
        ...buildEncryptedContentFields(data.content),
        status: data.status ?? "COMPLETE",
        metadata: data.metadata as any,
      },
    });
    return decryptContentRow(message);
  }

  static async updateMessage(
    id: string,
    data: {
      content?: string;
      status?: AgentMessageStatus;
      metadata?: unknown;
    },
    tx?: PrismaTransaction,
  ): Promise<AgentMessage> {
    const client = tx ?? prisma;
    const message = await client.agentMessage.update({
      where: { id },
      data: {
        ...(data.content !== undefined
          ? buildEncryptedContentFields(data.content)
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.metadata !== undefined ? { metadata: data.metadata as any } : {}),
      },
    });
    return decryptContentRow(message);
  }

  static async listMessages(
    cid: string,
    opts: { cursor?: string; before?: string; limit: number },
  ): Promise<AgentMessage[]> {
    if (opts.before) {
      const messages = await prisma.agentMessage.findMany({
        where: { conversationId: cid },
        orderBy: { createdAt: "desc" },
        take: opts.limit,
        cursor: { id: opts.before },
        skip: 1,
      });
      return messages.reverse().map((row) => decryptContentRow(row));
    }

    if (opts.cursor) {
      const messages = await prisma.agentMessage.findMany({
        where: { conversationId: cid },
        orderBy: { createdAt: "asc" },
        take: opts.limit,
        cursor: { id: opts.cursor },
        skip: 1,
      });
      return messages.map((row) => decryptContentRow(row));
    }

    return this.recentMessages(cid, opts.limit);
  }

  static async recentMessages(cid: string, limit: number): Promise<AgentMessage[]> {
    const msgs = await prisma.agentMessage.findMany({
      where: { conversationId: cid },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return msgs.reverse().map((row) => decryptContentRow(row));
  }

  static async touchConversation(cid: string, tx?: PrismaTransaction): Promise<void> {
    const client = tx ?? prisma;
    await client.agentConversation.update({
      where: { id: cid },
      data: { lastMessageAt: new Date() },
    });
  }

  static async markConversationRead(cid: string): Promise<AgentConversation> {
    return prisma.agentConversation.update({
      where: { id: cid },
      data: {
        unreadCount: 0,
        lastReadAt: new Date(),
      },
    });
  }

  static async incrementUnreadCount(cid: string, tx?: PrismaTransaction): Promise<void> {
    const client = tx ?? prisma;
    await client.agentConversation.update({
      where: { id: cid },
      data: { unreadCount: { increment: 1 } },
    });
  }

  static async findPendingAssistantSince(cid: string, since: Date): Promise<string | null> {
    const row = await prisma.agentMessage.findFirst({
      where: { conversationId: cid, role: "ASSISTANT", status: "PENDING", createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  static async failStuckPendingMessages(cid: string, cutoff: Date): Promise<number> {
    const { count } = await prisma.agentMessage.updateMany({
      where: { conversationId: cid, role: "ASSISTANT", status: "PENDING", createdAt: { lt: cutoff } },
      data: { status: "FAILED", metadata: { error: "interrupted" } },
    });
    return count;
  }
}

export default AgentChatRepository;
