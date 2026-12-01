import { adminError } from '@/lib/admin/errors'
import { toLlmProfileDto } from '@/lib/admin/dto'
import type { CatalogSnapshot } from '@/lib/llmCatalog/catalog'
import {
  buildProfileInput,
  validateProfileAgainstCatalog,
  type ProfileInput
} from '@/lib/llmCatalog/validateProfile'
import type { LlmProfile } from '@prisma/client'

export interface ProfileStore {
  list(): Promise<LlmProfile[]>
  findById(id: string): Promise<LlmProfile | null>
  create(input: ProfileInput): Promise<LlmProfile>
  update(id: string, input: ProfileInput): Promise<LlmProfile>
  delete(id: string): Promise<boolean | void>
  activate(id: string): Promise<void>
}

export interface ProfileServiceDeps {
  store: ProfileStore
  catalog: () => Promise<Pick<CatalogSnapshot, 'models' | 'stale'>>
  warn?: (message: string) => void
}

export function createLlmProfileService(deps: ProfileServiceDeps) {
  async function validated(body: unknown): Promise<ProfileInput> {
    const input = buildProfileInput(body)
    validateProfileAgainstCatalog(input, await deps.catalog(), () =>
      deps.warn?.('llm catalog unavailable, profile validated by format only')
    )
    return input
  }

  async function mustFind(id: string): Promise<LlmProfile> {
    const profile = await deps.store.findById(id)
    if (!profile) throw adminError(404, 'profile not found', 'PROFILE_NOT_FOUND')
    return profile
  }

  return {
    async list() {
      const profiles = await deps.store.list()
      return {
        profiles: profiles.map(toLlmProfileDto),
        active_profile_id: profiles.find((p) => p.isActive)?.id ?? null
      }
    },
    async create(body: unknown) {
      return toLlmProfileDto(await deps.store.create(await validated(body)))
    },
    async update(id: string, body: unknown) {
      await mustFind(id)
      return toLlmProfileDto(await deps.store.update(id, await validated(body)))
    },
    async remove(id: string) {
      const profile = await mustFind(id)
      if (profile.isDefault) throw adminError(409, 'default profile cannot be deleted', 'PROFILE_DEFAULT')
      if (profile.isActive) throw adminError(409, 'active profile cannot be deleted', 'PROFILE_ACTIVE')
      const deleted = await deps.store.delete(id)
      if (deleted === false) {
        const again = await deps.store.findById(id)
        if (!again) throw adminError(404, 'profile not found', 'PROFILE_NOT_FOUND')
        throw adminError(409, again.isDefault ? 'default profile cannot be deleted' : 'active profile cannot be deleted', again.isDefault ? 'PROFILE_DEFAULT' : 'PROFILE_ACTIVE')
      }
    },
    async activate(id: string) {
      await mustFind(id)
      try {
        await deps.store.activate(id)
      } catch (error) {
        const code = (error as { code?: string } | null)?.code
        if (code === 'P2002') throw adminError(409, 'another profile was activated concurrently', 'PROFILE_CONFLICT')
        if (code === 'P2025') throw adminError(404, 'profile not found', 'PROFILE_NOT_FOUND')
        throw error
      }
      return { active_profile_id: id }
    }
  }
}

export type LlmProfileService = ReturnType<typeof createLlmProfileService>
