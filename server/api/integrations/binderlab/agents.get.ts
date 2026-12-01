import { defineBinderlabHandler } from '@/utils/auth/binderlab'
import { BotRepository } from '@/repositories/bot.repository'

export default defineBinderlabHandler(async () => {
  const agent = await BotRepository.getTutorAgent()
  return {
    agents: agent
      ? [{ bot_id: agent.id, name: agent.name, owner_binder_user_id: null, owner_name: null }]
      : []
  }
})
