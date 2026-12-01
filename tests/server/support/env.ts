export const TEST_BOT_ID = 'bot-tutor-1'
export const TEST_PLATFORM_SECRET = 'platform-secret-for-tests'
export const TEST_SUPABASE_URL = 'https://project.supabase.test'

export function applyTestEnv(): void {
  process.env.NUXT_TUTOR_BOT_ID = TEST_BOT_ID
  process.env.NUXT_BINDERLAB_PLATFORM_SECRET = TEST_PLATFORM_SECRET
  process.env.NUXT_TUTOR_TOKEN_SECRET = 'token-secret-0123456789abcdef0123456789abcdef'
  process.env.NUXT_MESSAGE_ENCRYPTION_KEY_V1 = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff'
  process.env.NUXT_MESSAGE_ENCRYPTION_KEY_VERSION = '1'
  process.env.NUXT_PUBLIC_BASE_URL = 'https://tutor.test'
  process.env.NUXT_SUPABASE_URL = TEST_SUPABASE_URL
  process.env.NUXT_OPENROUTER_API_KEY = 'or-test-key'
  process.env.NUXT_TUTOR_TIMEZONE = 'Asia/Jakarta'
  process.env.NUXT_LLM_DAILY_BUDGET_USD = '50'
  delete process.env.NUXT_TUTOR_CHALLENGE_ENABLED
}
