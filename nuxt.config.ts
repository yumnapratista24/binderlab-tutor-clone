import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'

const privatePage = {
  ssr: false,
  headers: {
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store'
  }
}

export default defineNuxtConfig({
  compatibilityDate: '2026-11-30',
  devtools: { enabled: false },
  modules: ['@nuxt/fonts', '@nuxt/icon', '@nuxtjs/i18n'],
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()]
  },
  typescript: {
    strict: true,
    typeCheck: false,
    nodeTsConfig: {
      compilerOptions: {
        paths: { '@/*': ['../server/*'] }
      }
    }
  },
  fonts: {
    families: [
      { name: 'Inter', provider: 'google', weights: [400, 500, 600, 700] },
      { name: 'Source Serif 4', provider: 'google', weights: [400, 600] }
    ]
  },
  icon: {
    mode: 'svg',
    serverBundle: 'local'
  },
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: 'id',
    detectBrowserLanguage: false,
    locales: [
      {
        code: 'id',
        language: 'id-ID',
        name: 'Bahasa Indonesia',
        files: ['id/student.json', 'id/auth.json', 'id/admin.json']
      },
      {
        code: 'en',
        language: 'en-US',
        name: 'English',
        files: ['en/student.json', 'en/auth.json', 'en/admin.json']
      }
    ],
    vueI18n: 'i18n.config.ts'
  },
  runtimeConfig: {
    databaseUrl: '',
    directUrl: '',
    supabaseUrl: '',
    supabaseJwtSecret: '',
    binderlabPlatformSecret: '',
    tutorBotId: '',
    tutorTokenSecret: '',
    messageEncryptionKeyV1: '',
    messageEncryptionKeyVersion: '1',
    adminUsername: '',
    adminPasswordHash: '',
    openrouterApiKey: '',
    openrouterBaseUrl: 'https://openrouter.ai/api/v1',
    openrouterReferer: '',
    openrouterAllowPrivateBaseUrl: 'false',
    tutorDefaultModel: 'deepseek/deepseek-v4-flash',
    tutorDefaultReasoningEffort: '',
    tutorReplyMaxTokens: '8000',
    tutorTimezone: 'Asia/Jakarta',
    tutorChallengeEnabled: 'true',
    llmDailyBudgetUsd: '50',
    trustProxy: 'false',
    public: {
      supabaseUrl: '',
      supabasePublishableKey: '',
      baseUrl: '',
      binderlabWebBaseUrl: 'https://binderlab.app'
    }
  },
  routeRules: {
    '/': privatePage,
    '/login': privatePage,
    '/register': privatePage,
    '/check-email': privatePage,
    '/reset-password': privatePage,
    '/t/**': privatePage,
    '/c/**': privatePage,
    '/auth/**': privatePage,
    '/admin/**': privatePage,
    '/api/**': { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } },
    '/**': { headers: { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } }
  },
  hooks: {
    'prepare:types'({ tsConfig }) {
      const paths = tsConfig.compilerOptions?.paths
      if (paths) paths['@/*'] = ['../app/*', '../server/*']
    }
  },
  nitro: {
    preset: 'node-server',
    alias: { '@': fileURLToPath(new URL('./server', import.meta.url)) },
    typescript: {
      tsConfig: {
        compilerOptions: {
          paths: { '@/*': ['../server/*'] }
        }
      }
    }
  }
})
