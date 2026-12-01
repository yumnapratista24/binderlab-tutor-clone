export interface ServerEnv {
  nodeEnv: string
  databaseUrl: string
  supabaseUrl: string
  supabaseJwtSecret: string
  binderlabPlatformSecret: string
  tutorBotId: string
  tutorTokenSecret: string
  messageEncryptionKeyVersion: number
  adminUsername: string
  adminPasswordHash: string
  openrouterApiKey: string
  openrouterBaseUrl: string
  openrouterReferer: string
  openrouterAllowPrivateBaseUrl: boolean
  tutorDefaultModel: string
  tutorDefaultReasoningEffort: string | null
  tutorReplyMaxTokens: number
  tutorTimezone: string | null
  tutorChallengeEnabled: boolean
  llmDailyBudgetUsd: number
  trustProxyHops: number
  publicBaseUrl: string
}

function read(key: string): string | undefined {
  const value = process.env[`NUXT_${key}`] ?? process.env[key]
  return value === undefined ? undefined : value
}

function str(key: string, fallback = ''): string {
  const value = read(key)
  return value === undefined ? fallback : value.trim()
}

function bool(key: string, fallback: boolean): boolean {
  const value = read(key)
  if (value === undefined || value.trim() === '') return fallback
  return ['true', '1'].includes(value.trim().toLowerCase())
}

function num(key: string, fallback: number): number {
  const value = read(key)
  if (value === undefined || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function proxyHops(value: string | undefined): number {
  const v = (value ?? '').trim().toLowerCase()
  if (v === 'true') return 1
  const n = Number(v)
  return Number.isInteger(n) && n > 0 ? n : 0
}

export function env(): ServerEnv {
  const publicBaseUrl = str('PUBLIC_BASE_URL').replace(/\/+$/, '')
  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    databaseUrl: str('DATABASE_URL'),
    supabaseUrl: str('SUPABASE_URL').replace(/\/+$/, ''),
    supabaseJwtSecret: str('SUPABASE_JWT_SECRET'),
    binderlabPlatformSecret: str('BINDERLAB_PLATFORM_SECRET'),
    tutorBotId: str('TUTOR_BOT_ID'),
    tutorTokenSecret: str('TUTOR_TOKEN_SECRET'),
    messageEncryptionKeyVersion: num('MESSAGE_ENCRYPTION_KEY_VERSION', 1),
    adminUsername: str('ADMIN_USERNAME'),
    adminPasswordHash: str('ADMIN_PASSWORD_HASH'),
    openrouterApiKey: str('OPENROUTER_API_KEY'),
    openrouterBaseUrl: str('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1') || 'https://openrouter.ai/api/v1',
    openrouterReferer: str('OPENROUTER_REFERER') || publicBaseUrl,
    openrouterAllowPrivateBaseUrl: bool('OPENROUTER_ALLOW_PRIVATE_BASE_URL', false),
    tutorDefaultModel: str('TUTOR_DEFAULT_MODEL', 'deepseek/deepseek-v4-flash') || 'deepseek/deepseek-v4-flash',
    tutorDefaultReasoningEffort: str('TUTOR_DEFAULT_REASONING_EFFORT') || null,
    tutorReplyMaxTokens: num('TUTOR_REPLY_MAX_TOKENS', 8000),
    tutorTimezone: read('TUTOR_TIMEZONE') === undefined ? 'Asia/Jakarta' : str('TUTOR_TIMEZONE') || null,
    tutorChallengeEnabled: getBooleanEnvDefaultOn('TUTOR_CHALLENGE_ENABLED'),
    llmDailyBudgetUsd: num('LLM_DAILY_BUDGET_USD', 50),
    trustProxyHops: proxyHops(read('TRUST_PROXY')),
    publicBaseUrl
  }
}

export function getBooleanEnvDefaultOn(key: string, defaultValue: boolean = true): boolean {
  const value = read(key)
  if (value === undefined || value === '') {
    return defaultValue
  }
  return value.toLowerCase() !== 'false'
}

export function encryptionKey(version: number): string | undefined {
  return read(`MESSAGE_ENCRYPTION_KEY_V${version}`)
}

export function decodePasswordHash(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('$')) return trimmed
  return Buffer.from(trimmed, 'base64').toString('utf8').trim()
}

export function assertBootEnv(e: ServerEnv = env()): string[] {
  const missing: string[] = []
  if (!e.tutorBotId) missing.push('NUXT_TUTOR_BOT_ID')
  if (e.openrouterAllowPrivateBaseUrl && e.nodeEnv !== 'test') {
    missing.push('NUXT_OPENROUTER_ALLOW_PRIVATE_BASE_URL is only allowed when NODE_ENV=test')
  }
  if (e.nodeEnv === 'production') {
    if (!/^https:\/\/[^/]+/.test(e.publicBaseUrl)) missing.push('NUXT_PUBLIC_BASE_URL must be an absolute https URL')
    if (Buffer.byteLength(e.tutorTokenSecret) < 32) missing.push('NUXT_TUTOR_TOKEN_SECRET must be at least 32 bytes')
    const key = encryptionKey(e.messageEncryptionKeyVersion) ?? ''
    if (!/^[0-9a-fA-F]{64}$/.test(key.trim())) {
      missing.push(`NUXT_MESSAGE_ENCRYPTION_KEY_V${e.messageEncryptionKeyVersion} must be 64 hex chars`)
    }
    if (!e.binderlabPlatformSecret) missing.push('NUXT_BINDERLAB_PLATFORM_SECRET')
    if (!e.openrouterApiKey) missing.push('NUXT_OPENROUTER_API_KEY')
    if (!e.supabaseUrl) missing.push('NUXT_SUPABASE_URL')
    if (!e.adminUsername) missing.push('NUXT_ADMIN_USERNAME')
    if (!/^\$2[aby]\$\d{2}\$/.test(decodePasswordHash(e.adminPasswordHash))) {
      missing.push('NUXT_ADMIN_PASSWORD_HASH must be base64 of a bcrypt hash (boot.admin_hash_invalid)')
    }
  }
  return missing
}
