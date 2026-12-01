import { asMap, maps, str, toInt, tryParseDate } from '../tutor/dart'

export interface AdminStudent {
  id: string
  email: string
  displayName: string | null
  authUserId: string | null
  claimedAt: Date | null
  conversationsTotal: number
  lastSeenAt: Date | null
}

export function adminStudentFromJson(j: Record<string, unknown>): AdminStudent {
  return {
    id: str(j.id) ?? '',
    email: str(j.email) ?? '',
    displayName: str(j.display_name),
    authUserId: str(j.auth_user_id),
    claimedAt: tryParseDate(j.claimed_at),
    conversationsTotal: toInt(j.conversations_total) ?? 0,
    lastSeenAt: tryParseDate(j.last_seen_at)
  }
}

export function adminStudentsFromResponse(body: unknown): AdminStudent[] {
  return maps(asMap(body)?.students).map(adminStudentFromJson)
}

export interface AdminStats {
  turns: number
  conversationsCreated: number
  llmCostUsd: number
  byModel: Array<{ model: string, calls: number, costUsd: number }>
}

export function adminStatsFromResponse(body: unknown): AdminStats {
  const b = asMap(body) ?? {}
  return {
    turns: toInt(b.turns) ?? 0,
    conversationsCreated: toInt(b.conversations_created) ?? 0,
    llmCostUsd: typeof b.llm_cost_usd === 'number' ? b.llm_cost_usd : 0,
    byModel: maps(b.by_model).map(m => ({
      model: str(m.model) ?? '',
      calls: toInt(m.calls) ?? 0,
      costUsd: typeof m.cost_usd === 'number' ? m.cost_usd : 0
    }))
  }
}

export function statsRangeQuery(from: string, to: string): Record<string, string> {
  const query: Record<string, string> = {}
  if (from !== '') query.from = from
  if (to !== '') {
    const d = new Date(`${to}T00:00:00.000Z`)
    d.setUTCDate(d.getUTCDate() + 1)
    query.to = d.toISOString().slice(0, 10)
  }
  return query
}
