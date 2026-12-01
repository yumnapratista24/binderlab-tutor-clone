import type { LlmProfile } from '@prisma/client'
import { env } from '@/lib/env'
import { unprocessable } from '@/lib/http/errors'
import { pickJudgeModel } from '@/lib/tutor/tutorJudge'
import { LlmProfileRepository } from '@/repositories/llmProfile.repository'
import { OpenRouterProvider } from './openrouter.provider'
import type { LlmProvider } from './types'

export interface ResolvedModels {
  profileId: string | null
  reply: { model: string; reasoningEffort: string | null }
  judgeModel: string
  verifyModel: string
}

export interface ResolvedProvider extends ResolvedModels {
  provider: LlmProvider
}

type ProviderFactory = () => LlmProvider

let factoryOverride: ProviderFactory | null = null

export function setProviderFactoryForTesting(factory: ProviderFactory | null): void {
  factoryOverride = factory
}

export function resolveModels(profile: Pick<LlmProfile, 'id' | 'replyModel' | 'replyReasoningEffort' | 'judgeModel' | 'verifyModel'> | null): ResolvedModels {
  const replyModel = profile?.replyModel || env().tutorDefaultModel
  const judgeModel = profile?.judgeModel || pickJudgeModel(replyModel)
  return {
    profileId: profile?.id ?? null,
    reply: { model: replyModel, reasoningEffort: profile ? profile.replyReasoningEffort : env().tutorDefaultReasoningEffort },
    judgeModel,
    verifyModel: profile?.verifyModel || judgeModel
  }
}

export function createProvider(): LlmProvider {
  if (factoryOverride) return factoryOverride()
  const e = env()
  if (!e.openrouterApiKey) {
    throw unprocessable('API key missing or invalid', { fields: [{ path: 'apiKey', message: 'API key missing or invalid' }] })
  }
  return new OpenRouterProvider({
    apiKey: e.openrouterApiKey,
    baseUrl: e.openrouterBaseUrl,
    referer: e.openrouterReferer || undefined,
    allowPrivateBaseUrl: e.openrouterAllowPrivateBaseUrl
  })
}

export async function resolveProvider(): Promise<ResolvedProvider> {
  const profile = await LlmProfileRepository.getActive()
  return { ...resolveModels(profile), provider: createProvider() }
}
