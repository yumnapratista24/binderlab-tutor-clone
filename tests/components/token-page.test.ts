import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import TokenPage from '~/pages/t/[token].vue'
import { mockTutorApi } from './tutor-api'
import { openingMessage } from '../fixtures/mock-tutor-api'

let disposers: (() => void)[] = []
afterEach(() => {
  disposers.forEach(d => d())
  disposers = []
})

async function until(check: () => boolean, ms = 2000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await flushPromises()
    await new Promise(r => setTimeout(r, 5))
  }
}

describe('/t/[token]', () => {
  it('resolves the token and authorises every call with it', async () => {
    const token = 'mock-st.mac123'
    const api = mockTutorApi('mock-st', { token, messages: () => [openingMessage('mock-st')] })
    disposers.push(api.dispose)
    const w = await mountSuspended(TokenPage, { route: `/t/${token}` })
    disposers.push(() => w.unmount())
    await until(() => (w.find('[data-testid="navbar-primary"]').exists() ? w.get('[data-testid="navbar-primary"]').text() : '') === 'Statistika Dasar · Mendampingi Dr. Sri Handayani')
    await until(() => api.calls.some(c => c.path.endsWith('/messages')))
    for (const call of api.calls) expect(call.authorization).toBe(`Bearer ${token}`)
    await until(() => w.find('[data-testid="login-prompt"]').exists())
    expect(w.get('[data-testid="login-prompt"]').text()).toContain('Punya akun? Masuk untuk melihat semua sesimu.')
  })

  it('shows the invalid-link page on 404', async () => {
    disposers.push(
      registerEndpoint('/api/t/bad.token', {
        method: 'GET',
        handler: (event) => {
          event.node.res.statusCode = 404
          return { message: 'not found', code: 'TOKEN_INVALID' }
        }
      })
    )
    const w = await mountSuspended(TokenPage, { route: '/t/bad.token' })
    disposers.push(() => w.unmount())
    await until(() => w.find('[data-testid="status-message"]').exists())
    expect(w.text()).toBe('Tautan ini tidak valid.')
  })

  it('?lang=en switches the UI to English for QA', async () => {
    const token = 'mock-al.mac456'
    const api = mockTutorApi('mock-al', { token, messages: () => [openingMessage('mock-al')] })
    disposers.push(api.dispose)
    const w = await mountSuspended(TokenPage, { route: `/t/${token}?lang=en` })
    disposers.push(async () => {
      w.unmount()
      await useNuxtApp().$i18n.setLocale('id')
    })
    await until(() => (w.find('[data-testid="navbar-primary"]').exists() ? w.get('[data-testid="navbar-primary"]').text() : '') === 'Aljabar Linier · Assisting Prof. Andi Wijaya')
  })
})
