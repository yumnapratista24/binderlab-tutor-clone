import { getQuery } from 'h3'
import { llmCatalog } from '@/lib/llmCatalog/catalog'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const q = String(getQuery(event).q ?? '').trim().toLowerCase()
  const { fetched_at, stale, models } = await llmCatalog().get()
  return {
    fetched_at,
    ...(stale ? { stale: true } : {}),
    models: q ? models.filter((m) => m.id.toLowerCase().includes(q)) : models
  }
})
