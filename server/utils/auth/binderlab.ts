import crypto from 'node:crypto'
import type { Bot } from '@prisma/client'
import { getHeader, type EventHandlerRequest, type H3Event } from 'h3'
import { env } from '@/lib/env'
import { integrationError } from '@/lib/http/errors'
import { clientIp } from '@/lib/http/clientIp'
import { rateLimiter } from '@/lib/rate-limit'
import { BotRepository } from '@/repositories/bot.repository'
import { defineIntegrationHandler } from '../handlers'

const MAX_BODY_BYTES = 1024 * 1024
const INTEGRATION_LIMIT = { limit: 600, windowMs: 60_000 }

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function verifyPlatformToken(event: H3Event): void {
  const expected = env().binderlabPlatformSecret
  if (!expected) throw integrationError(401, 'Invalid platform credentials', 'INVALID_PLATFORM_TOKEN')
  const header = getHeader(event, 'authorization') ?? ''
  const provided = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''
  if (!provided || !secretsMatch(provided, expected)) {
    throw integrationError(401, 'Invalid platform credentials', 'INVALID_PLATFORM_TOKEN')
  }
}

function guard(event: H3Event): void {
  verifyPlatformToken(event)
  const verdict = rateLimiter.hit(`integration:${clientIp(event)}`, INTEGRATION_LIMIT.limit, INTEGRATION_LIMIT.windowMs)
  if (!verdict.ok) throw integrationError(429, 'Rate limit exceeded', 'RATE_LIMIT_EXCEEDED')
  const length = Number(getHeader(event, 'content-length') ?? 0)
  if (length > MAX_BODY_BYTES) throw integrationError(413, 'Payload too large', 'PAYLOAD_TOO_LARGE')
}

export async function requireBinderlabBot(event: H3Event): Promise<Bot> {
  const botId = getHeader(event, 'x-bot-id')
  if (!botId) throw integrationError(401, 'Missing X-Bot-ID header', 'MISSING_BOT_ID')
  const bot = await BotRepository.findLiveById(botId)
  if (!bot) throw integrationError(404, 'Bot not found', 'BOT_NOT_FOUND')
  if (bot.kind !== 'AI_AGENT') throw integrationError(400, 'Bot is not an AI agent', 'BOT_NOT_AI_AGENT')
  return bot
}

export function defineBinderlabHandler<T>(handler: (event: H3Event<EventHandlerRequest>) => T | Promise<T>) {
  return defineIntegrationHandler(async (event) => {
    guard(event)
    return handler(event)
  })
}

export function defineBinderlabBotHandler<T>(
  handler: (event: H3Event<EventHandlerRequest>, bot: Bot) => T | Promise<T>
) {
  return defineIntegrationHandler(async (event) => {
    guard(event)
    const bot = await requireBinderlabBot(event)
    return handler(event, bot)
  })
}
