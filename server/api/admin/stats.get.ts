import { getQuery } from 'h3'
import { parseStatsRange } from '@/lib/admin/studentPatch'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const stats = await AdminRepository.stats(parseStatsRange(getQuery(event)))
  return {
    turns: stats.turns,
    conversations_created: stats.conversationsCreated,
    llm_cost_usd: stats.total === null ? 0 : Number(stats.total),
    by_model: stats.byModel.map((row) => ({
      model: row.model,
      calls: row._count._all,
      cost_usd: row._sum.costUsd === null ? 0 : Number(row._sum.costUsd)
    }))
  }
})
