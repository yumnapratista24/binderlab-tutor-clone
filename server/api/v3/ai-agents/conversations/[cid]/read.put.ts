import { AgentChatRepository } from '@/repositories/agentChat.repository'
import { defineStudentHandler } from '@/utils/auth/student'

export default defineStudentHandler((_event, access) => AgentChatRepository.markConversationRead(access.conversation.id))
