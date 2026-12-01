import { env } from '@/lib/env'
import { logger } from '@/lib/logger'
import { LlmCallRepository } from '@/repositories/llmCall.repository'

const CACHE_MS = 30_000
let cached: { at: number; dayStart: number; cost: number } | null = null

export function utcDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export function resetBudgetCache(): void {
  cached = null
}

export async function dailyBudgetExceeded(now: Date = new Date()): Promise<boolean> {
  const budget = env().llmDailyBudgetUsd
  if (!(budget > 0)) return false
  const dayStart = utcDayStart(now).getTime()
  if (!cached || cached.dayStart !== dayStart || now.getTime() - cached.at > CACHE_MS) {
    cached = { at: now.getTime(), dayStart, cost: await LlmCallRepository.costSince(new Date(dayStart)) }
  }
  if (cached.cost > budget) {
    logger.error('llm.daily_budget_exceeded', { budget_usd: budget, spent_usd: cached.cost })
    return true
  }
  return false
}
