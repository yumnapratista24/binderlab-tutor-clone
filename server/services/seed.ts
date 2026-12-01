import { assertBootEnv, env } from '@/lib/env'
import { BotRepository } from '@/repositories/bot.repository'
import { LlmProfileRepository } from '@/repositories/llmProfile.repository'

export async function ensureSeeded(): Promise<{ botId: string; profileId: string }> {
  const problems = assertBootEnv()
  if (problems.length > 0) throw new Error(`invalid environment: ${problems.join(', ')}`)
  const bot = await BotRepository.ensureSeeded(env().tutorBotId)
  const profile = await LlmProfileRepository.ensureDefault()
  return { botId: bot.id, profileId: profile.id }
}
