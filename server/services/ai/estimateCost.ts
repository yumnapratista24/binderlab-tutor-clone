import { llmCatalog } from '@/lib/llmCatalog/catalog'
import type { ChatUsage } from './types'

export const FALLBACK_PRICE_PER_TOKEN = { prompt: 5e-6, completion: 25e-6 }

export interface TokenPrice {
  prompt: number
  completion: number
}

export type PriceLookup = (model: string) => Promise<TokenPrice | null>

const toPrice = (value: string | null | undefined) => {
  const n = value == null ? NaN : Number(value)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export const catalogPrice: PriceLookup = async (model) => {
  const snapshot = await llmCatalog().get()
  const entry = snapshot.models.find((m) => m.id === model)
  const prompt = toPrice(entry?.pricing.prompt)
  const completion = toPrice(entry?.pricing.completion)
  return prompt === null || completion === null ? null : { prompt, completion }
}

let defaultLookup: PriceLookup = catalogPrice

export function setPriceLookupForTesting(lookup: PriceLookup | null): void {
  defaultLookup = lookup ?? catalogPrice
}

export async function estimateCostUsd(
  model: string,
  usage: ChatUsage | undefined,
  lookup: PriceLookup = defaultLookup
): Promise<number | undefined> {
  if (!usage || (usage.inputTokens == null && usage.outputTokens == null)) return undefined
  let price: TokenPrice | null = null
  try {
    price = await lookup(model)
  } catch {
    price = null
  }
  const p = price ?? FALLBACK_PRICE_PER_TOKEN
  return (usage.inputTokens ?? 0) * p.prompt + (usage.outputTokens ?? 0) * p.completion
}
