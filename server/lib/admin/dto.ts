import type {
  AgentConversation,
  AgentMessage,
  Bot,
  ClassTutor,
  LlmCall,
  LlmProfile,
  Student,
  TutorConversation,
  TutorEvent
} from '@prisma/client'
import type {
  AssessmentRailItem,
  ObservedClassItem,
  ObservedStudentItem
} from '@/repositories/observer.repository'

export function toAgentDto(bot: Bot) {
  return {
    id: bot.id,
    name: bot.name,
    username: bot.username,
    avatar: bot.avatar,
    description: bot.description,
    system_prompt: bot.systemPrompt,
    is_active: bot.isActive,
    created_at: bot.createdAt,
    updated_at: bot.updatedAt
  }
}

export function toLlmProfileDto(profile: LlmProfile) {
  return {
    id: profile.id,
    name: profile.name,
    is_default: profile.isDefault,
    roles: {
      reply: {
        model: profile.replyModel,
        ...(profile.replyReasoningEffort ? { reasoning_effort: profile.replyReasoningEffort } : {})
      },
      ...(profile.judgeModel ? { judge: { model: profile.judgeModel } } : {}),
      ...(profile.verifyModel ? { verify: { model: profile.verifyModel } } : {})
    },
    active: profile.isActive,
    created_at: profile.createdAt,
    updated_at: profile.updatedAt
  }
}

export function toMessageDto(message: AgentMessage) {
  return {
    id: message.id,
    conversation_id: message.conversationId,
    role: message.role,
    content: message.content,
    status: message.status,
    metadata: message.metadata,
    created_at: message.createdAt,
    attachments: []
  }
}

export function toObservedClassDto(c: ObservedClassItem) {
  return {
    class_tutor_id: c.classTutorId,
    external_class_id: c.externalClassId,
    class_label: c.classLabel,
    class_status: c.classStatus,
    bot_id: c.botId,
    bot_name: c.botName,
    bot_username: c.botUsername,
    bot_avatar: c.botAvatar,
    teacher_name: c.teacherName,
    course_name: c.courseName,
    teacher_avatar: null,
    unread: c.unread
  }
}

export function toAssessmentRailDto(item: AssessmentRailItem) {
  return {
    group_key: item.groupKey,
    is_legacy: item.isLegacy,
    label: item.label,
    published_at: item.sortAt,
    unread: item.unread
  }
}

export function toObservedStudentDto(item: ObservedStudentItem) {
  return {
    student_id: item.studentId,
    student_name: item.studentName,
    student_avatar: null,
    conversation_id: item.conversationId,
    tutor_status: item.tutorStatus,
    sort_at: item.sortAt,
    unread: item.unread
  }
}

export function toStudentDto(
  student: Student & { _count?: { conversations: number } }
) {
  return {
    id: student.id,
    email: student.email,
    display_name: student.displayName,
    auth_user_id: student.authUserId,
    claimed_at: student.claimedAt,
    conversations_total: student._count?.conversations ?? 0,
    last_seen_at: student.lastSeenAt
  }
}

export function toLlmCallDto(call: LlmCall) {
  return {
    id: call.id,
    role: call.role,
    model: call.model,
    upstream_provider: call.upstreamProvider,
    input_tokens: call.inputTokens,
    output_tokens: call.outputTokens,
    cached_input_tokens: call.cachedInputTokens,
    reasoning_tokens: call.reasoningTokens,
    cost_usd: call.costUsd === null ? null : Number(call.costUsd),
    latency_ms: call.latencyMs,
    status: call.status,
    estimated: call.estimated,
    error: call.error,
    created_at: call.createdAt
  }
}

export function toTutorEventDto(event: TutorEvent) {
  return {
    seq: event.seq,
    gap_id: event.gapId,
    type: event.type,
    actor: event.actor,
    payload: event.payload,
    occurred_at: event.occurredAt
  }
}

export function toConversationDetailDto(
  conversation: AgentConversation & {
    student: Student
    tutorConversation: (TutorConversation & { classTutor: ClassTutor }) | null
  },
  tutorUrl: string
) {
  const tutor = conversation.tutorConversation
  return {
    conversation: {
      id: conversation.id,
      bot_id: conversation.botId,
      owner_id: conversation.ownerId,
      title: conversation.title,
      last_message_at: conversation.lastMessageAt,
      unread_count: conversation.unreadCount,
      last_read_at: conversation.lastReadAt,
      purpose: conversation.purpose,
      created_at: conversation.createdAt,
      updated_at: conversation.updatedAt
    },
    tutor: {
      status: tutor!.status,
      session_ref: tutor!.sessionRef,
      gaps: tutor!.gaps,
      completed_at: tutor!.completedAt,
      version: tutor!.version
    },
    class_tutor: {
      id: tutor!.classTutor.id,
      external_class_id: tutor!.classTutor.externalClassId,
      class_label: tutor!.classTutor.classLabel,
      status: tutor!.classTutor.status,
      campus_ref: tutor!.classTutor.campusRef,
      teacher_name: tutor!.classTutor.teacherName,
      course_name: tutor!.classTutor.courseName
    },
    student: {
      id: conversation.student.id,
      email: conversation.student.email,
      display_name: conversation.student.displayName,
      auth_user_id: conversation.student.authUserId,
      claimed_at: conversation.student.claimedAt
    },
    tutor_url: tutorUrl
  }
}
