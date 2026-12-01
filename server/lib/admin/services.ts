import { createLlmProfileService, type LlmProfileService } from '@/lib/admin/llmProfileService'
import { logger } from '@/lib/logger'
import { llmCatalog } from '@/lib/llmCatalog/catalog'
import { LlmProfileAdminRepository } from '@/repositories/llmProfileAdmin.repository'

let profiles: LlmProfileService | undefined

export function llmProfileService(): LlmProfileService {
  profiles ??= createLlmProfileService({
    store: LlmProfileAdminRepository,
    catalog: () => llmCatalog().get(),
    warn: (message) => logger.warn(message)
  })
  return profiles
}
