import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { readBody } from 'h3'
import { defineComponent, h as vueH } from 'vue'
import LlmProfileFormDialog from '~/components/admin/LlmProfileFormDialog.vue'
import ModelPicker from '~/components/admin/ModelPicker.vue'
import AdminLoginPage from '~/pages/admin/login.vue'
import adminMiddleware from '~/middleware/admin'
import authMiddleware from '~/middleware/auth'
import guestMiddleware from '~/middleware/guest'
import { catalogFromResponse, profileFromJson } from '~/lib/admin/llm-profile'

const h = vi.hoisted(() => ({ navigate: vi.fn(async () => undefined), sessionValue: { value: null as unknown } }))

mockNuxtImport('navigateTo', () => h.navigate)
mockNuxtImport('useSession', () => () => ({
  session: ref(h.sessionValue.value),
  ready: ref(true),
  init: async () => {},
  markReady: () => {},
  whenReady: async () => h.sessionValue.value,
  accessToken: async () => null,
  signOut: async () => {}
}))

let disposers: Array<() => void> = []
beforeEach(() => {
  vi.clearAllMocks()
  h.sessionValue.value = null
  useState('admin-session').value = null
})
afterEach(() => {
  disposers.forEach(d => d())
  disposers = []
  document.body.innerHTML = ''
})

const catalog = catalogFromResponse({
  models: [
    { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', context_length: 128000, pricing: { prompt: '0.0000003', completion: '0.0000012' }, supports_reasoning: true },
    { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini', context_length: 128000, pricing: { prompt: '0.00000015', completion: '0.0000006' }, supports_reasoning: false },
    { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5', context_length: 200000, pricing: { prompt: '0.000001', completion: '0.000005' }, supports_reasoning: true }
  ]
})

describe('ModelPicker', () => {
  const mountPicker = (modelValue = '') =>
    mountSuspended(ModelPicker, { props: { modelValue, models: catalog.models, label: 'Model jawaban', debounceMs: 0 } })

  it('is an accessible combobox that filters the catalog by id or name', async () => {
    const wrapper = await mountPicker()
    const input = wrapper.find('input')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('focus')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(3)
    await input.setValue('gpt')
    await new Promise(r => setTimeout(r, 5))
    const options = wrapper.findAll('[role="option"]')
    expect(options).toHaveLength(1)
    expect(options[0]!.text()).toContain('openai/gpt-4o-mini')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['gpt'])
  })

  it('lists the whole catalog on focus even when a model is already selected', async () => {
    const wrapper = await mountPicker(catalog.models[0]!.id)
    const input = wrapper.find('input')
    await input.trigger('focus')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(catalog.models.length)
    await input.setValue('gpt')
    await new Promise(r => setTimeout(r, 5))
    expect(wrapper.findAll('[role="option"]')).toHaveLength(1)
  })

  it('selects with the keyboard and closes with Escape', async () => {
    const wrapper = await mountPicker()
    const input = wrapper.find('input')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[1]!.attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual(['openai/gpt-4o-mini'])
    expect(input.attributes('aria-expanded')).toBe('false')
    await input.trigger('focus')
    await input.trigger('keydown', { key: 'Escape' })
    expect(input.attributes('aria-expanded')).toBe('false')
  })

  it('shows context, price and a reasoning marker per row', async () => {
    const wrapper = await mountPicker()
    await wrapper.find('input').trigger('focus')
    const first = wrapper.findAll('[role="option"]')[0]!
    expect(first.text()).toContain('DeepSeek V4 Flash')
    expect(first.text()).toContain('128k')
    expect(first.text()).toContain('$0.3 / $1.2 per 1M token')
    expect(first.find('[title="Mendukung penalaran"], svg, span.iconify').exists()).toBe(true)
  })

  it('marks a saved value that is not in the catalog', async () => {
    const wrapper = await mountPicker('legacy/model-x')
    expect(wrapper.text()).toContain('Tidak ada di katalog')
  })

  it('renders the field error', async () => {
    const wrapper = await mountSuspended(ModelPicker, { props: { modelValue: 'a/b', models: catalog.models, label: 'M', error: 'Salah' } })
    expect(wrapper.find('[role="alert"]').text()).toBe('Salah')
    expect(wrapper.find('input').attributes('aria-invalid')).toBe('true')
  })
})

describe('LlmProfileFormDialog', () => {
  const body = () => document.body

  function mountDialog(profile: ReturnType<typeof profileFromJson> | null = null) {
    return mountSuspended(LlmProfileFormDialog, { props: { open: true, profile, catalog, catalogLoading: false } })
  }

  const setInput = async (selector: string, value: string) => {
    const el = body().querySelector<HTMLInputElement>(selector)!
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
  }

  it('renders the reasoning effort select only for models that support reasoning, and resets it otherwise', async () => {
    await mountDialog()
    await setInput('input[role="combobox"]', 'openai/gpt-4o-mini')
    expect(body().querySelector('select')).toBeNull()
    await setInput('input[role="combobox"]', 'deepseek/deepseek-v4-flash')
    const select = body().querySelector<HTMLSelectElement>('select')!
    expect(select).not.toBeNull()
    select.value = 'high'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    await setInput('input[role="combobox"]', 'openai/gpt-4o-mini')
    expect(body().querySelector('select')).toBeNull()
    expect(body().textContent).toContain('Model ini tidak mendukung penalaran.')
  })

  it('validates required fields before calling the API', async () => {
    let called = false
    disposers.push(registerEndpoint('/api/admin/llm-profiles', { method: 'POST', handler: () => ((called = true), {}) }))
    await mountDialog()
    body().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await flushPromises()
    expect(body().textContent).toContain('Nama wajib diisi.')
    expect(body().textContent).toContain('Pilih model.')
    expect(called).toBe(false)
  })

  it('sends the CSRF header and the payload, then emits saved', async () => {
    useState('admin-session').value = { username: 'admin', csrfToken: 'csrf-1' }
    const seen: { csrf?: string | null, body?: unknown } = {}
    disposers.push(
      registerEndpoint('/api/admin/llm-profiles', {
        method: 'POST',
        handler: async (event) => {
          seen.csrf = event.headers.get('x-csrf-token')
          seen.body = await readBody(event)
          return { id: 'p1' }
        }
      })
    )
    const wrapper = await mountDialog()
    await setInput('input:not([role="combobox"])', 'Profil baru')
    await setInput('input[role="combobox"]', 'deepseek/deepseek-v4-flash')
    body().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(wrapper.emitted('saved')).toBeTruthy())
    expect(seen.csrf).toBe('csrf-1')
    expect(seen.body).toEqual({ name: 'Profil baru', roles: { reply: { model: 'deepseek/deepseek-v4-flash' } } })
  })

  it('maps MODEL_UNKNOWN from the server onto the picker', async () => {
    disposers.push(
      registerEndpoint('/api/admin/llm-profiles', {
        method: 'POST',
        handler: (event) => {
          event.node.res.statusCode = 422
          return { message: 'model "ghost/model" is not in the OpenRouter catalog', code: 'MODEL_UNKNOWN' }
        }
      })
    )
    await mountDialog()
    await setInput('input:not([role="combobox"])', 'P')
    await setInput('input[role="combobox"]', 'ghost/model')
    body().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(body().textContent).toContain('Model ini tidak ada di katalog OpenRouter.'))
    expect(body().querySelector('input[role="combobox"]')!.getAttribute('aria-invalid')).toBe('true')
  })

  it('maps REASONING_UNSUPPORTED onto the effort field when the catalog was stale', async () => {
    disposers.push(
      registerEndpoint('/api/admin/llm-profiles/p1', {
        method: 'PATCH',
        handler: (event) => {
          event.node.res.statusCode = 422
          return { message: 'x', code: 'REASONING_UNSUPPORTED' }
        }
      })
    )
    const profile = profileFromJson({ id: 'p1', name: 'Lama', roles: { reply: { model: 'deepseek/deepseek-v4-flash', reasoning_effort: 'low' } } })
    await mountDialog(profile)
    body().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await vi.waitFor(() => expect(body().textContent).toContain('Model ini tidak mendukung penalaran.'))
    expect(body().querySelector('select')!.getAttribute('aria-invalid')).toBe('true')
  })

  it('judge and verify are automatic by default and show pickers when switched off', async () => {
    await mountDialog()
    expect(body().querySelectorAll('input[role="combobox"]')).toHaveLength(1)
    const toggles = body().querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    toggles[0]!.click()
    await flushPromises()
    expect(body().querySelectorAll('input[role="combobox"]')).toHaveLength(2)
  })
})

describe('admin login page', () => {
  async function submit(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
    await wrapper.find('input[autocomplete="username"]').setValue('admin')
    await wrapper.find('input[autocomplete="current-password"]').setValue('pw')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
  }

  it('shows a wrong credentials message on 401', async () => {
    disposers.push(
      registerEndpoint('/api/admin/me', { method: 'GET', handler: (e) => ((e.node.res.statusCode = 401), { message: 'unauthorized' }) }),
      registerEndpoint('/api/admin/login', { method: 'POST', handler: (e) => ((e.node.res.statusCode = 401), { message: 'invalid credentials' }) })
    )
    const wrapper = await mountSuspended(AdminLoginPage)
    await submit(wrapper)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').text()).toBe('Username atau password salah.'))
  })

  it('shows the lockout wait on 429', async () => {
    disposers.push(
      registerEndpoint('/api/admin/me', { method: 'GET', handler: (e) => ((e.node.res.statusCode = 401), {}) }),
      registerEndpoint('/api/admin/login', {
        method: 'POST',
        handler: (e) => ((e.node.res.statusCode = 429), { message: 'slow down', code: 'RATE_LIMITED', retry_after_ms: 30_000 })
      })
    )
    const wrapper = await mountSuspended(AdminLoginPage)
    await submit(wrapper)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').text()).toContain('30 dtk'))
  })

  it('stores the csrf token and goes to next on success', async () => {
    let loggedIn = false
    disposers.push(
      registerEndpoint('/api/admin/me', {
        method: 'GET',
        handler: (e) => (loggedIn ? { username: 'admin', csrf_token: 'tok' } : ((e.node.res.statusCode = 401), {}))
      }),
      registerEndpoint('/api/admin/login', { method: 'POST', handler: () => ((loggedIn = true), { ok: true }) })
    )
    const wrapper = await mountSuspended(AdminLoginPage, { route: '/admin/login?next=/admin/students' })
    await submit(wrapper)
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/admin/students'))
    expect(useState('admin-session').value).toEqual({ username: 'admin', csrfToken: 'tok' })
  })
})

describe('useAdminApi', () => {
  it('adds the CSRF header to non-GET requests only', async () => {
    useState('admin-session').value = { username: 'admin', csrfToken: 'tok-9' }
    const seen: Array<[string, string | null]> = []
    const record = (event: { method: string, headers: Headers }) => (seen.push([event.method, event.headers.get('x-csrf-token')]), {})
    disposers.push(
      registerEndpoint('/api/admin/probe', { method: 'GET', handler: record }),
      registerEndpoint('/api/admin/probe', { method: 'PUT', handler: record }),
      registerEndpoint('/api/admin/probe', { method: 'DELETE', handler: record })
    )
    let api!: ReturnType<typeof useAdminApi>['api']
    await mountSuspended(defineComponent({ setup() { api = useAdminApi().api; return () => vueH('div') } }))
    await api('/api/admin/probe')
    await api('/api/admin/probe', { method: 'PUT', body: {} })
    await api('/api/admin/probe', { method: 'DELETE' })
    expect(seen).toEqual([['GET', null], ['PUT', 'tok-9'], ['DELETE', 'tok-9']])
  })

  it('redirects to /admin/login on 401', async () => {
    useState('admin-session').value = { username: 'admin', csrfToken: 't' }
    disposers.push(registerEndpoint('/api/admin/gone', { method: 'GET', handler: (e) => ((e.node.res.statusCode = 401), { message: 'unauthorized' }) }))
    let api!: ReturnType<typeof useAdminApi>['api']
    await mountSuspended(defineComponent({ setup() { api = useAdminApi().api; return () => vueH('div') } }), { route: '/admin/students' })
    await expect(api('/api/admin/gone')).rejects.toBeTruthy()
    expect(useState('admin-session').value).toBeNull()
    expect(h.navigate).toHaveBeenCalledWith({ path: '/admin/login', query: { next: '/admin/students' } })
  })
})

describe('route middleware', () => {
  const to = (fullPath: string, query: Record<string, string> = {}) => ({ fullPath, path: fullPath.split('?')[0], query }) as never

  it('auth redirects to /login with next when there is no session', async () => {
    await authMiddleware(to('/c/abc?x=1'), to('/'))
    expect(h.navigate).toHaveBeenCalledWith({ path: '/login', query: { next: '/c/abc?x=1' } })
  })

  it('auth lets a signed-in student through', async () => {
    h.sessionValue.value = { access_token: 'jwt' }
    expect(await authMiddleware(to('/'), to('/'))).toBeUndefined()
    expect(h.navigate).not.toHaveBeenCalled()
  })

  it('guest sends a signed-in student away from /login', async () => {
    h.sessionValue.value = { access_token: 'jwt' }
    await guestMiddleware(to('/login?next=/c/1', { next: '/c/1' }), to('/'))
    expect(h.navigate).toHaveBeenCalledWith('/c/1')
  })

  it('guest leaves anonymous visitors alone', async () => {
    expect(await guestMiddleware(to('/login'), to('/'))).toBeUndefined()
  })

  it('admin redirects to /admin/login with next when /api/admin/me is 401', async () => {
    disposers.push(registerEndpoint('/api/admin/me', { method: 'GET', handler: (e) => ((e.node.res.statusCode = 401), { message: 'unauthorized' }) }))
    await adminMiddleware(to('/admin/students?q=a'), to('/'))
    expect(h.navigate).toHaveBeenCalledWith({ path: '/admin/login', query: { next: '/admin/students?q=a' } })
  })

  it('admin caches the session and keeps the csrf token', async () => {
    let calls = 0
    disposers.push(registerEndpoint('/api/admin/me', { method: 'GET', handler: () => (calls++, { username: 'admin', csrf_token: 'tok' }) }))
    expect(await adminMiddleware(to('/admin/stats'), to('/'))).toBeUndefined()
    expect(await adminMiddleware(to('/admin/agent'), to('/'))).toBeUndefined()
    expect(calls).toBe(1)
    expect(useState('admin-session').value).toEqual({ username: 'admin', csrfToken: 'tok' })
  })
})
