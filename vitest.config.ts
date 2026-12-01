import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          globals: true,
          include: ['tests/server/**/*.test.ts', 'tests/unit/**/*.test.ts'],
          exclude: ['tests/server/integration/**']
        },
        resolve: {
          alias: {
            '@': fileURLToPath(new URL('./server', import.meta.url)),
            '~~': fileURLToPath(new URL('.', import.meta.url))
          }
        }
      },
      {
        test: {
          name: 'server-db',
          environment: 'node',
          globals: true,
          include: ['tests/server/integration/**/*.test.ts'],
          hookTimeout: 60_000,
          testTimeout: 30_000
        },
        resolve: {
          alias: {
            '@': fileURLToPath(new URL('./server', import.meta.url)),
            '~~': fileURLToPath(new URL('.', import.meta.url))
          }
        }
      },
      await defineVitestProject({
        test: {
          name: 'app',
          environment: 'nuxt',
          globals: true,
          include: ['tests/app/**/*.test.ts', 'tests/components/**/*.test.ts', 'tests/golden/**/*.test.ts']
        }
      })
    ]
  }
})
